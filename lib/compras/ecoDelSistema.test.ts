import { describe, it, expect } from "vitest";
import { esEcoDelSistema, esEcoAlReleer } from "./ecoDelSistema";

describe("esEcoDelSistema", () => {
  it("una fila con un id que el sistema conoce es su propio eco", () => {
    expect(esEcoDelSistema(["2301", "", "x"], 2, new Set(["x"]))).toBe(true);
  });
  it("una fila con un id desconocido no lo es: alguien la escribió afuera", () => {
    expect(esEcoDelSistema(["2301", "", "y"], 2, new Set(["x"]))).toBe(false);
  });
  it("sin columna de id ninguna fila es eco", () => {
    expect(esEcoDelSistema(["2301", ""], -1, new Set(["x"]))).toBe(false);
  });
  it("una celda vacía no es eco", () => {
    expect(esEcoDelSistema(["2301", "", ""], 2, new Set(["x"]))).toBe(false);
  });
});

describe("esEcoAlReleer", () => {
  const ids = new Set(["x"]);
  const filasApp = new Set([5, 6]);

  it("transición: sin columna de id, la fila cuyo número es de una cotización 'app' se saltea", () => {
    expect(esEcoAlReleer(["2301", ""], -1, ids, 5, filasApp)).toBe(true);
  });
  it("transición: con la columna pero la celda vacía, también", () => {
    expect(esEcoAlReleer(["2301", "", ""], 2, ids, 6, filasApp)).toBe(true);
  });
  it("sin id y con un número de fila que no es de 'app' entra como presupuesto", () => {
    expect(esEcoAlReleer(["2301", ""], -1, ids, 7, filasApp)).toBe(false);
  });
  it("con un id desconocido el número de fila no la salva: alguien la escribió afuera", () => {
    expect(esEcoAlReleer(["2301", "", "y"], 2, ids, 5, filasApp)).toBe(false);
  });
  it("con un id conocido es eco aunque el número de fila no coincida", () => {
    expect(esEcoAlReleer(["2301", "", "x"], 2, ids, 99, filasApp)).toBe(true);
  });
});
