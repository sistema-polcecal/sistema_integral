import { describe, it, expect } from "vitest";
import { insumosUsados, promediosDeLosFleteros, sinFactura, sinObservaciones, tarifasDeDestape } from "./recortes";
import type { Bochon, Consumo, DestapeDB, Insumo, TarifaAcarreoDB, Voladura } from "./types";

/** Lo que no le viaja al navegador de un permiso limitado a secciones. */

describe("recortes para el limitado", () => {
  it("de los insumos, sólo los que la voladura usó", () => {
    const insumos = [{ id: "anfo" }, { id: "emulex" }, { id: "booster" }] as Insumo[];
    const consumos = [{ insumo_id: "emulex" }, { insumo_id: null }, { insumo_id: "desactivado" }] as Consumo[];
    expect(insumosUsados(insumos, consumos).map((i) => i.id)).toEqual(["emulex"]);
    expect(insumosUsados(insumos, [])).toEqual([]);
  });

  it("de una voladura se van las dos facturas y queda el resto", () => {
    const v = {
      codigo: "V01D626", perf_precio_usd_m: 9, vol_tc_usd: 1400, observaciones: "nota",
      perf_odoo_move_id: 1, perf_odoo_importe: 100, perf_odoo_ref: "A-1", perf_conforme: true, perf_conforme_obs: "ok",
      vol_odoo_move_name: "BILL/1", vol_odoo_empresa: "POLYSAN", vol_conforme: false, vol_conforme_por: "u",
    } as unknown as Voladura;
    expect(sinFactura(v)).toEqual({
      codigo: "V01D626", perf_precio_usd_m: 9, vol_tc_usd: 1400, observaciones: "nota",
      perf_odoo_move_id: null, perf_odoo_importe: null, perf_odoo_ref: null, perf_conforme: null, perf_conforme_obs: null,
      vol_odoo_move_name: null, vol_odoo_empresa: null, vol_conforme: null, vol_conforme_por: null,
    });
    // No toca el original.
    expect(v.perf_odoo_importe).toBe(100);
  });

  it("de un bochón, lo mismo", () => {
    const b = { codigo: "B01D626", precio_usd_m: 5, odoo_importe: 80, odoo_move_id: 3, conforme: true, conforme_obs: "x" } as unknown as Bochon;
    expect(sinFactura(b)).toEqual({ codigo: "B01D626", precio_usd_m: 5, odoo_importe: null, odoo_move_id: null, conforme: null, conforme_obs: null });
  });

  it("a Destape le van sólo las tarifas de horas de destape", () => {
    const tarifas = [{ tipo: "horas_destape", tarifa: 1 }, { tipo: "dolomita_d1", tarifa: 2 }] as TarifaAcarreoDB[];
    expect(tarifasDeDestape(tarifas).map((t) => t.tipo)).toEqual(["horas_destape"]);
  });

  it("y los promedios de los fleteros que trabajaron ese mes", () => {
    const registros = [{ fletero_id: "a" }, { fletero_id: null }, { fletero_id: "sin-pesadas" }] as DestapeDB[];
    expect(promediosDeLosFleteros({ a: 20, b: 30 }, registros)).toEqual({ a: 20 });
  });

  it("las observaciones que la pantalla no muestra se van", () => {
    expect(sinObservaciones([{ id: 1, observaciones: "nota" }])).toEqual([{ id: 1, observaciones: null }]);
  });
});
