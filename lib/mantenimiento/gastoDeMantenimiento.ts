/**
 * Traer de Odoo lo facturado en las seis cuentas de mantenimiento, resuelto a
 * máquinas del SdG.
 *
 * Es la frontera impura: toda la lógica vive en
 * [costoPorMaquina.ts](./costoPorMaquina.ts) y en
 * [repartoAnalitico.ts](@/lib/odoo/repartoAnalitico), que son los que tienen
 * tests. Acá sólo se lee y se arma el mapa.
 *
 * ## Tres cosas que deciden si el número está bien
 *
 * **No se filtra por `analytic_distribution != false`.** La conciliación
 * necesita las líneas sin analítica para poder decir cuánto quedó sin imputar:
 * filtrarlas haría que el total facturado de la pantalla no coincida con el de
 * Odoo, que es el único control que alguien puede hacer a mano.
 *
 * **Un equipo que no resuelve a una analítica no vale $0.** Sale en
 * `noMedibles` con el motivo. Medido el 01/12/2026: de 269 equipos activos,
 * 244 resuelven, **10 quedan ambiguos** —son códigos que son prefijo-con-guión
 * de otro, y `PO-A1` matchea las 46 analíticas de sus propias `PO-A1-NN`— y
 * **15 no tienen ninguna analítica**.
 *
 * **El mes lo decide `date`**, la fecha contable, y nunca `invoice_date`: una
 * factura del 28 posteada el 3 cae en una columna distinta según cuál se use, y
 * las facturas que se cargan juntas y tarde se amontonarían todas en un mes.
 *
 * ## Qué tiene que dar
 *
 * Comprobado contra la copia de producción el 01/12/2026, ventana
 * 2025-11-27 → 2026-11-27: **$419.056.097 repartidos en 117 máquinas**, 25
 * equipos en `noMedibles` y `cuentasQueFaltan` vacío. Si da **66 máquinas y
 * $465,7 M**, el emparejamiento volvió a una regla suelta y las plantas se
 * están llevando el gasto de sus propias máquinas — ver el docstring de
 * `analiticaDelEquipo()`.
 */

import { buscarLeerTodo, empresasDeOdoo, idDeRelacion, type Many2One } from "@/lib/odoo/client";
import { leerCuentasAnaliticas } from "@/lib/odoo/catalogoContable";
import { analiticaDelEquipo, type AnaliticaDeOdoo } from "@/lib/facturacion/analiticaDelEquipo";
import { CUENTAS_DE_MANTENIMIENTO, type LineaConCuentaYFecha } from "./costoPorMaquina";

export interface EquipoAMedir {
  codigo: string;
  nombre: string;
}

export interface EquipoNoMedible {
  codigo: string;
  nombre: string;
  motivo: string;
}

export interface LecturaDeMantenimiento {
  lineas: LineaConCuentaYFecha[];
  codigoPorAnalyticId: Map<number, string>;
  noMedibles: EquipoNoMedible[];
  /** Alguna de las seis que no resolvió en alguna empresa. Se avisa, no se calla. */
  cuentasQueFaltan: string[];
}

interface CuentaContableCruda {
  id: number;
  code: string;
  company_id: Many2One;
}

interface LineaCruda {
  price_subtotal: number;
  analytic_distribution: Record<string, number> | false;
  date: string;
  account_id: Many2One;
  move_id: Many2One;
}

/** Sólo lo efectivamente contabilizado — un borrador no es un gasto real. */
function dominioDeLineas(desde: string, hasta: string, cuentas: number[]): unknown[] {
  return [
    ["move_id.move_type", "in", ["in_invoice", "in_refund"]],
    ["display_type", "=", "product"],
    ["parent_state", "=", "posted"],
    ["date", ">=", desde],
    ["date", "<=", hasta],
    ["account_id", "in", cuentas],
  ];
}

export async function leerGastoDeMantenimiento(
  equipos: EquipoAMedir[],
  desde: string,
  hasta: string
): Promise<LecturaDeMantenimiento> {
  const codigosDeCuenta = CUENTAS_DE_MANTENIMIENTO.map((c) => c.codigo);
  const empresas = await empresasDeOdoo();

  const cuentas = await buscarLeerTodo<CuentaContableCruda>(
    "account.account",
    [["code", "in", codigosDeCuenta]],
    ["code", "company_id"]
  );

  /*
   * Una cuenta que falte en una empresa haría desaparecer la mitad de su gasto
   * sin un solo error, así que se mira y se avisa. Medido el 01/12/2026: las
   * seis existen en las dos, con el mismo código.
   */
  const cuentasQueFaltan: string[] = [];
  for (const codigo of codigosDeCuenta) {
    const empresasConLaCuenta = new Set(
      cuentas.filter((c) => c.code === codigo).map((c) => idDeRelacion(c.company_id))
    );
    const faltan = empresas.filter((e) => !empresasConLaCuenta.has(e.id));
    if (faltan.length) {
      cuentasQueFaltan.push(`${codigo} no existe en ${faltan.map((e) => e.name).join(" ni ")}`);
    }
  }

  const codigoDeCuentaPorId = new Map(cuentas.map((c) => [c.id, c.code]));
  const idsDeCuenta = cuentas.map((c) => c.id);
  if (!idsDeCuenta.length) {
    return {
      lineas: [],
      codigoPorAnalyticId: new Map(),
      noMedibles: equipos.map((e) => ({ ...e, motivo: "Odoo no tiene ninguna de las seis cuentas." })),
      cuentasQueFaltan,
    };
  }

  const analiticasPorEmpresa = await Promise.all(
    empresas.map((e) => leerCuentasAnaliticas(e.id))
  );

  const codigoPorAnalyticId = new Map<number, string>();
  const noMedibles: EquipoNoMedible[] = [];
  for (const equipo of equipos) {
    const motivos: string[] = [];
    let resolvioEnAlguna = false;

    empresas.forEach((empresa, i) => {
      const deOdoo: AnaliticaDeOdoo[] = analiticasPorEmpresa[i].map((c) => ({
        id: c.id,
        nombre: c.nombre,
        empresa: empresa.id,
      }));
      const elegida = analiticaDelEquipo(equipo.codigo, deOdoo, empresa.id);
      if (elegida.analitica) {
        codigoPorAnalyticId.set(elegida.analitica.id, equipo.codigo);
        resolvioEnAlguna = true;
      } else {
        motivos.push(elegida.motivo);
      }
    });

    // Resolver en una empresa alcanza: lo normal es que la máquina sólo tenga
    // analítica donde se le factura. No medible es no resolver en ninguna.
    if (!resolvioEnAlguna) {
      noMedibles.push({ ...equipo, motivo: [...new Set(motivos)].join(" ") });
    }
  }

  const crudas = await buscarLeerTodo<LineaCruda>(
    "account.move.line",
    dominioDeLineas(desde, hasta, idsDeCuenta),
    ["price_subtotal", "analytic_distribution", "date", "account_id", "move_id"]
  );

  const notasDeCredito = await idsDeNotasDeCredito(crudas.map((l) => idDeRelacion(l.move_id)));

  const lineas: LineaConCuentaYFecha[] = crudas.map((l) => {
    const moveId = idDeRelacion(l.move_id);
    const cuentaId = idDeRelacion(l.account_id);
    return {
      price_subtotal: l.price_subtotal,
      analytic_distribution: l.analytic_distribution,
      tipoDeComprobante: moveId !== null && notasDeCredito.has(moveId) ? "in_refund" : "in_invoice",
      codigoDeCuenta: cuentaId !== null ? (codigoDeCuentaPorId.get(cuentaId) ?? "") : "",
      fecha: l.date,
    };
  });

  return { lineas, codigoPorAnalyticId, noMedibles, cuentasQueFaltan };
}

/**
 * Cuáles de esos comprobantes son notas de crédito.
 *
 * `account.move.line` no trae el `move_type`, y el signo depende de él: una
 * nota de crédito viene con `price_subtotal` positivo y tiene que restar. Va
 * una sola consulta para todos y no una por línea.
 */
async function idsDeNotasDeCredito(ids: (number | null)[]): Promise<Set<number>> {
  const unicos = [...new Set(ids.filter((id): id is number => id !== null))];
  if (!unicos.length) return new Set();

  const comprobantes = await buscarLeerTodo<{ id: number }>(
    "account.move",
    [
      ["id", "in", unicos],
      ["move_type", "=", "in_refund"],
    ],
    ["id"]
  );
  return new Set(comprobantes.map((c) => c.id));
}
