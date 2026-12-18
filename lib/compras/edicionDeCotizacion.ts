/**
 * Corregir un presupuesto ya cargado, y que la planilla se entere.
 *
 * Hasta el 30/11/2026 un presupuesto cargado no se podía corregir: el `PATCH`
 * de `compras/cotizaciones/[id]` existía pero **ninguna pantalla lo llamaba**,
 * y además no aceptaba la moneda ni el proveedor, que son justo los dos campos
 * que se equivocan al cargar. La única salida era borrarlo y cargarlo de nuevo.
 *
 * El caso que lo pidió: el presupuesto de CP GOMA para el RI 2379 estaba
 * cargado en pesos y era en dólares —22,63 contra los 9,64 y 9,44 de los otros
 * dos del mismo pedido—, así que ganaba la comparativa por ser cien veces más
 * barato que el resto.
 */

/** Una fila de la planilla con su número real en la hoja. */
export interface FilaConNumero {
  fila: string[];
  numeroFila: number;
}

export type DondeEscribir =
  | {
      ok: true;
      numeroFila: number;
      /** Cómo se ubicó: por el id escrito, o por el número guardado. */
      por: "id" | "numero-guardado";
    }
  | { ok: false; motivo: string };

/**
 * En qué fila de la planilla hay que reescribir este presupuesto.
 *
 * **Se ubica por el id y no por el número guardado, y ésa es toda la función.**
 * `drive_fila` envejece: en estas planillas se insertan filas en el medio, así
 * que el número que se guardó el día que se escribió puede estar señalando hoy
 * el presupuesto de otro proveedor. Reescribir ahí no se nota nunca —queda una
 * fila coherente, con los datos equivocados— y es exactamente el daño que esto
 * existe para evitar. Ya hay filas así medidas: `drive_fila` de tres
 * cotizaciones apunta a celdas que tipeó una persona, sin `ID SISTEMA` ni N° de
 * RI.
 *
 * Por eso, cuando la planilla tiene columna `ID SISTEMA`:
 *
 * - si el id está escrito en alguna fila, **esa** es la fila, aunque no
 *   coincida con `drive_fila` —y de paso el número guardado se corrige—;
 * - si no está en ninguna, **no se escribe nada**. Quiere decir que la fila se
 *   borró en la planilla o que nunca llegó a escribirse, y el número guardado
 *   no alcanza para distinguir un caso del otro. Mejor decirlo que pisar.
 *
 * La excepción son las planillas **sin** esa columna, que son las viejas: ahí
 * el número guardado es el único vínculo que existe —es la misma cláusula de
 * transición que usa `esEcoAlReleer`— y se usa tal cual.
 */
export function dondeReescribir({
  filas,
  idxId,
  idCotizacion,
  driveFila,
}: {
  /** Las filas del pedido, con su número de hoja. */
  filas: FilaConNumero[];
  /** Índice 0-based de `ID SISTEMA`; -1 si esa planilla no la tiene. */
  idxId: number;
  idCotizacion: string;
  driveFila: number | null;
}): DondeEscribir {
  if (idxId < 0) {
    if (driveFila === null) {
      return {
        ok: false,
        motivo:
          "Este presupuesto no está escrito en la planilla, así que no hay fila que corregir. " +
          "Se puede subir con el botón «Subir a la planilla».",
      };
    }
    return { ok: true, numeroFila: driveFila, por: "numero-guardado" };
  }

  const buscado = String(idCotizacion);
  // La primera gana: dos filas con el mismo id sería la planilla duplicada a
  // mano, y elegir la de más arriba es estable entre lecturas. Es el mismo
  // criterio que `ubicarLoDelSistema`.
  for (const { fila, numeroFila } of filas) {
    if (String(fila[idxId] ?? "").trim() === buscado) {
      return { ok: true, numeroFila, por: "id" };
    }
  }

  if (driveFila === null) {
    return {
      ok: false,
      motivo:
        "Este presupuesto no está escrito en la planilla, así que no hay fila que corregir. " +
        "Se puede subir con el botón «Subir a la planilla».",
    };
  }

  return {
    ok: false,
    motivo:
      `El cambio se guardó, pero la fila ${driveFila} de la planilla ya no tiene este ` +
      "presupuesto: la habrán borrado o movido. No se reescribió ninguna fila, para no " +
      "pisarle el presupuesto a otro proveedor.",
  };
}
