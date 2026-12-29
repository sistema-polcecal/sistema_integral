/**
 * Qué columnas de un ítem del plan diario toca un `update_item`.
 *
 * Vive acá y no en la ruta por lo que le pasó el 29/12/2026: la pantalla de
 * asignar manda tres campos —a quién, el nombre libre y la nota— y la ruta
 * escribía **cuatro**, con `fecha_ejecucion: fecha_ejecucion || null`. Como la
 * pantalla nunca manda la fecha, cada vez que alguien asignaba un ítem la
 * fecha de ejecución que el plan le había puesto al agregarlo pasaba a null.
 * Medido ese día contra la base: 2030-01-15 antes de asignar, null después.
 *
 * No se notaba porque los dos lectores de esa columna caen en la fecha del
 * plan cuando falta, así que la pantalla y la impresión mostraban lo mismo.
 * Es el tipo de bug que aparece el día que alguien confía en la columna.
 *
 * La regla: **un campo que el cuerpo no trae no se toca.** La fecha se escribe
 * sólo si la clave vino —y si vino vacía, eso sí es «sacale la fecha»—. Los
 * otros tres van siempre porque el formulario los manda juntos, a propósito
 * (ver el comentario del borrador en `PlanDetalle.tsx`).
 */
export interface CambiosDelItemDelPlan {
  assigned_to: string | null;
  assigned_name: string | null;
  notas_item: string | null;
  fecha_ejecucion?: string | null;
}

const texto = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const limpio = v.trim();
  return limpio === "" ? null : limpio;
};

export function cambiosDelItemDelPlan(cuerpo: Record<string, unknown>): CambiosDelItemDelPlan {
  const cambios: CambiosDelItemDelPlan = {
    assigned_to: texto(cuerpo.assigned_to),
    assigned_name: texto(cuerpo.assigned_name),
    notas_item: texto(cuerpo.notas_item),
  };
  if ("fecha_ejecucion" in cuerpo) cambios.fecha_ejecucion = texto(cuerpo.fecha_ejecucion);
  return cambios;
}
