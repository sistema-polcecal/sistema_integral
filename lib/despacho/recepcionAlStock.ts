import type { SupabaseClient } from "@supabase/supabase-js";
import { netoDeLaRecepcion } from "./recepcion";
import { anotarLaRecepcionEnElStock, type RecepcionParaElStock } from "@/lib/calidad/desdeLaRecepcion";
import type { Recepcion } from "./types";

/**
 * Los datos con los que una recepción entra al stock de carbonilla de Calidad.
 *
 * **Existe para que el cierre y el reintento no puedan armar datos distintos.**
 * Hasta el 03/12/2026 este objeto se escribía a mano adentro de
 * `pushRecepcion`, y era el único lugar donde existía; cuando apareció la ruta
 * de reintento pasaron a ser dos, y dos lugares que arman el mismo objeto es
 * exactamente cómo un campo se cuela del lado equivocado sin que nada lo note.
 * Es la misma razón por la que `repartirRegistroDeOT` salió de su ruta: las
 * rutas no tienen tests, las funciones puras sí.
 *
 * El archivo tiene las dos mitades y conviene no mezclarlas: `datosParaElStock()`
 * es pura y tiene tests; `anotarYRecordar()` habla con la base y no los tiene,
 * y por eso no decide nada — delega en la pura y guarda lo que pasó.
 *
 * Spec: docs/superpowers/specs/2026-12-02-despacho-recepcion-al-stock-de-carbonilla-design.md
 */

/** Lo único que hace falta de una fila de `despacho_recepciones`. */
export type FilaParaElStock = Pick<
  Recepcion,
  | "id"
  | "proveedor_id"
  | "fecha"
  | "peso_bruto_kg"
  | "peso_tara_kg"
  | "odoo_purchase_order_id"
  | "odoo_purchase_name"
  | "cargado_por"
  | "actualizado_por"
>;

/**
 * O los datos, o por qué no hay datos.
 *
 * **Nunca las dos cosas y nunca ninguna**, que es lo que vuelve imposible
 * llamar al stock con un neto que no cierra: quien lo use tiene que mirar
 * `falta` para llegar a `datos`.
 */
export type DatosDelStock = { datos: RecepcionParaElStock } | { falta: string };

export function datosParaElStock(r: FilaParaElStock): DatosDelStock {
  // Primero la orden: sin ella no hay línea que buscar en Odoo, y es lo que
  // distingue «todavía no se cerró» de «se cerró y algo falló». Preguntarlo
  // antes del neto evita que un reintento sobre una recepción a medio pesar
  // conteste hablando de la balanza.
  if (r.odoo_purchase_order_id === null) {
    return { falta: "Esa recepción no está cerrada: todavía no tiene orden de compra en Odoo." };
  }

  const neto = netoDeLaRecepcion(r);
  if (neto.problema) return { falta: neto.problema };
  if (neto.toneladas === null) {
    return { falta: "Faltan el bruto o la tara: sin neto no hay nada que anotar en el stock." };
  }

  return {
    datos: {
      recepcionId: r.id,
      proveedorId: r.proveedor_id,
      odooPurchaseOrderId: r.odoo_purchase_order_id,
      odooPurchaseName: r.odoo_purchase_name,
      fecha: r.fecha,
      toneladas: neto.toneladas,
      // El último que la tocó, y si no el que la cargó. Los dos en null es
      // válido: una recepción puede no tener persona detrás.
      cargadoPor: r.actualizado_por ?? r.cargado_por,
    },
  };
}

/* ────────────────────────────────────────────────────────────────────────── */

/**
 * Anotar el camión en el stock de Calidad y **dejar escrito si entró**.
 *
 * `stock_error` en null quiere decir que entró. Cualquier texto es el motivo
 * sin traducir, igual que `odoo_error`: un diagnóstico que no se distingue de
 * otro no es un diagnóstico.
 *
 * **POR QUÉ HACE FALTA GUARDARLO.** Hasta el 03/12/2026 el aviso se devolvía y
 * nada más: lo mostraba la pantalla de la balanza en un `useState` y se iba con
 * el refresh. Eso alcanzaba mientras el sector cargaba igual esas entradas a
 * mano en la planilla, porque el camión entraba por la otra puerta. Desde el
 * 02/12/2026 la recepción es la **única entrada** de esos proveedores, y desde
 * el 13/10/2026 `controlarContraOdoo` **no inserta**, así que no hay nadie que
 * lo levante: un camión que no entra deja el saldo corto y nada avisa.
 *
 * **Nunca lanza.** Un fallo al guardar el motivo no puede voltear una recepción
 * que ya está cerrada y con su orden creada en la contabilidad de otros: se
 * devuelve el aviso igual, que es lo que ve quien la cerró.
 */
export async function anotarYRecordar(
  admin: SupabaseClient,
  r: FilaParaElStock
): Promise<{ aviso: string | null }> {
  const paraElStock = datosParaElStock(r);

  const { aviso } =
    "falta" in paraElStock
      ? { aviso: paraElStock.falta }
      : await anotarLaRecepcionEnElStock(admin, paraElStock.datos);

  /*
   * **`supabase-js` NO LANZA ante un error de la base: devuelve `{ error }`.**
   * Un `try/catch` solo acá atrapa un fallo de red y nada más, y deja pasar en
   * silencio un 5xx de PostgREST o una deriva de esquema. Eso importa más de lo
   * que parece: si este `update` falla sin que nadie lo mire, la fila vuelve con
   * `stock_error` en null, el cartel rojo no aparece y el botón tampoco —
   * exactamente el aviso que se va con el refresh que este código existe para
   * matar—. Así que se lee el error **y** se envuelve en try/catch, que son dos
   * modos de fallar distintos.
   */
  let noSeAnoto: string | null = null;
  try {
    const { error } = await admin
      .from("despacho_recepciones")
      .update(
        aviso === null
          ? { stock_error: null, stock_error_en: null }
          : { stock_error: aviso, stock_error_en: new Date().toISOString() }
      )
      .eq("id", r.id);
    if (error) noSeAnoto = error.message;
  } catch (e) {
    noSeAnoto = e instanceof Error ? e.message : String(e);
  }

  if (noSeAnoto) {
    // Lo peor que puede pasar es que esto quede mudo, así que el aviso lo dice
    // con todas las letras: lo de abajo es lo único que va a quedar de esto.
    return {
      aviso:
        (aviso ?? "El camión entró al stock de carbonilla.") +
        ` — OJO: no se pudo anotar el resultado en la recepción (${noSeAnoto}), ` +
        "así que esto no va a volver a aparecer en la pantalla. Anotalo.",
    };
  }

  return { aviso };
}
