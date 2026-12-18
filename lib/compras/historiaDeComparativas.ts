/**
 * De dónde saca el predictor lo que sabe, para el enlace automático.
 *
 * `sugerirComparativa` es puro: recibe la carpeta de Drive y los enlaces
 * pasados, y no toca ni la base ni Google. Esto es la mitad sucia —las dos
 * lecturas— y vive aparte justamente para que aquello se pueda probar sin
 * una base. La pantalla del selector arma lo mismo en
 * `app/api/compras/comparativas/route.ts`; acá se arma para la sincronización
 * y para el PATCH de un requerimiento, que no pasan por esa ruta.
 *
 * ## La decisión que importa: la historia son los enlaces confirmados
 *
 * Si un enlace que puso el propio predictor entrara acá, el sistema se
 * entrenaría con su propia salida y cada error sería evidencia del próximo.
 * Medido: «Bolsas de cal Güemes» aparece en 6 pedidos repartidos en 2 libros;
 * con tres suposiciones a BOLSONES, una corrección a BOLSAS 25KG quedaría en
 * minoría para siempre. Por eso una suposición entra al aprendizaje **recién
 * cuando una persona la avala** —confirmándola o cambiándola—, que es cuando
 * `comparativa_origen` deja de decir `sugerida`.
 *
 * Esa es la única diferencia con lo que lee la pantalla del selector, y es
 * deliberada: allá las sugerencias las mira una persona antes de que pasen a
 * ser nada, así que entrenar con una suposición no enlazada no la puede
 * realimentar. Acá el enlace se escribe solo.
 *
 * Y de ahí sale gratis que **una corrección enseñe sin tabla de por medio**:
 * cambiar la planilla de un pedido cambia su propio `comparativa_drive_id` y
 * lo pasa a `persona`, así que el pedido siguiente lee el valor nuevo.
 * `compras_comparativa_correcciones` queda como rastro de qué se corrigió y
 * quién —que es lo que no se puede reconstruir de la fila—, no como entrada
 * del predictor.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { traerTodo } from "@/lib/core/paginado";
import { listarComparativas, carpetaConfigurada } from "@/lib/compras/drive";
import type { ArchivoDeLaCarpeta, EnlacePasado } from "@/lib/compras/sugerirComparativa";

export interface LoQueSabeElPredictor {
  carpeta: ArchivoDeLaCarpeta[];
  pasados: EnlacePasado[];
}

/**
 * La carpeta y los enlaces confirmados, listos para `sugerirComparativa`.
 *
 * Se lee **una vez por corrida** y no una por pedido: la sincronización
 * procesa muchas filas de una, y esto es un listado de Drive más una consulta
 * sobre miles de filas.
 *
 * Devuelve `null` cuando la carpeta no está configurada o no se pudo listar.
 * Sin carpeta el predictor no tiene candidatos —devuelve vacío— y seguir sería
 * gastar la consulta grande para nada; y un fallo de Drive no puede voltear
 * una sincronización que ya trajo las filas.
 */
export async function leerLoQueSabeElPredictor(
  admin: SupabaseClient
): Promise<LoQueSabeElPredictor | null> {
  if (!carpetaConfigurada()) return null;

  let carpeta: ArchivoDeLaCarpeta[];
  try {
    const archivos = await listarComparativas();
    carpeta = archivos.map((a) => ({ id: a.id, nombre: a.nombre }));
  } catch {
    return null;
  }
  if (carpeta.length === 0) return null;

  // El filtro no puede ser un `.neq("comparativa_origen", "sugerida")`: en
  // PostgREST `neq` descarta también los null, y los null son justamente los
  // enlaces anteriores al 17/12/2026 —el grueso de la historia—, que son
  // confirmados. Por eso va el `or`.
  const confirmados = await traerTodo<{
    comparativa_drive_id: string | null;
    comparativa_nombre: string | null;
    clave_articulo: string | null;
    descripcion: string | null;
  }>((desde, hasta) =>
    admin
      .from("compras_requerimientos")
      // El select va en un solo literal: partido en dos, Supabase no lo puede
      // analizar y el tipo del resultado se cae a GenericStringError.
      .select("comparativa_drive_id, comparativa_nombre, clave_articulo, descripcion")
      .not("comparativa_drive_id", "is", null)
      .or("comparativa_origen.is.null,comparativa_origen.neq.sugerida")
      .range(desde, hasta)
  );

  const pasados: EnlacePasado[] = confirmados
    .filter((r) => r.comparativa_drive_id)
    .map((r) => ({
      driveId: r.comparativa_drive_id!,
      nombre: r.comparativa_nombre,
      claveArticulo: r.clave_articulo,
      descripcion: r.descripcion,
    }));

  return { carpeta, pasados };
}
