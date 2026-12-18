import { describe, expect, it } from "vitest";
import { ganoAlgo, permisosComoTexto, problemaDeLosGrants } from "./cambioDePermisos";

const entero = { modulo: "inventario", nivel: "lectura", secciones: null };
const stock = { modulo: "inventario", nivel: "lectura", secciones: ["stock"] };

describe("ganoAlgo", () => {
  it("achicar el módulo entero a una sección no es ganar", () => {
    expect(ganoAlgo([entero], [stock])).toBe(false);
  });

  it("pasar de limitado a entero es ganar", () => {
    expect(ganoAlgo([stock], [entero])).toBe(true);
  });

  it("sumar una sección es ganar", () => {
    expect(ganoAlgo([stock], [{ ...stock, secciones: ["stock", "x"] }])).toBe(true);
  });

  it("bajar de edición a lectura no es ganar", () => {
    expect(ganoAlgo([{ modulo: "rrhh", nivel: "edicion" }], [{ modulo: "rrhh", nivel: "lectura" }])).toBe(false);
  });

  it("sumar un módulo es ganar", () => {
    expect(ganoAlgo([entero], [entero, { modulo: "rrhh", nivel: "lectura" }])).toBe(true);
  });

  it("subir de nivel es ganar", () => {
    expect(ganoAlgo([{ modulo: "rrhh", nivel: "lectura" }], [{ modulo: "rrhh", nivel: "admin" }])).toBe(true);
  });

  it("guardar lo mismo no es ganar", () => {
    expect(ganoAlgo([stock, { modulo: "rrhh", nivel: "edicion" }], [{ modulo: "rrhh", nivel: "edicion" }, stock])).toBe(false);
  });

  it("de edición entera a lectura limitada no es ganar", () => {
    expect(ganoAlgo([{ modulo: "inventario", nivel: "edicion" }], [stock])).toBe(false);
  });
});

describe("permisosComoTexto", () => {
  it("el limitado lleva sus secciones entre corchetes", () => {
    expect(permisosComoTexto([stock])).toBe("inventario:lectura[stock]");
  });

  it("ordena y deja el entero sin corchetes", () => {
    expect(permisosComoTexto([stock, { modulo: "compras", nivel: "edicion", secciones: null }]))
      .toBe("compras:edicion, inventario:lectura[stock]");
  });

  it("vacío es (ninguno)", () => {
    expect(permisosComoTexto([])).toBe("(ninguno)");
  });
});

describe("problemaDeLosGrants", () => {
  it("acepta el entero y el limitado válido", () => {
    expect(problemaDeLosGrants([entero, { modulo: "rrhh", nivel: "admin" }])).toBeNull();
    expect(problemaDeLosGrants([stock])).toBeNull();
  });

  it("rechaza un módulo o un nivel que no existen", () => {
    expect(problemaDeLosGrants([{ modulo: "nada", nivel: "lectura" }])).toMatch(/nada/);
    expect(problemaDeLosGrants([{ modulo: "rrhh", nivel: "dios" }])).toMatch(/dios/);
  });

  it("rechaza secciones con un nivel que no es lectura", () => {
    expect(problemaDeLosGrants([{ ...stock, nivel: "edicion" }])).toMatch(/sólo.*lectura/i);
  });

  it("rechaza secciones vacías", () => {
    expect(problemaDeLosGrants([{ ...stock, secciones: [] }])).toMatch(/ninguna sección/i);
  });

  it("rechaza una sección que el módulo no tiene", () => {
    expect(problemaDeLosGrants([{ ...stock, secciones: ["stock", "kardex"] }])).toMatch(/kardex/);
    expect(problemaDeLosGrants([{ modulo: "rrhh", nivel: "lectura", secciones: ["stock"] }])).toMatch(/stock/);
  });

  it("rechaza secciones que no son un arreglo de textos", () => {
    expect(problemaDeLosGrants([{ ...stock, secciones: "stock" }])).toMatch(/lista de claves/);
  });

  it("rechaza una clave repetida", () => {
    expect(problemaDeLosGrants([{ ...stock, secciones: ["stock", "stock"] }])).toMatch(/inventario.*repetida/);
  });

  it("rechaza un módulo repetido", () => {
    expect(problemaDeLosGrants([entero, stock])).toMatch(/dos veces/);
  });
});
