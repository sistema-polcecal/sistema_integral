import { describe, it, expect } from "vitest";
import { escalaAgradable } from "./graficosPng";

describe("escalaAgradable", () => {
  it("elige marcas redondas por encima del máximo", () => {
    expect(escalaAgradable(18.909)).toEqual({ paso: 5, tope: 20 });
    expect(escalaAgradable(1.687)).toEqual({ paso: 0.5, tope: 2 });
    expect(escalaAgradable(14336)).toEqual({ paso: 5000, tope: 15000 });
  });

  it("el tope nunca queda por debajo del máximo", () => {
    for (const max of [0.3, 1, 7.2, 99, 100, 101, 12817, 1e6]) {
      expect(escalaAgradable(max).tope).toBeGreaterThanOrEqual(max);
    }
  });

  it("sin datos o con ceros devuelve una escala usable en vez de dividir por cero", () => {
    expect(escalaAgradable(0)).toEqual({ paso: 1, tope: 1 });
    expect(escalaAgradable(NaN)).toEqual({ paso: 1, tope: 1 });
  });
});
