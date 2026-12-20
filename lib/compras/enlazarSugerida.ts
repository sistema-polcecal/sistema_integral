/**
 * Poner el libro de comparativa que el sistema eligió.
 *
 * Dos puertas lo llaman —el PATCH del requerimiento y la sincronización—, y
 * las dos preguntan lo mismo: ¿este pedido **entra** a comparativa y todavía no
 * tiene libro?
 *
 * Que sea «entra» y no «está» es la diferencia que evita que esto se coma el
 * atraso. Hay 739 pedidos sin libro, 673 de ellos ya aprobados: preguntando
 * «está en comparativa y sin libro» la primera corrida intentaría enlazarlos a
 * todos, el freno cortaría, y cortaría otra vez mañana y pasado. El atraso es
 * una decisión aparte que el usuario todavía no tomó.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { sugerirComparativa } from "@/lib/compras/sugerirComparativa";
import type { LoQueSabeElPredictor } from "@/lib/compras/historiaDeComparativas";

/**
 * Cuántos libros puede elegir el sistema de una sola corrida.
 *
 * Es el mismo freno que el del borrado de espejo y por el mismo motivo: una
 * pegada en la planilla, o una lectura que devuelve algo raro, no puede
 * convertirse en doscientas suposiciones de madrugada. La mediana de pedidos
 * nuevos por corrida es 2 y el máximo medido 16, así que 25 deja pasar todo lo
 * normal y corta lo que no lo es.
 */
export const TOPE_DE_SUGERENCIAS_POR_CORRIDA = 25;

/**
 * Si no caben, **no se enlaza ninguno**.
 *
 * Enlazar los primeros 25 y cortar haría que cuáles entran dependa del orden
 * de las filas de la planilla, que no significa nada.
 */
export function cabenLasSugerencias(cuantas: number): boolean {
  return cuantas <= TOPE_DE_SUGERENCIAS_POR_CORRIDA;
}

interface EstadoDelPedido {
  estado_compra: string;
  comparativa_drive_id: string | null;
}

/**
 * ¿Este cambio mete al pedido en comparativa sin libro?
 *
 * `antes` en null es un pedido que no existía: uno que nace directamente en
 * comparativa también está entrando.
 *
 * Si `despues` ya trae libro no se toca nada, y eso cubre el caso que más va a
 * pasar en la sincronización: la celda de la planilla trae el link **y** el
 * estado en la misma corrida. Ahí la celda es una afirmación humana y le gana.
 */
export function entraAComparativaSinLibro(
  antes: EstadoDelPedido | null,
  despues: EstadoDelPedido
): boolean {
  if (despues.estado_compra !== "EN_COMPARATIVA") return false;
  if (despues.comparativa_drive_id) return false;
  return antes === null || antes.estado_compra !== "EN_COMPARATIVA";
}

/**
 * Escribe la sugerencia. Devuelve el `drive_id` que puso, o null.
 *
 * Escribe **dos columnas y nada más**, y las que no escribe importan tanto
 * como las que sí:
 *
 * - **`comparativa_url` no se toca.** Dispara el trigger
 *   `compras_marcar_editado_en_app` —que deja al pedido afuera de la
 *   sincronización para siempre— y además se exporta a la celda de la
 *   planilla. Sería mandarle a la planilla algo que nadie decidió.
 * - **`comparativa_nombre` queda en null.** `archivosPorHacer` de
 *   `vincular.ts` calcula `yaLeido` con esa columna: escribirla haría que la
 *   vinculación en tanda dé el archivo por leído y **nunca lo abra para traer
 *   los presupuestos**. El enlace existiría y las cotizaciones no llegarían
 *   nunca, que es la mitad de la trazabilidad que esto viene a dar.
 *
 * El `.is("comparativa_drive_id", null)` del update repite la condición de la
 * lectura: entre que se decidió y que se escribe pudo entrar el link de la
 * celda, y la celda gana.
 *
 * Toma **la primera** de las sugerencias y no mira si es de las `fuerte`. Esa
 * distinción existe para una pantalla, donde una persona decide entre varias;
 * acá no hay a quién mostrarle la diferencia, y el pedido fue que enlace
 * siempre. Lo que reemplaza a ese filtro es el portón de
 * `escrituraEnElLibro.ts`: la suposición no escribe en Google hasta que
 * alguien la avale. Lista vacía es «ninguna señal dijo nada», y entonces no se
 * enlaza: enlazar al que se le parece es peor que dejar en null, y acá el
 * predictor directamente no se parece a nada.
 */
export async function enlazarSugerida(
  admin: SupabaseClient,
  pedido: { id: string; descripcion: string | null; claveArticulo: string | null },
  sabe: LoQueSabeElPredictor
): Promise<string | null> {
  const [sugerencia] = sugerirComparativa(
    { descripcion: pedido.descripcion, claveArticulo: pedido.claveArticulo },
    sabe.carpeta,
    sabe.pasados,
    1
  );
  if (!sugerencia) return null;

  const { error } = await admin
    .from("compras_requerimientos")
    .update({
      comparativa_drive_id: sugerencia.driveId,
      comparativa_origen: "sugerida",
    })
    .eq("id", pedido.id)
    .is("comparativa_drive_id", null);

  if (error) throw new Error(error.message);
  return sugerencia.driveId;
}
