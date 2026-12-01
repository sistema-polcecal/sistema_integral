/**
 * Qué filas de la semana anterior se copian hacia adelante.
 *
 * ## COPIAR NO ES DUPLICAR LA TABLA: DOS CLASES DE FILA NO TIENEN QUE VIAJAR
 *
 * «Copiar la semana anterior» existe porque la mayoría de la gente repite su
 * turno. Pero copiar la fila cruda insertaba dos cosas que nadie cargó y que
 * nadie puede ver:
 *
 * 1. **Quien pasó a estar en el padrón del taller.** Su turno lo calcula
 *    Mantenimiento, así que `armarLaSemana()` descarta la fila cargada a mano y
 *    el renglón sale bloqueado. La fila queda **escondida en la base** hasta el
 *    día que esa persona sale del padrón — y ahí reaparece como su turno, meses
 *    después, sin que nadie la haya puesto. Es el mismo problema por el que el
 *    renglón ahora lleva `pisadoPorElTaller`: lo que no se ve no se corrige.
 * 2. **Quien ya no está activo.** Su fila vieja se queda donde está —esa semana
 *    sí trabajó, y por eso `armarLaSemana()` la sigue mostrando—, pero una
 *    semana futura no tiene por qué nombrarlo. Copiado, infla el contador y
 *    aparece en la grilla como alguien a quien se le asignó un turno.
 *
 * Las dos salen de la misma decisión: **una fila sólo se copia si en la semana
 * destino alguien la podría editar**. Lo que no se puede editar no se escribe.
 */

export interface FilaParaCopiar {
  empleado_id: string;
  jornada_id: string;
  sector_id: string | null;
}

/**
 * Las filas del origen que sí corresponden a la semana destino.
 *
 * @param origen       Lo cargado en la semana anterior.
 * @param delTaller    Ids de quienes **en la semana destino** tienen turno
 *                     calculado por Mantenimiento.
 * @param activos      Ids de los empleados activos.
 */
export function aQuienesCopiar(
  origen: FilaParaCopiar[],
  delTaller: Set<string>,
  activos: Set<string>,
): FilaParaCopiar[] {
  return origen.filter((o) => !delTaller.has(o.empleado_id) && activos.has(o.empleado_id));
}
