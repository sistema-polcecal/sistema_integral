/**
 * Cuánto se facturó, en Odoo, asociado a un equipo móvil o a un tipo de
 * combustible — la parte que le falta a `lib/cantera/costoMaquinaDestape.ts`
 * para calcular el costo $/h de una máquina propia de destape.
 *
 * Un mismo equipo tiene una cuenta analítica **por empresa** (`EM3` es la
 * 148 en Polysan y la 300 en Polcecal — relevado el 21/09/2026: existen las
 * dos, cualquiera de las dos empresas puede haberle pagado algo), así que
 * acá siempre se suman las dos, no se elige una.
 *
 * El combustible **no tiene litros en ningún lado de la factura**: se
 * factura "1 unidad" = la entrega completa del camión cisterna, sin
 * cantidad. Por eso no hay forma de sacar un $/litro de una factura sola —
 * se resuelve afuera de acá, con `gastoDeCombustible` del período completo
 * dividido los litros que Taller Vial registró en ese período (el precio
 * implícito, no el de una entrega puntual).
 *
 * ## El número que esto devolvía estaba inflado hasta el 01/12/2026
 *
 * Dos cosas, las dos silenciosas, arregladas ese día y explicadas con sus
 * mediciones en [repartoAnalitico.ts](./repartoAnalitico.ts): las notas de
 * crédito **sumaban** en vez de restar —Odoo las guarda con `price_subtotal`
 * positivo— y una clave de distribución con coma daba `NaN` y no contaba para
 * nadie. Como muestra, en las seis cuentas de mantenimiento y sobre doce meses
 * las notas de crédito valían $22,4 M de $419 M, y el error era el doble de eso
 * porque la factura original también estaba: cerca del 10 %.
 *
 * Y leía con `limite: 3000` sobre un período entero. Eso no mordía porque
 * Destape pide de a un mes (~610 líneas), pero pedirle un año eran 7.345 y
 * Odoo devuelve 3.000 sin avisar. Ahora usa `buscarLeerTodo`.
 *
 * **Lo que no cambió, a propósito: el alcance de cuentas.** Esto lee *todo* lo
 * imputado a la analítica del equipo, no las seis cuentas de mantenimiento,
 * porque el $/h de Destape quiere el costo entero de la máquina. El costo por
 * máquina de Mantenimiento es otra función, en otro archivo.
 *
 * `gastoAnaliticoDeEquipos` pide TODOS los equipos del mes de una sola vez
 * — antes era una consulta a cuentas analíticas y otra a líneas de factura
 * POR equipo, y con varios equipos por mes la página de Destape tardaba
 * varios segundos (Odoo Online no es rápido, ver `lib/odoo/client.ts`).
 * Con esto son 4 llamadas a Odoo en total, no 4 por equipo.
 */

import { buscarLeer, buscarLeerTodo, empresasDeOdoo, idDeRelacion, type Many2One } from "./client";
import { leerCuentasAnaliticas } from "./catalogoContable";
import { repartirEntreMaquinas, type LineaImputable } from "./repartoAnalitico";
import { analiticaDelEquipo, type AnaliticaDeOdoo } from "@/lib/facturacion/analiticaDelEquipo";

/** Sólo lo efectivamente contabilizado — un borrador no es un gasto real. */
function dominioBase(desde: string, hasta: string): unknown[] {
  return [
    ["move_id.move_type", "in", ["in_invoice", "in_refund"]],
    ["display_type", "=", "product"],
    ["parent_state", "=", "posted"],
    ["date", ">=", desde],
    ["date", "<=", hasta],
  ];
}

interface LineaConAnalitica {
  price_subtotal: number;
  analytic_distribution: Record<string, number> | false;
  move_id: Many2One;
}

/**
 * Lo facturado a cada equipo, ya con el signo y el reparto resueltos.
 *
 * Está separado de la lectura para poder probarlo: hasta el 01/12/2026 esta
 * cuenta sumaba las notas de crédito en vez de restarlas y perdía las claves
 * con coma, y ninguna de las dos cosas rompía nada — que es lo que las hacía
 * caras. El porqué medido de las dos está en
 * [repartoAnalitico.ts](./repartoAnalitico.ts).
 */
export function sumarGastoPorEquipo(
  lineas: LineaImputable[],
  codigoPorAnalyticId: Map<number, string>
): Record<string, number> {
  const total: Record<string, number> = {};
  for (const linea of lineas) {
    for (const { codigo, monto } of repartirEntreMaquinas(linea, codigoPorAnalyticId)) {
      total[codigo] = (total[codigo] ?? 0) + monto;
    }
  }
  return total;
}

export interface GastoDelEquipo {
  gasto: number;
  /** Nombres de empresa donde el código no resolvió a una única analítica (ambigua o inexistente) — ese lado queda sin contar, no adivinado. */
  empresasSinResolver: string[];
}

/**
 * Lo facturado (posteado) a la cuenta analítica de cada equipo pedido,
 * sumando las dos empresas, en el período. Si un código no resuelve a una
 * analítica en alguna empresa, esa empresa aporta $0 para ese equipo y
 * queda avisada — mismo criterio que "enlazar al que se parece es peor
 * que null" del resto del sistema.
 */
export async function gastoAnaliticoDeEquipos(
  codigosDeEquipo: string[],
  desde: string,
  hasta: string
): Promise<Record<string, GastoDelEquipo>> {
  const codigos = [...new Set(codigosDeEquipo)];
  const resultado: Record<string, GastoDelEquipo> = {};
  for (const codigo of codigos) resultado[codigo] = { gasto: 0, empresasSinResolver: [] };
  if (!codigos.length) return resultado;

  const empresas = await empresasDeOdoo();
  const cuentasPorEmpresa = await Promise.all(empresas.map((e) => leerCuentasAnaliticas(e.id)));

  // Cada cuenta analítica pertenece a lo sumo a un equipo — se resuelve una
  // vez acá y después sólo se busca por id al recorrer las líneas.
  const codigoDelAnalyticId = new Map<number, string>();
  for (const codigo of codigos) {
    empresas.forEach((empresa, i) => {
      const deOdoo: AnaliticaDeOdoo[] = cuentasPorEmpresa[i].map((c) => ({ id: c.id, nombre: c.nombre, empresa: empresa.id }));
      const elegida = analiticaDelEquipo(codigo, deOdoo, empresa.id);
      if (elegida.analitica) codigoDelAnalyticId.set(elegida.analitica.id, codigo);
      else resultado[codigo].empresasSinResolver.push(empresa.name);
    });
  }

  if (codigoDelAnalyticId.size === 0) return resultado;

  const lineas = await buscarLeerTodo<LineaConAnalitica>(
    "account.move.line",
    dominioBase(desde, hasta),
    ["price_subtotal", "analytic_distribution", "move_id"]
  );

  const porEquipo = sumarGastoPorEquipo(
    await conTipoDeComprobante(lineas),
    codigoDelAnalyticId
  );
  for (const [codigo, gasto] of Object.entries(porEquipo)) {
    if (resultado[codigo]) resultado[codigo].gasto = gasto;
  }

  return resultado;
}

/**
 * Las mismas líneas, sabiendo si cada una es factura o nota de crédito.
 *
 * `account.move.line` no trae el `move_type`, así que hay que preguntárselo a
 * los comprobantes — una sola consulta para todos, no una por línea: con el
 * throttling de Odoo Online eso es la diferencia entre una pantalla que abre y
 * una que no.
 */
async function conTipoDeComprobante(lineas: LineaConAnalitica[]): Promise<LineaImputable[]> {
  const ids = [...new Set(lineas.map((l) => idDeRelacion(l.move_id)).filter((id): id is number => id !== null))];

  const notasDeCredito = new Set<number>();
  if (ids.length) {
    const comprobantes = await buscarLeerTodo<{ id: number }>(
      "account.move",
      [["id", "in", ids], ["move_type", "=", "in_refund"]],
      ["id"]
    );
    for (const c of comprobantes) notasDeCredito.add(c.id);
  }

  return lineas.map((l) => {
    const moveId = idDeRelacion(l.move_id);
    return {
      price_subtotal: l.price_subtotal,
      analytic_distribution: l.analytic_distribution,
      tipoDeComprobante: moveId !== null && notasDeCredito.has(moveId) ? "in_refund" : "in_invoice",
    };
  });
}

/**
 * Lo facturado (posteado, las dos empresas) en un tipo de combustible —
 * "DIESEL D500" o "INFINIA DIESEL", el nombre real del producto en Odoo—
 * en el período. **No incluye "IMPUESTO COMBUSTIBLE"**: es una línea aparte
 * de la misma factura, sin forma de repartirla entre diesel y nafta sin
 * adivinar, así que el estimado queda conservador a propósito.
 */
export async function gastoDeCombustible(nombreProducto: string, desde: string, hasta: string): Promise<number> {
  const lineas = await buscarLeer<{ price_subtotal: number }>(
    "account.move.line",
    [...dominioBase(desde, hasta), ["product_id.name", "=", nombreProducto]],
    ["price_subtotal"],
    { limite: 1000 }
  );
  return lineas.reduce((s, l) => s + l.price_subtotal, 0);
}
