/**
 * Lo que es de la **orden de compra** en Odoo: su PDF, confirmarla y su estado.
 *
 * Cómo se consigue un PDF de Odoo —y por qué las tres puertas obvias están
 * cerradas— vive en [pdfDeOdoo.ts](./pdfDeOdoo.ts), porque es del mecanismo y
 * no de las compras. Acá queda sólo lo que es de la orden.
 */

import { buscarLeer, llamar } from "./client";
import { papelDeOdoo, type PapelDeOdoo, type QuePapel } from "./pdfDeOdoo";

/** El PDF que sale de *Imprimir → Orden de compra*. */
const LA_ORDEN: QuePapel = {
  modelo: "purchase.order",
  reporte: "purchase.report_purchaseorder",
  comoSeArregla:
    'Se arregla en Odoo, agregándole el informe "Orden de compra" a la plantilla de compras.',
};

export type PdfDeOrden = PapelDeOdoo;

/**
 * El PDF oficial de una orden de compra.
 *
 * Si la orden todavía está en borrador, Odoo titula el mismo documento
 * *Solicitud de cotización*: es su propia regla (`print_report_name` mira el
 * estado), y se respeta en vez de forzar el otro título. Un papel que dice
 * "orden" sobre algo que nadie confirmó sería peor.
 */
export async function pdfDeLaOrden(odooOrderId: number): Promise<PdfDeOrden> {
  return papelDeOdoo(LA_ORDEN, odooOrderId);
}

/**
 * Confirmar la orden en Odoo (*Confirmar pedido*).
 *
 * Es `button_confirm`, público, probado sobre la P02429 el 11/09/2026: pasó de
 * `draft` a `purchase`. **Y no es gratis**: confirmar crea el remito de entrada
 * —en esa prueba, `Polys/IN/00176`— y a partir de ahí la orden no se edita ni
 * se borra en Odoo, sólo se cancela. Por eso lo dispara una persona desde la
 * ficha, y no la generación de la orden.
 *
 * Devuelve el estado que quedó, leído de Odoo y no supuesto: si una regla del
 * otro lado la dejó en otro estado, lo que vale es lo que dice Odoo.
 */
export async function confirmarLaOrden(odooOrderId: number): Promise<string> {
  await llamar("purchase.order", "button_confirm", [[odooOrderId]]);

  const [orden] = await buscarLeer<{ id: number; state: string }>(
    "purchase.order",
    [["id", "=", odooOrderId]],
    ["state"],
    { limite: 1 }
  );

  return orden?.state ?? "desconocido";
}

/** El estado de una orden en Odoo, o `null` si ya no está. */
export async function estadoDeLaOrden(odooOrderId: number): Promise<string | null> {
  return (await estadosDeLasOrdenes([odooOrderId])).get(odooOrderId) ?? null;
}

/**
 * Los estados de varias órdenes, en **una** llamada.
 *
 * La ficha de un RI compartido tiene dos órdenes y las pregunta juntas: contra
 * Odoo Online, dos viajes de red son el doble de espera para mostrar dos
 * palabras.
 *
 * Una orden que no vuelve en el resultado es una orden que ya no está en Odoo
 * —la borraron—, y eso es un dato: queda fuera del mapa, no como `null` dentro.
 */
export async function estadosDeLasOrdenes(ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();

  const ordenes = await buscarLeer<{ id: number; state: string }>(
    "purchase.order",
    [["id", "in", ids]],
    ["state"],
    { limite: ids.length }
  );

  return new Map(ordenes.map((o) => [o.id, o.state]));
}
