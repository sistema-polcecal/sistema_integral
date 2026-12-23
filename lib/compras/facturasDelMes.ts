/**
 * Cuántas facturas de proveedor se procesaron en el mes.
 *
 * El informe lo muestra **contra** lo que hay en la carpeta de Drive donde se
 * descargan las facturas, y ése es el punto: son dos mediciones de la misma
 * cosa por caminos que no se tocan, así que cuando no coinciden hay algo que
 * mirar — una factura que llegó y no se cargó, o una que se cargó sin que su
 * PDF quedara archivado.
 *
 * **No se concilian ni se cruzan uno a uno**, y no es una etapa pendiente: el
 * archivo de Drive no tiene el número de la factura en ninguna parte que se
 * pueda leer con certeza —los nombres los pone quien descarga—, así que
 * emparejarlos sería «enlazar al que se le parece», que es justo lo que este
 * sistema no hace. Dos totales y la diferencia dicen lo que hay que saber sin
 * inventar nada.
 */

import { contar } from "@/lib/odoo/client";
import { bordesDelMes } from "@/lib/compras/mes";

/** Una condición de un dominio de Odoo, con el valor ya resuelto. */
export type CondicionDeOdoo = [string, string, string | string[]];

/**
 * Lo que se le pregunta a Odoo para contar las facturas de un mes.
 *
 * Está separado de la llamada porque es donde está el error que no se ve: el
 * conteo sale igual de prolijo con el campo equivocado y nadie lo nota.
 *
 * - **`date` y no `invoice_date`.** `date` es la fecha contable, que es por la
 *   que busca el usuario en «Proveedores → Facturas»; `invoice_date` es la que
 *   trae impresa el papel del proveedor. Medido en noviembre de 2026: 245
 *   contra 239. Las dos son ciertas y contestan preguntas distintas.
 * - **Sólo `in_invoice`.** Las notas de crédito son otra vista en Odoo —5 ese
 *   mes— y el usuario no las cuenta.
 * - **Todos los estados menos `cancel`.** Los borradores entran porque la
 *   pantalla que él mira los muestra: son facturas cargadas que contabilidad
 *   todavía no cerró, y sacarlas daría menos de lo que él ve. Una cancelada,
 *   en cambio, no es trabajo hecho.
 *
 * No lleva filtro de empresa a propósito: medido el 22/12/2026, la consulta ya
 * trae Polcecal y Polysan juntas (155 y 95 de 250), que es lo que el informe
 * del grupo necesita.
 */
export function dominioDeFacturasDeOdoo(mes: string): CondicionDeOdoo[] {
  const { desde, hasta } = bordesDelMes(mes);
  return [
    ["move_type", "=", "in_invoice"],
    ["state", "!=", "cancel"],
    ["date", ">=", desde],
    ["date", "<", hasta],
  ];
}

/**
 * Cuántas facturas cuenta Odoo en el mes, o `null` si no se pudo preguntar.
 *
 * **El `null` no es pereza: es la mitad del valor de este indicador.** Va
 * impreso al lado del conteo de la carpeta de Drive, así que un cero inventado
 * por una caída de Odoo se leería como «llegaron 240 facturas y no se cargó
 * ninguna» — una emergencia que no pasó. Es la misma decisión que el costo por
 * equipo de Mantenimiento: cuando Odoo no contesta, la pantalla dice que no se
 * pudo leer, que no es lo mismo que cero.
 *
 * `contarEn` se inyecta sólo para poder probar ese camino sin red; en
 * producción siempre es el `contar()` del cliente.
 */
export async function contarFacturasDeOdoo(
  mes: string,
  contarEn: (modelo: string, dominio: CondicionDeOdoo[]) => Promise<number> = (m, d) =>
    contar(m, d as never)
): Promise<number | null> {
  try {
    return await contarEn("account.move", dominioDeFacturasDeOdoo(mes));
  } catch {
    return null;
  }
}

/**
 * Las dos cuentas, como van al informe.
 *
 * `null` en cualquiera de las dos es **«no se pudo leer»**, y la pantalla lo
 * dice con esas palabras en vez de imprimir un cero.
 */
export interface FacturasDelMes {
  /** Las que Odoo tiene con fecha contable en el mes. */
  odoo: number | null;
  /** Los archivos de la carpeta de Drive donde se descargan las facturas. */
  drive: number | null;
}
