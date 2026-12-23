import { describe, it, expect } from "vitest";
import { problemasDelCuerpo } from "./cuerpoDeCotizacion";

describe("problemasDelCuerpo", () => {
  it("acepta un cuerpo con números", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: 100, iva: 0.21 })).toEqual([]);
  });

  it("rechaza un precio que no es número y lo nombra", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: "3.9OO" }).join(" "))
      .toMatch(/Precio unitario.*no es un número/);
  });

  it("rechaza un Infinity y un NaN", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: Infinity })).toHaveLength(1);
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: NaN })).toHaveLength(1);
  });

  it("un campo ausente no es un problema: sólo el que viene se comprueba", () => {
    expect(problemasDelCuerpo({ proveedor_id: "x", precio_unitario: 100 })).toEqual([]);
  });

  it("un opcional vacío o null no es un problema: la ruta lo guarda como null", () => {
    expect(
      problemasDelCuerpo({ cantidad: null, descuento: "", iva: undefined, costo_envio: null })
    ).toEqual([]);
  });

  it("nombra cada campo malo, todos juntos", () => {
    const problemas = problemasDelCuerpo({
      precio_unitario: "abc", cantidad: "x", descuento: {}, iva: "21%", costo_envio: [],
    });
    expect(problemas).toHaveLength(5);
  });

  it("un número en texto no pasa: el parser de la pantalla ya lo resolvió", () => {
    expect(problemasDelCuerpo({ precio_unitario: "100" })).toHaveLength(1);
  });

  it("un precio null no pasa por acá: lo frena la comprobación de que esté presente", () => {
    // problemasDelCuerpo no inventa un problema donde la ruta ya tiene el suyo.
    expect(problemasDelCuerpo({ precio_unitario: null })).toEqual([]);
  });
});

describe("problemasDelCuerpo · la moneda", () => {
  it("ARS y USD pasan", () => {
    expect(problemasDelCuerpo({ moneda: "ARS" })).toEqual([]);
    expect(problemasDelCuerpo({ moneda: "USD" })).toEqual([]);
  });

  it("sin moneda está bien: la columna tiene default ARS", () => {
    expect(problemasDelCuerpo({ precio_unitario: 100 })).toEqual([]);
  });

  it("una moneda que no existe se nombra, en castellano y antes de la base", () => {
    // Las cuatro transcripciones plausibles de un papel. Sin esto llegaban al
    // insert y volvían como «violates check constraint», tal cual, a la
    // pantalla de quien carga.
    for (const cruda of ["EUR", "U$S", "DOLARES", "PESOS"]) {
      const problemas = problemasDelCuerpo({ moneda: cruda });
      expect(problemas).toHaveLength(1);
      expect(problemas[0]).toContain(cruda);
      expect(problemas[0]).toMatch(/ARS \(pesos\) o USD \(dólares\)/);
    }
  });

  it("no se acomoda a la que se le parece: «U$S» no es USD", () => {
    // Elegir la moneda de un presupuesto por parecido es un error de un orden
    // de magnitud. Lo decide una persona.
    expect(problemasDelCuerpo({ moneda: "U$S" })).toHaveLength(1);
    expect(problemasDelCuerpo({ moneda: "ars" })).toHaveLength(1);
  });

  it("vacía o null tampoco pasa: la columna es not null", () => {
    expect(problemasDelCuerpo({ moneda: "" })).toHaveLength(1);
    expect(problemasDelCuerpo({ moneda: null })).toHaveLength(1);
    expect(problemasDelCuerpo({ moneda: "" })[0]).toMatch(/vacía/);
  });

  it("se junta con los problemas de los números, no los reemplaza", () => {
    expect(problemasDelCuerpo({ precio_unitario: "abc", moneda: "EUR" })).toHaveLength(2);
  });
});
