import { describe, it, expect } from "vitest";
import { sumarGastoPorEquipo } from "./costoDelEquipoMovil";
import type { LineaImputable } from "./repartoAnalitico";

const mapa = new Map([
  [148, "EM3"],
  [300, "EM3"], // la misma máquina en la otra empresa
  [500, "PY-A1-05"],
  [501, "PY-C1-03"],
]);

const linea = (
  monto: number,
  dist: Record<string, number> | false,
  tipo = "in_invoice"
): LineaImputable => ({
  price_subtotal: monto,
  analytic_distribution: dist,
  tipoDeComprobante: tipo,
});

describe("sumar el gasto analítico de cada equipo", () => {
  it("una nota de crédito resta del gasto del equipo", () => {
    const r = sumarGastoPorEquipo(
      [linea(1000, { "148": 100 }), linea(300, { "148": 100 }, "in_refund")],
      mapa
    );
    expect(r.EM3).toBe(700);
  });

  it("suma las dos empresas en el mismo equipo", () => {
    const r = sumarGastoPorEquipo([linea(1000, { "148": 100 }), linea(500, { "300": 100 })], mapa);
    expect(r.EM3).toBe(1500);
  });

  it("una clave con coma ya no se pierde", () => {
    // Antes, Number("148,300") era NaN y esta línea no contaba para nadie.
    const r = sumarGastoPorEquipo([linea(1000, { "148,300": 100 })], mapa);
    expect(r.EM3).toBe(1000);
  });

  it("reparte según el porcentaje y deja afuera lo que no es máquina", () => {
    const r = sumarGastoPorEquipo([linea(1000, { "148": 60, "900": 40 })], mapa);
    expect(r.EM3).toBe(600);
    expect(Object.keys(r)).toEqual(["EM3"]);
  });

  it("sin líneas no devuelve nada", () => {
    expect(sumarGastoPorEquipo([], mapa)).toEqual({});
  });
});
