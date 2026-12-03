import { netoDeLaRecepcion } from "./recepcion";
import type { RecepcionParaElStock } from "@/lib/calidad/desdeLaRecepcion";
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
 * Función pura: no habla con Supabase ni con Odoo.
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
