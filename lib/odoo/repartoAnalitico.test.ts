import { describe, it, expect } from "vitest";
import {
  montoConSigno,
  repartirEntreMaquinas,
  loQueNoEsDeMaquina,
  type LineaImputable,
} from "./repartoAnalitico";

/*
 * El 900 no está en el mapa a propósito: es TALLER ELÉCTRICO, una analítica de
 * verdad que no es una máquina. El 148 y el 302 son la misma máquina en las dos
 * empresas, que es como Odoo guarda a EM3.
 */
const mapa = new Map([
  [148, "EM3"],
  [302, "EM3"],
  [500, "PY-A1-05"],
  [501, "PY-C1-03"],
]);

const factura = (
  dist: Record<string, number> | false,
  monto = 1000
): LineaImputable => ({
  price_subtotal: monto,
  analytic_distribution: dist,
  tipoDeComprobante: "in_invoice",
});

describe("el signo del monto", () => {
  it("una nota de crédito resta", () => {
    expect(
      montoConSigno({ ...factura({ "148": 100 }), tipoDeComprobante: "in_refund" })
    ).toBe(-1000);
  });

  it("una factura suma", () => {
    expect(montoConSigno(factura({ "148": 100 }))).toBe(1000);
  });
});

describe("repartir una línea entre las máquinas que nombra", () => {
  it("reparte según el porcentaje", () => {
    expect(repartirEntreMaquinas(factura({ "148": 60 }), mapa)).toEqual([
      { codigo: "EM3", monto: 600 },
    ]);
  });

  it("una clave con coma que nombra DOS máquinas se parte en dos", () => {
    // Medido: PY-A1-05 + PY-C1-03 al 50 % de $98.622. Darle el porcentaje
    // entero a cada una contaría la línea dos veces.
    expect(repartirEntreMaquinas(factura({ "500,501": 50 }, 1000), mapa)).toEqual([
      { codigo: "PY-A1-05", monto: 250 },
      { codigo: "PY-C1-03", monto: 250 },
    ]);
  });

  it("una clave con coma donde sólo una es máquina le da el porcentaje entero", () => {
    expect(repartirEntreMaquinas(factura({ "900,148": 100 }, 1000), mapa)).toEqual([
      { codigo: "EM3", monto: 1000 },
    ]);
  });

  it("dos ids de la misma máquina en una clave no la cuentan dos veces", () => {
    expect(repartirEntreMaquinas(factura({ "148,302": 100 }, 1000), mapa)).toEqual([
      { codigo: "EM3", monto: 1000 },
    ]);
  });

  it("un id que ya no existe en Odoo no cuenta ni rompe", () => {
    expect(repartirEntreMaquinas(factura({ "99999": 100 }), mapa)).toEqual([]);
  });

  it("sin distribución analítica no reparte nada", () => {
    expect(repartirEntreMaquinas(factura(false), mapa)).toEqual([]);
  });

  it("una nota de crédito reparte en negativo", () => {
    const nc = { ...factura({ "148": 100 }), tipoDeComprobante: "in_refund" };
    expect(repartirEntreMaquinas(nc, mapa)).toEqual([{ codigo: "EM3", monto: -1000 }]);
  });
});

describe("lo que no cayó en ninguna máquina", () => {
  it("separa lo imputado a una analítica que no es máquina", () => {
    expect(loQueNoEsDeMaquina(factura({ "148": 60, "900": 40 }), mapa)).toEqual({
      aOtraAnalitica: 400,
      sinAnalitica: 0,
    });
  });

  it("una línea sin analítica va entera a sinAnalitica", () => {
    expect(loQueNoEsDeMaquina(factura(false), mapa)).toEqual({
      aOtraAnalitica: 0,
      sinAnalitica: 1000,
    });
  });

  /*
   * El resto de una imputación parcial no está en ninguna analítica, así que
   * va a `sinAnalitica` y no a `aOtraAnalitica`. Decirle "a otra analítica" a
   * plata que no tiene ninguna sería mentir en la pantalla justo donde la
   * pantalla existe para no mentir.
   */
  it("el resto de una distribución que no suma 100 queda sin analítica", () => {
    expect(loQueNoEsDeMaquina(factura({ "148": 60 }), mapa)).toEqual({
      aOtraAnalitica: 0,
      sinAnalitica: 400,
    });
  });

  it("las tres partes cierran contra el monto de la línea", () => {
    const linea = factura({ "148": 30, "900": 50 }, 1000);
    const aMaquina = repartirEntreMaquinas(linea, mapa).reduce((s, p) => s + p.monto, 0);
    const { aOtraAnalitica, sinAnalitica } = loQueNoEsDeMaquina(linea, mapa);
    expect(aMaquina + aOtraAnalitica + sinAnalitica).toBe(montoConSigno(linea));
  });
});
