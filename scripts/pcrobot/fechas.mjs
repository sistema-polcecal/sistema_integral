/**
 * Decide si se puede confiar en la fecha de un archivo del origen.
 *
 * ──────────────────────────────────────────────────────────────────────────
 * POR QUÉ EXISTE
 *
 * El subidor elige "el zip más nuevo" por su fecha, y el vigía decide con esa
 * misma fecha si el dato de hoy llegó. Las dos cosas dan por sentado que la
 * fecha del archivo dice cuándo se escribió. El 02/12/2026 se vio que no:
 *
 * La PC de Portería quedó con el reloj en el **año 2107**, así que sus zips se
 * llaman `PORTERIA 2107-12-01 07;04;03.zip` y el archivo tiene esa fecha de
 * verdad. Pero **Node en Windows la lee como 1971**, no como 2107: medido ese
 * día, `PORTERIA 2107-12-02 00;04;03.zip` sale por `statSync` como
 * `1971-10-25T20:35:49Z`. Son los segundos desde 1970 dando la vuelta en 32
 * bits — 4.352.375.749 menos 2³² = 57.408.453, que es exactamente esa fecha.
 *
 * Y eso no se parece a un error, se parece a un dato:
 *
 * - El subidor los puso **al fondo** del orden por fecha (1971 es lo más
 *   viejo), eligió como "el más nuevo" un zip del 17/11 y lo quiso subir
 *   encima del que ya estaba. Lo frenó el guardia de encogimiento, de
 *   casualidad: si ese zip viejo hubiera pesado un byte más, habría entrado
 *   como si fuera el de hoy.
 * - El vigía fue peor: imprimió **«Porteria OK — el más nuevo (2026-11-17)
 *   está en Drive»** sobre un origen que llevaba dos días sin subir, y una
 *   racha de días faltantes «del 1971-10-24 al 1971-10-25». Un control que
 *   dice OK sobre algo roto es peor que no tener control.
 *
 * ──────────────────────────────────────────────────────────────────────────
 * QUÉ DECIDE, Y QUÉ NO PUEDE DECIDIR
 *
 * La regla es una sola y cubre los dos lados del mismo problema —el reloj del
 * origen no es de fiar—, porque un reloj adelantado se ve de las dos formas
 * según dónde caiga la vuelta de los 32 bits:
 *
 * - **Antes de 2020** no puede ser: estos robots empezaron a exportar en 2026
 *   y el archivo más viejo de todas las carpetas es de 2024. Una fecha de
 *   1971 es la vuelta, no un archivo viejo.
 * - **Después de hoy + 24 h** tampoco: el robot escribe ahora. El margen es
 *   para la diferencia de reloj entre la PC que exporta y la que sube, que es
 *   de minutos; 24 h lo cubre de sobra sin dejar pasar un salto de un año.
 *
 * **Lo que NO atrapa, dicho para que nadie lo dé por cubierto:** una fecha
 * futura cuya vuelta caiga *dentro* de la ventana. Un reloj puesto en un año
 * tal que 32 bits lo devuelvan a 2024 pasaría como buena. No se conoce ningún
 * caso y arreglarlo pediría comparar contra la fecha que el propio nombre del
 * archivo trae, que es distinta en cada origen. Si aparece, ése es el camino.
 *
 * **Y lo que a propósito NO se hace: desenroscar la fecha.** Sumarle 2³² a un
 * 1971 daría 2107 y parecería que se arregló, pero 2107 tampoco es cuándo se
 * escribió el archivo: es lo que dice un reloj mal puesto. El sistema no sabe
 * cuándo se escribió, y decirlo es mejor que inventarlo — la misma regla que
 * deja en null el sector que no se reconoce.
 */

/** Nada de estos robots puede ser anterior a esto. */
const PISO = Date.UTC(2020, 0, 1);

/** Cuánto se le permite a un archivo estar adelantado respecto de ahora. */
const MARGEN_ADELANTE = 24 * 60 * 60 * 1000;

/**
 * @param {Date} mtime  la fecha que devolvió `statSync`
 * @param {number} [ahora]
 * @returns {string|null} el motivo por el que no se puede confiar, o null
 */
export function fechaImposible(mtime, ahora = Date.now()) {
  const t = mtime?.getTime?.();
  if (typeof t !== "number" || Number.isNaN(t)) return "no tiene fecha legible";
  if (t < PISO) return `dice ${mtime.toISOString().slice(0, 10)}, anterior a 2020`;
  if (t > ahora + MARGEN_ADELANTE) return `dice ${mtime.toISOString().slice(0, 10)}, que todavía no pasó`;
  return null;
}

/**
 * Parte una lista de archivos en los que tienen fecha creíble y los que no.
 *
 * @param {Array<{nombre: string, mtime: Date}>} archivos
 * @param {number} [ahora]
 */
export function separarPorFecha(archivos, ahora = Date.now()) {
  const confiables = [];
  const sospechosos = [];
  for (const a of archivos) {
    const motivo = fechaImposible(a.mtime, ahora);
    if (motivo) sospechosos.push({ ...a, motivo });
    else confiables.push(a);
  }
  return { confiables, sospechosos };
}

/**
 * La frase que se imprime cuando un origen tiene archivos con fecha imposible.
 *
 * Nombra uno y dice cuántos hay: sin el ejemplo, «3 archivos con fecha
 * imposible» no alcanza para ir a mirar qué PC tiene el reloj mal, que es lo
 * único que se puede hacer al respecto.
 */
export function comoDecirlo(sospechosos) {
  const uno = sospechosos[0];
  const resto = sospechosos.length > 1 ? ` (y ${sospechosos.length - 1} más)` : "";
  return (
    `${sospechosos.length} archivo(s) con fecha imposible: "${uno.nombre}" ${uno.motivo}${resto}. ` +
    `Es el reloj de la PC que exporta, mal puesto. Mientras siga así no se puede saber cuál es el más nuevo.`
  );
}
