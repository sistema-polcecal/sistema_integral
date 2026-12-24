import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluarMuestra } from "@/lib/calidad/ensayos/limites";
import type { Limite, Muestra, Retenido } from "@/lib/calidad/ensayos/types";
import { determinacionesFuera, resumenDelDesvio } from "./desvio";

/**
 * Lo que hay que registrar de una muestra recién guardada, o `null`.
 *
 * **Una no conformidad interna no se decide: se calcula.** Es una muestra que
 * superó un límite, así que nada se pregunta en pantalla; la ruta de muestras
 * llama a esto y, si devuelve algo, abre la fila.
 *
 * Tres cosas que no se deducen leyéndola:
 *
 * **Nada se recalcula.** `evaluarMuestra` es la misma función que pinta de
 * rojo el listado y el formulario. Si esto hiciera su propia cuenta habría dos
 * criterios de «fuera de límite» y el registro podría contradecir a la
 * pantalla donde se cargó la muestra.
 *
 * **Sin límite cargado no hay fuera de límite, nunca.** Hoy hay 9 límites
 * sobre 93 pares (producto, determinación): el caso normal es que el producto
 * no tenga ninguno, y ahí no se registra nada por alto que sea el número. Un
 * valor absurdo no es un desvío si nadie dijo contra qué.
 *
 * **`detectada_el` es la fecha de la muestra y no la de hoy.** El desvío pasó
 * el día que se midió. Con la fecha de carga, una muestra vieja corregida hoy
 * contaría en el mes equivocado.
 */
export function loQueHayQueRegistrar(
  muestra: Muestra,
  retenidos: Retenido[],
  limites: Limite[]
): { descripcion: string; detectada_el: string } | null {
  const delProducto = limites.filter((l) => l.producto_id === muestra.producto_id);
  if (delProducto.length === 0) return null;

  const evaluada = evaluarMuestra(muestra, retenidos, delProducto);
  if (!evaluada.hayFueraDeLimite) return null;

  const fuera = determinacionesFuera(evaluada, delProducto);
  if (fuera.length === 0) return null;

  return { descripcion: resumenDelDesvio(fuera), detectada_el: muestra.fecha };
}

/**
 * Abre la no conformidad interna de una muestra, si corresponde.
 *
 * La llaman el POST y el PATCH de muestras, con los límites y los retenidos
 * que ya tienen a mano.
 *
 * **`ignoreDuplicates` es la mitad que importa.** Corregir una muestra que ya
 * tenía registro **no lo pisa** —se perdería el `que_se_hizo` que alguien
 * escribió— y tampoco abre uno segundo; el destino del `onConflict` es el
 * unique **común** sobre `muestra_id`, no un índice parcial, porque un índice
 * parcial no sirve para eso. Y una muestra que se corrige y queda adentro
 * **conserva su registro**: pasó de verdad, y borrarlo sería decir que no
 * pasó.
 *
 * **Un fallo no revienta el alta de la muestra, pero se devuelve.** Es la
 * misma regla que los fallos de escritura a planilla: un fallo que no se
 * distingue de un éxito no es un registro, y lo que se informa es lo que dijo
 * Postgres, sin traducir.
 */
export async function abrirLaNoConformidad(
  supabase: SupabaseClient,
  muestra: Muestra,
  retenidos: Retenido[],
  limites: Limite[],
  usuarioId: string
): Promise<{ aviso?: string }> {
  const hay = loQueHayQueRegistrar(muestra, retenidos, limites);
  if (!hay) return {};

  const { error } = await supabase
    .from("calidad_no_conformidades")
    .upsert(
      {
        origen: "interna",
        muestra_id: muestra.id,
        producto_id: muestra.producto_id,
        descripcion: hay.descripcion,
        detectada_el: hay.detectada_el,
        cargada_por: usuarioId,
      },
      { onConflict: "muestra_id", ignoreDuplicates: true }
    );

  if (error) {
    return {
      aviso: `La muestra se guardó, pero no se pudo registrar la no conformidad: ${error.message}`,
    };
  }
  return {};
}
