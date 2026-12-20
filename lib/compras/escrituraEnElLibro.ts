/**
 * Una suposición no escribe en el libro de Google hasta que alguien la avala.
 *
 * El predictor acierta cerca de 2 de cada 3 (73,9 % medido el 17/12/2026), y
 * ese error es tolerable **mientras el enlace no haga nada**: un vínculo mal
 * puesto se corrige de un clic. Lo que no se corrige es lo que ya se escribió
 * del otro lado.
 *
 * Porque `comparativa_drive_id` no es sólo un puntero para mirar: **cuatro
 * rutas escriben en el libro al que apunta**. Cargar un presupuesto a mano le
 * agrega una fila —y antes `asegurarLaColumnaDelId` le puede agregar una
 * columna entera—, subir una comparativa, marcar la fila elegida y corregirla
 * también escriben. Con 1 de cada 3,8 enlaces equivocados, eso es meterle
 * filas y columnas al libro de otro artículo: el anti-goal del diseño
 * cumpliéndose por la puerta de al lado.
 *
 * **Leer no está trabado**, y es a propósito: la vinculación en tanda abre la
 * planilla y trae sus filas sin escribir nada, así que los presupuestos llegan
 * igual y el enlace sirve desde el primer día. Lo único que espera es escribir.
 *
 * ## Confirmar es lo que vuelve a la suposición un dato
 *
 * De `sugerida` se sale por dos puertas y las dos enseñan:
 *
 * | La persona… | Queda | Qué aprende el sistema |
 * |---|---|---|
 * | **Confirma** | `persona` | ese par descripción→libro entra a la historia |
 * | **La cambia** | `persona` + una corrección | esa corrección le gana a todo |
 *
 * O sea que una suposición entra al aprendizaje **recién cuando una persona la
 * avala**. Eso resuelve por construcción —y no por una regla que haya que
 * recordar— que el sistema nunca se entrene con su propia salida.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export const AVISO_SIN_CONFIRMAR =
  "La planilla de comparativa de este pedido la eligió el sistema por parecido " +
  "con pedidos anteriores, y se equivoca más o menos 1 de cada 4 veces. Antes " +
  "de escribir en ella hay que confirmar que es la correcta —o cambiarla—, " +
  "porque si no es, esto le agregaría filas al libro de otro artículo.";

/**
 * ¿Hay que confirmar el enlace antes de escribir en su libro?
 *
 * `null` **no** hay que confirmarlo: son los enlaces anteriores al 17/12/2026,
 * que el relleno de la migración no alcanzó. Ninguno de ésos es una
 * suposición, así que tratarlos como tal trabaría 1.772 pedidos que vienen
 * funcionando.
 */
export function hayQueConfirmarLaComparativa(origen: string | null | undefined): boolean {
  return origen === "sugerida";
}

/**
 * El origen del enlace de un requerimiento, para preguntárselo al portón.
 *
 * Existe porque dos de las cuatro rutas llegan al pedido por la cotización y
 * no lo tienen a mano.
 */
export async function origenDeLaComparativa(
  admin: SupabaseClient,
  requerimientoId: string
): Promise<string | null> {
  const { data } = await admin
    .from("compras_requerimientos")
    .select("comparativa_origen")
    .eq("id", requerimientoId)
    .single();

  return (data?.comparativa_origen as string | null) ?? null;
}
