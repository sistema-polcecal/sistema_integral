import { describe, it, expect } from "vitest";
import { numeroDeCampo } from "./numeroDeCampo";

describe("numeroDeCampo", () => {
  it.each([
    ["12.500", 12500],
    ["12.500,50", 12500.5],
    ["1.234.567", 1234567],
    ["12500,50", 12500.5],
    ["12.5", 12.5],
    ["12500.5", 12500.5],
    ["  21 ", 21],
    ["0,5", 0.5],
    ["0.500", 0.5],
    ["0.125", 0.125],
    ["0.750", 0.75],
    ["1,234.56", 1234.56],
  ])("%s → %s", (texto, esperado) => {
    expect(numeroDeCampo(texto)).toBe(esperado);
  });

  it("vacío y lo que no es un número dan null", () => {
    expect(numeroDeCampo("")).toBeNull();
    expect(numeroDeCampo("   ")).toBeNull();
    expect(numeroDeCampo("abc")).toBeNull();
    expect(numeroDeCampo("12,3,4")).toBeNull();
    expect(numeroDeCampo("1e3")).toBeNull();
    expect(numeroDeCampo("-12.500")).toBeNull();
    expect(numeroDeCampo("-3,5")).toBeNull();
  });
});
