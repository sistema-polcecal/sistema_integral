/**
 * Qué entradas de un catálogo viajan al desplegable de la grilla.
 *
 * ## UNA OPCIÓN QUE FALTA NO SE VE COMO UN ERROR: SE VE COMO «SIN CARGAR»
 *
 * Los dos desplegables de un renglón —Turno y Puesto— salen de `jornadas` y de
 * `sectores`, y las dos tablas tienen `activo`. Si viajaran sólo las activas,
 * el día que alguien desactiva una jornada **todos los renglones que la tenían
 * cargada se leerían como vacíos**: `jornadaId` sigue apuntándola, así que el
 * contador los cuenta cargados, pero el `<Select>` no tiene esa opción y
 * muestra «— sin cargar —». La reacción natural es elegir un turno, y ahí se
 * pisa el que estaba. No hay ningún error en el camino.
 *
 * Y no es una posibilidad teórica: el 409 que esta misma rama le puso a
 * `DELETE /api/rrhh/jornadas/[id]` termina diciendo «Desactivala en vez de
 * borrarla», o sea que el sistema **recomienda** justo lo que dispara esto.
 *
 * La regla, entonces, es la misma para los dos catálogos: viajan las activas
 * **más las que alguna fila de esa semana ya esté usando**. Una inactiva que
 * nadie usa no aparece, que es para lo que sirve desactivarla.
 */

export interface DelCatalogo {
  id: string;
  activo: boolean;
}

/**
 * Las activas, más las inactivas que alguna fila de la semana todavía apunta.
 *
 * `usados` puede nombrar un id que no esté en el catálogo —una fila vieja
 * contra una jornada borrada, por ejemplo—: eso no inventa una entrada, porque
 * el filtro recorre el catálogo y no la lista de usados.
 */
export function soloLasUsables<T extends DelCatalogo>(todos: T[], usados: Set<string>): T[] {
  return todos.filter((x) => x.activo || usados.has(x.id));
}
