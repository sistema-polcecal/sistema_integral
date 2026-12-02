import { describe, it, expect } from "vitest";
import {
  armarGrilla,
  mesesDelPeriodo,
  materialesPorAnioDe,
  materialesPorCuentaDe,
  CUENTAS_DE_MANTENIMIENTO,
  type LineaConCuentaYFecha,
} from "./costoPorMaquina";

const REPUESTOS = "5.2.1.01.220";
const COMBUSTIBLE = "601401000000";

const mapa = new Map([
  [148, "EM3"],
  [300, "EM3"], // la misma máquina en la otra empresa
  [500, "PY-A1-05"],
]);
const nombres = new Map([
  ["EM3", "EM3 - CARGADORA"],
  ["PY-A1-05", "PY-A1-05 - CINTA"],
]);

const linea = (
  fecha: string,
  monto: number,
  codigoDeCuenta = REPUESTOS,
  dist: Record<string, number> | false = { "148": 100 },
  tipo = "in_invoice"
): LineaConCuentaYFecha => ({
  price_subtotal: monto,
  analytic_distribution: dist,
  tipoDeComprobante: tipo,
  codigoDeCuenta,
  fecha: `${fecha}-14`,
});

describe("los meses del período", () => {
  it("devuelve los meses calendario entre las dos fechas", () => {
    expect(mesesDelPeriodo("2026-09-15", "2026-11-02")).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
    ]);
  });

  it("un período dentro de un mismo mes da ese mes", () => {
    expect(mesesDelPeriodo("2026-09-02", "2026-09-28")).toEqual(["2026-09"]);
  });

  it("cruza el año", () => {
    expect(mesesDelPeriodo("2025-11-27", "2026-01-10")).toEqual([
      "2025-11",
      "2025-12",
      "2026-01",
    ]);
  });
});

describe("las seis cuentas", () => {
  it("son seis y Repuestos va primera", () => {
    expect(CUENTAS_DE_MANTENIMIENTO).toHaveLength(6);
    expect(CUENTAS_DE_MANTENIMIENTO[0].codigo).toBe(REPUESTOS);
  });
});

describe("la grilla de máquina por mes", () => {
  it("un mes sin ninguna línea existe igual y vale 0", () => {
    const g = armarGrilla([linea("2026-09", 1000)], mapa, nombres, ["2026-09", "2026-10"]);
    expect(g.meses).toEqual(["2026-09", "2026-10"]);
    expect(g.filas[0].porMes["2026-10"]).toBe(0);
    expect(g.filas[0].porMes["2026-09"]).toBe(1000);
  });

  it("ordena las filas por total descendente", () => {
    const g = armarGrilla(
      [linea("2026-09", 100), linea("2026-09", 900, REPUESTOS, { "500": 100 })],
      mapa,
      nombres,
      ["2026-09"]
    );
    expect(g.filas.map((f) => f.codigoDeEquipo)).toEqual(["PY-A1-05", "EM3"]);
  });

  it("suma las dos empresas en la misma fila", () => {
    const g = armarGrilla(
      [linea("2026-09", 100, REPUESTOS, { "148": 100 }), linea("2026-09", 400, REPUESTOS, { "300": 100 })],
      mapa,
      nombres,
      ["2026-09"]
    );
    expect(g.filas).toHaveLength(1);
    expect(g.filas[0].total).toBe(500);
  });

  it("separa por cuenta contable", () => {
    const g = armarGrilla(
      [linea("2026-09", 1000, REPUESTOS), linea("2026-09", 400, COMBUSTIBLE)],
      mapa,
      nombres,
      ["2026-09"]
    );
    expect(g.filas[0].porCuenta[REPUESTOS]).toBe(1000);
    expect(g.filas[0].porCuenta[COMBUSTIBLE]).toBe(400);
    expect(g.filas[0].total).toBe(1400);
  });

  it("lleva el nombre de la máquina, no sólo el código", () => {
    const g = armarGrilla([linea("2026-09", 1000)], mapa, nombres, ["2026-09"]);
    expect(g.filas[0].nombreDelEquipo).toBe("EM3 - CARGADORA");
  });

  it("una máquina sin nada en el período no aparece como fila", () => {
    const g = armarGrilla([], mapa, nombres, ["2026-09"]);
    expect(g.filas).toEqual([]);
  });

  it("una nota de crédito resta de su mes", () => {
    const g = armarGrilla(
      [linea("2026-09", 1000), linea("2026-09", 300, REPUESTOS, { "148": 100 }, "in_refund")],
      mapa,
      nombres,
      ["2026-09"]
    );
    expect(g.filas[0].porMes["2026-09"]).toBe(700);
  });

  it("una línea de un mes fuera del período no entra", () => {
    const g = armarGrilla([linea("2026-08", 1000), linea("2026-09", 400)], mapa, nombres, ["2026-09"]);
    expect(g.filas[0].total).toBe(400);
  });
});

describe("la conciliación", () => {
  it("una distribución que no suma 100 deja el resto sin analítica", () => {
    const g = armarGrilla([linea("2026-09", 1000, REPUESTOS, { "148": 60 })], mapa, nombres, ["2026-09"]);
    expect(g.conciliacion.aMaquina).toBe(600);
    expect(g.conciliacion.sinAnalitica).toBe(400);
    expect(g.conciliacion.aOtraAnalitica).toBe(0);
    expect(g.conciliacion.facturado).toBe(1000);
  });

  it("lo imputado a una analítica que no es máquina se separa", () => {
    const g = armarGrilla(
      [linea("2026-09", 1000, REPUESTOS, { "148": 60, "900": 40 })],
      mapa,
      nombres,
      ["2026-09"]
    );
    expect(g.conciliacion.aOtraAnalitica).toBe(400);
    expect(g.conciliacion.sinAnalitica).toBe(0);
  });

  it("cierra: a máquina + a otra analítica + sin analítica = facturado", () => {
    const g = armarGrilla(
      [
        linea("2026-09", 1000, REPUESTOS, { "148": 30, "900": 50 }),
        linea("2026-09", 500, COMBUSTIBLE, false),
        linea("2026-10", 200, REPUESTOS, { "500": 100 }),
      ],
      mapa,
      nombres,
      ["2026-09", "2026-10"]
    );
    const { facturado, aMaquina, aOtraAnalitica, sinAnalitica } = g.conciliacion;
    expect(aMaquina + aOtraAnalitica + sinAnalitica).toBeCloseTo(facturado, 6);
    expect(facturado).toBe(1700);
  });

  it("no cuenta lo que quedó fuera del período", () => {
    const g = armarGrilla([linea("2026-08", 1000), linea("2026-09", 400)], mapa, nombres, ["2026-09"]);
    expect(g.conciliacion.facturado).toBe(400);
  });

  it("la suma de las filas da lo mismo que aMaquina", () => {
    const g = armarGrilla(
      [linea("2026-09", 1000), linea("2026-09", 900, REPUESTOS, { "500": 100 })],
      mapa,
      nombres,
      ["2026-09"]
    );
    const suma = g.filas.reduce((s, f) => s + f.total, 0);
    expect(suma).toBeCloseTo(g.conciliacion.aMaquina, 6);
  });
});

describe("lo facturado a una máquina, por año", () => {
  it("agrupa por el año de la fecha contable", () => {
    const g = materialesPorAnioDe(
      [linea("2026-09", 1000), linea("2025-03", 400), linea("2026-01", 100)],
      mapa,
      "EM3"
    );
    expect(g).toEqual({ "2026": 1100, "2025": 400 });
  });

  it("no cuenta lo de otra máquina", () => {
    const g = materialesPorAnioDe(
      [linea("2026-09", 1000), linea("2026-09", 900, REPUESTOS, { "500": 100 })],
      mapa,
      "EM3"
    );
    expect(g).toEqual({ "2026": 1000 });
  });

  it("una nota de crédito resta de su año", () => {
    const g = materialesPorAnioDe(
      [linea("2026-09", 1000), linea("2026-02", 300, REPUESTOS, { "148": 100 }, "in_refund")],
      mapa,
      "EM3"
    );
    expect(g).toEqual({ "2026": 700 });
  });

  it("sin nada devuelve un objeto vacío, que no es lo mismo que null", () => {
    expect(materialesPorAnioDe([], mapa, "EM3")).toEqual({});
  });
});

/*
 * Lo que el usuario pidio con todas las letras —«discriminando repuestos»— y
 * que la grilla ya tenia: la ficha de un equipo lo mostraba como un solo
 * «Materiales», asi que no se podia saber cuanto de eso era combustible.
 */
describe("lo facturado a una máquina, por cuenta contable", () => {
  it("separa las seis cuentas", () => {
    const g = materialesPorCuentaDe(
      [linea("2026-09", 1000, REPUESTOS), linea("2026-02", 400, COMBUSTIBLE)],
      mapa,
      "EM3"
    );
    expect(g).toEqual({ [REPUESTOS]: 1000, [COMBUSTIBLE]: 400 });
  });

  it("no cuenta lo de otra máquina", () => {
    const g = materialesPorCuentaDe(
      [linea("2026-09", 1000), linea("2026-09", 900, REPUESTOS, { "500": 100 })],
      mapa,
      "EM3"
    );
    expect(g).toEqual({ [REPUESTOS]: 1000 });
  });

  it("una nota de crédito resta de su cuenta", () => {
    const g = materialesPorCuentaDe(
      [linea("2026-09", 1000), linea("2026-02", 300, REPUESTOS, { "148": 100 }, "in_refund")],
      mapa,
      "EM3"
    );
    expect(g).toEqual({ [REPUESTOS]: 700 });
  });

  /* Una cuenta sin nada no es una fila en cero: no aparece. */
  it("sin nada devuelve un objeto vacío", () => {
    expect(materialesPorCuentaDe([], mapa, "EM3")).toEqual({});
  });
});
