/**
 * Cómo se escribe la celda COMPARATIVA de una hoja por área.
 *
 * ## El problema
 *
 * La app escribía ahí `comparativa_url` **como texto**, así que la celda pasaba
 * a mostrar una dirección de cien caracteres donde la planilla muestra la
 * palabra "LINK". No rompe nada —el link funciona—, pero esa columna la lee una
 * persona de un vistazo entre otras diez, y una URL cruda la vuelve ilegible.
 *
 * ## Lo medido (30/11/2026, sobre las once pestañas de `PEDIDOS DE COMPRA`)
 *
 * De 10.991 celdas con algo escrito en esa columna:
 *
 * | Forma | Celdas |
 * |---|---|
 * | texto "LINK" **sin** link (la plantilla, esperando) | 9.257 |
 * | texto "LINK" **con** hipervínculo de celda detrás | 1.732 |
 * | fórmula `HYPERLINK` | 1 |
 * | la URL cruda a la vista | **2** |
 *
 * Esas 2 son las que escribió el sistema: todo lo demás lo cargó una persona, y
 * lo cargó poniéndole el vínculo a la palabra. O sea que la forma correcta no es
 * una preferencia, es la que ya tiene el 99,98 % de la columna.
 *
 * ## Por qué no una fórmula `HYPERLINK`
 *
 * Sería una línea y es la trampa. El libro está en **es_AR** (medido el mismo
 * día), y en un locale con coma decimal Google separa los argumentos de una
 * fórmula con `;`: un `=HYPERLINK("…","LINK")` escrito con coma —que es como la
 * API **devuelve** las fórmulas, siempre en forma canónica— lo rechaza al
 * escribirlo. Además sería la segunda fórmula de la columna contra 1.732 celdas
 * con hipervínculo: copiar lo que ya está es menos sorpresa para quien abra la
 * planilla.
 *
 * ## Por qué `updateCells` y no la API de valores
 *
 * `hyperlink` es de **sólo lectura** en la API: el único modo de pegarle un
 * vínculo a un texto sin pasar por una fórmula es `textFormatRuns`, y eso vive
 * en `spreadsheets.batchUpdate`, no en `values.update`. Por eso esta celda es la
 * única del módulo que no se escribe con `escribirCelda`.
 *
 * Y lo que queda escrito es indistinguible de lo que carga una persona: probado
 * el 30/11/2026 sobre las dos celdas que el bug había dejado con la URL a la
 * vista (RI 1933 y RI 2349, `RI MANTENIMIENTO`), Google **colapsa** el run que
 * cubre todo el texto y al releer devuelve `formattedValue: "LINK"`,
 * `hyperlink: <la url>` y `textFormatRuns: null` — la misma forma que las 1.732
 * celdas cargadas a mano, que es por donde `linkDeCelda` ya las leía. O sea que
 * la sincronización sigue encontrando el vínculo sin cambiarle una línea.
 *
 * El `range` de `updateCells` va por **índice de hoja y de fila**, no por A1, y
 * es 0-based y con el final excluido: la fila 5 de la planilla es
 * `startRowIndex: 4, endRowIndex: 5`. Confundirlo escribe en la fila de otro
 * pedido, que es la misma familia de error que el `letraDeColumna` 0-based que
 * el 21/10/2026 mandó seis equipos a la columna equivocada. Por eso la
 * conversión está acá, aparte del I/O, y tiene tests.
 */

/** Lo que la planilla muestra sobre el vínculo, en sus 10.989 celdas. */
export const TEXTO_DEL_LINK = "LINK";

/**
 * Si ese valor se puede colgar de la palabra "LINK".
 *
 * Es la misma vara que `linkDeLaComparativa`: sólo `http(s)`. Lo que alguien
 * tipeó a mano y no es una dirección —hubo de todo en esa columna— se sigue
 * escribiendo como texto, que es donde se ve que está mal. Meterlo en un
 * `link.uri` sería esconder el error detrás de una palabra que promete que
 * lleva a alguna parte, y además Google rechaza la escritura entera.
 */
export function esUnaDireccion(valor: string | null | undefined): boolean {
  return /^https?:\/\//i.test(String(valor ?? "").trim());
}

/** Una petición de `spreadsheets.batchUpdate`. */
export interface PeticionDeSheets {
  requests: unknown[];
}

/**
 * La petición que deja la celda diciendo "LINK" con el vínculo detrás.
 *
 * `fields` nombra **sólo** las dos cosas que se tocan: sin eso, `updateCells`
 * borra todo lo demás de la celda —el formato, el borde, la nota—, porque lo
 * que no viene en la petición lo escribe vacío.
 *
 * @param fila    número de fila de la planilla, 1-based (el que se ve al costado)
 * @param columna índice de columna, 0-based (el que devuelve `indexarColumnas`)
 */
export function peticionDelLink(args: {
  sheetId: number;
  fila: number;
  columna: number;
  url: string;
  texto?: string;
}): PeticionDeSheets {
  const { sheetId, fila, columna, url } = args;
  const texto = args.texto ?? TEXTO_DEL_LINK;

  return {
    requests: [
      {
        updateCells: {
          range: {
            sheetId,
            startRowIndex: fila - 1,
            endRowIndex: fila,
            startColumnIndex: columna,
            endColumnIndex: columna + 1,
          },
          rows: [
            {
              values: [
                {
                  userEnteredValue: { stringValue: texto },
                  textFormatRuns: [{ startIndex: 0, format: { link: { uri: url } } }],
                },
              ],
            },
          ],
          fields: "userEnteredValue,textFormatRuns",
        },
      },
    ],
  };
}
