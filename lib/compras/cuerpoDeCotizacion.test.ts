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
