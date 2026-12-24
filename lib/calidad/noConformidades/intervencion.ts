/**
 * ¿Este cambio destruye la intervención que alguien había escrito?
 *
 * **Es la regla de la que depende que cerrar no se audite.** El argumento es
 * que cerrar sólo escribe datos nuevos; en cuanto pisa un `que_se_hizo` que
 * ya tenía texto, deja de ser cierto —no hay historial de versiones, así que
 * el texto viejo no queda en ningún lado— y ahí sí se audita.
 *
 * Vive acá y no adentro de la ruta porque **las dos ramas del PATCH la
 * necesitan**: corregir y cerrar. Que viviera en una sola fue el bug: el
 * mismo destrozo dejaba rastro apretando «Guardar» y no apretando «Cerrar».
 *
 * `undefined` y `null` no son lo mismo: el primero es «no lo toques» y el
 * segundo «vacialo», que sí destruye.
 */
export function pisaLaIntervencion(
  antes: string | null,
  ahora: string | null | undefined
): boolean {
  if (ahora === undefined) return false;
  if (antes === null) return false;
  return ahora !== antes;
}
