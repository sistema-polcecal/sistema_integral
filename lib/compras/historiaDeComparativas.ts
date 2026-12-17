/**
 * De dónde saca el predictor lo que sabe.
 *
 * Son dos lecturas y una decisión, y la decisión es la que importa: **la
 * historia son los enlaces confirmados y nunca los sugeridos**.
 *
 * Si un enlace que puso el propio predictor entrara acá, el sistema se
 * entrenaría con su propia salida y cada error sería evidencia del próximo.
 * Medido: «Bolsas de cal Güemes» aparece en 6 pedidos repartidos en 2 libros;
 * con tres suposiciones a BOLSONES, una corrección a BOLSAS 25KG quedaría en
 * minoría para siempre. Por eso una suposición entra al aprendizaje **recién
 * cuando una persona la avala** —confirmándola o cambiándola—, que es cuando
 * `comparativa_origen` deja de decir `sugerida`.
 *
 * Vive aparte de `sugerirComparativa.ts` porque eso es una decisión pura y
 * esto es una consulta: así el predictor se puede probar sin una base.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { traerTodo } from "@/lib/core/paginado";
import {
  armarIndice, type IndiceDeComparativas, type PedidoYaEnlazado,
  type CorreccionAprendida,
} from "@/lib/compras/sugerirComparativa";

/**
 * El índice, listo para predecir.
 *
 * Se lee **una vez por corrida** y no una por pedido: la sincronización
 * procesa muchas filas de una, y esto son dos consultas sobre miles de filas.
 */
export async function leerIndiceDeComparativas(
  admin: SupabaseClient
): Promise<IndiceDeComparativas> {
  // Los enlaces confirmados.
  //
  // El filtro no puede ser un `.neq("comparativa_origen", "sugerida")`: en
  // PostgREST `neq` descarta también los null, y los null son justamente los
  // enlaces anteriores al 17/12/2026 —el grueso de la historia—, que son
  // confirmados. Por eso va el `or`.
  const confirmados = await traerTodo<{
    descripcion: string | null;
    comparativa_drive_id: string | null;
  }>((desde, hasta) =>
    admin
      .from("compras_requerimientos")
      .select("descripcion, comparativa_drive_id")
      .not("comparativa_drive_id", "is", null)
      .or("comparativa_origen.is.null,comparativa_origen.neq.sugerida")
      .range(desde, hasta)
  );

  const correcciones = await traerTodo<{
    descripcion: string;
    drive_id_nuevo: string;
    created_at: string;
  }>((desde, hasta) =>
    admin
      .from("compras_comparativa_correcciones")
      .select("descripcion, drive_id_nuevo, created_at")
      .range(desde, hasta)
  );

  const historia: PedidoYaEnlazado[] = confirmados
    .filter((r) => r.comparativa_drive_id)
    .map((r) => ({ descripcion: r.descripcion, driveId: r.comparativa_drive_id! }));

  const aprendido: CorreccionAprendida[] = correcciones.map((c) => ({
    descripcion: c.descripcion,
    driveId: c.drive_id_nuevo,
    fecha: c.created_at,
  }));

  return armarIndice(historia, aprendido);
}
