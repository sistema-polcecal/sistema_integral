/**
 * El **recibo de entrega** de un remito de Odoo.
 *
 * Es el papel que en Odoo sale por *Orden de compra → Recepción → Imprimir →
 * Recibo de entrega*, el segundo documento del mismo camión que ya traía su
 * orden de compra.
 *
 * Cómo se baja un PDF de Odoo está en [pdfDeOdoo.ts](./pdfDeOdoo.ts).
 *
 * ## Por qué es ese reporte y no otro
 *
 * `stock.picking` tiene **ocho** reportes en esta base, medidos el 04/12/2026,
 * y leídos en castellano —que es como los ve quien aprieta *Imprimir*— son:
 * «Operaciones de recolección», «Paquetes», «Recibo de devolución», **«Recibo
 * de entrega»**, «Remito autoimpresor», dos «Remito preimpreso» distintos y
 * «Reporte de recepción». Con tres que empiezan con «Remito» y dos idénticos
 * entre sí, «el del remito» no identifica ninguno: el que se pidió es
 * `stock.report_deliveryslip`.
 *
 * Y es además el único alcanzable, que no es casualidad sino la misma puerta de
 * siempre: hay **una sola** `mail.template` sobre `stock.picking` —la 18,
 * "Shipping: Send by Email"— y lleva exactamente ese informe. O sea que el
 * documento que se pidió y el único que se puede sacar son el mismo.
 */

import { papelDeOdoo, type PapelDeOdoo, type QuePapel } from "./pdfDeOdoo";

const EL_RECIBO: QuePapel = {
  modelo: "stock.picking",
  reporte: "stock.report_deliveryslip",
  comoSeArregla:
    'Se arregla en Odoo, agregándole el informe "Recibo de entrega" a la plantilla ' +
    'de correo de los remitos ("Shipping: Send by Email").',
};

/**
 * El recibo de entrega de un remito.
 *
 * Probado contra el `WH/IN/02341` el 04/12/2026: devolvió
 * `Recibo de entrega - BRUZZONE JUAN ALBERTO - WH/IN/02341.pdf`, 39.800 bytes,
 * en 6,1 s, y dejó el remito intacto —el `write_date` y los mensajes del
 * chatter iguales antes y después—.
 *
 * **El nombre trae barras**, porque el remito se llama `WH/IN/02341`. Es el
 * primer archivo del sistema al que le pasa: los de las órdenes son
 * `Orden de compra - P02619.pdf`. Quien lo sirva arma la cabecera con
 * `cabeceraDeDescarga()`, que las neutraliza en el `filename=` de respaldo y
 * las conserva en el `filename*`.
 */
export async function pdfDelRemito(odooPickingId: number): Promise<PapelDeOdoo> {
  return papelDeOdoo(EL_RECIBO, odooPickingId);
}
