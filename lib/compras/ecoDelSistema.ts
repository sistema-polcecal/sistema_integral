/**
 * Qué filas de una comparativa las escribió el propio sistema.
 *
 * Una cotización cargada en el SdG deja una copia de respaldo en la planilla del
 * artículo, con su id en la columna `ID SISTEMA`. Al releer la planilla esa copia
 * no puede entrar de nuevo como un presupuesto nuevo: sería un duplicado.
 */

/** La celda `ID SISTEMA` de la fila trae un id que el sistema ya tiene. */
export function esEcoDelSistema(
  fila: string[],
  idxId: number,
  idsConocidos: Set<string>
): boolean {
  if (idxId < 0) return false;
  const id = String(fila[idxId] ?? "").trim();
  return id !== "" && idsConocidos.has(id);
}

/**
 * Lo que las rutas de relectura usan para saltear una fila: es eco si lo es por
 * su id (cláusula a) o, en su defecto, por su número de fila (cláusula b).
 *
 * TRANSICIÓN, cláusula (b): las cotizaciones 'app' anteriores a la columna
 * `ID SISTEMA` viven en planillas que no la tenían, así que su fila no trae id y
 * el número de fila es el único vínculo que hay —el mismo que ya usaba el código
 * viejo—. OJO al borrarla: el número de fila puede quedar desactualizado si
 * alguien inserta filas en la planilla, así que verificá que esas cotizaciones
 * ya tengan id antes de sacarla. Sólo vale cuando la fila NO trae id: si trae uno que el sistema no
 * conoce, alguien la escribió afuera y entra aunque el número coincida. Se puede
 * borrar el día que esas cotizaciones tengan id.
 */
export function esEcoAlReleer(
  fila: string[],
  idxId: number,
  idsConocidos: Set<string>,
  numeroFila: number,
  filasDeCotizacionesApp: Set<number>
): boolean {
  if (esEcoDelSistema(fila, idxId, idsConocidos)) return true;
  const traeId = idxId >= 0 && String(fila[idxId] ?? "").trim() !== "";
  return !traeId && filasDeCotizacionesApp.has(numeroFila);
}
