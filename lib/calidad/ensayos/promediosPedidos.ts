import { MUESTRAS_QUE_SE_ACEPTAN } from "./muestrasPedidas";

/**
 * Los grupos a promediar que pide la URL de la curva.
 *
 * **Un promedio no es una fila de ninguna tabla.** Es una pregunta que alguien
 * armó eligiendo muestras —«cómo viene el Filler 1 de noviembre»— y por eso
 * vive en la URL como las muestras sueltas, y por el mismo motivo: para poder
 * mandar el enlace. Guardarlo en la base sería inventar una entidad que nadie
 * pidió y que habría que mantener cuando una de sus muestras se borra.
 *
 * El formato es `?promedios=a.b.c_d.e`: los ids de un grupo separados por
 * punto y los grupos entre sí por guión bajo. Ninguno de los dos aparece en un
 * UUID, así que no hay nada que escapar, y los dos sobreviven a que el enlace
 * pase por un chat.
 *
 * Las reglas son las de `leerMuestrasPedidas`, por el mismo motivo medido: lo
 * que no tiene forma de UUID se tira acá y no en la consulta, porque todas las
 * muestras de la pantalla se traen en un solo `.in()` y **un id roto no
 * saltearía su grupo, haría que no vuelva ninguna**.
 *
 * Tres cosas que se deciden acá:
 *
 * - **Un grupo vacío desaparece**, no queda como un promedio de cero muestras
 *   que dibujaría una línea sin puntos y una leyenda que dice «Promedio de 0».
 * - **Un id repetido dentro del grupo entra una vez.** Promediar una muestra
 *   consigo misma le daría el doble de peso sin que nada lo muestre, que es
 *   peor que cualquiera de las dos cosas que podría querer decir.
 * - **El mismo id puede estar en dos grupos, y en un grupo y suelto.** Comparar
 *   una muestra contra el promedio que la incluye es un uso legítimo —«¿la del
 *   12 se va de lo que viene dando el mes?»— y prohibirlo sería decidir por
 *   quien mira.
 */

/** La forma de un uuid. La misma que valida la ruta del Excel. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Separa los ids de un grupo. */
export const ENTRE_IDS = ".";
/** Separa un grupo del siguiente. */
export const ENTRE_GRUPOS = "_";

export function leerPromediosPedidos(crudo: string | string[] | undefined): string[][] {
  const texto = (Array.isArray(crudo) ? crudo[0] : crudo) ?? "";
  if (texto === "") return [];

  const grupos = texto
    .split(ENTRE_GRUPOS)
    .map((grupo) => [
      ...new Set(
        grupo
          .split(ENTRE_IDS)
          .map((id) => id.trim())
          .filter((id) => UUID.test(id))
      ),
    ])
    .filter((grupo) => grupo.length > 0);

  // El tope es el de la consulta y se cuenta sobre **todos** los ids juntos,
  // sueltos y promediados: lo que no entra en el `.in()` es la suma, no cada
  // grupo por su lado. Se corta de a grupos enteros, porque medio grupo es un
  // promedio distinto del que alguien armó y nada en la pantalla lo diría.
  const queEntran: string[][] = [];
  let cuantos = 0;
  for (const grupo of grupos) {
    if (cuantos + grupo.length > MUESTRAS_QUE_SE_ACEPTAN) break;
    queEntran.push(grupo);
    cuantos += grupo.length;
  }
  return queEntran;
}

/** Lo inverso, para armar el enlace. Cadena vacía si no hay ninguno. */
export function escribirPromediosPedidos(grupos: string[][]): string {
  return grupos
    .filter((grupo) => grupo.length > 0)
    .map((grupo) => grupo.join(ENTRE_IDS))
    .join(ENTRE_GRUPOS);
}

/**
 * El id de la serie de un grupo. Tiene que ser estable y único en la pantalla:
 * es la `key` de React y lo que identifica al promedio para sacarlo.
 *
 * Lleva los ids adentro **ordenados**, así que dos grupos con las mismas
 * muestras elegidas en distinto orden son el mismo id —y React los trata como
 * la misma serie, que es lo que son—.
 */
export function idDelPromedio(ids: string[]): string {
  return `promedio:${[...ids].sort().join(ENTRE_IDS)}`;
}
