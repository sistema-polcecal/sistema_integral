import { describe, expect, it } from "vitest";
import {
  enlacesPorProveedor,
  sinEnlace,
  type FilaDeEnlaceOdoo,
} from "./enlacesDeOdoo";

const EMPRESAS = [
  { id: "e-pol", nombre: "POLCECAL" },
  { id: "e-ysa", nombre: "POLYSAN" },
];

const fila = (
  proveedor_id: string,
  empresa_id: string,
  odoo_partner_id: number,
  cuit: string | null = null
): FilaDeEnlaceOdoo => ({ proveedor_id, empresa_id, odoo_partner_id, cuit });

describe("enlacesPorProveedor", () => {
  it("agrupa por proveedor y nombra la empresa", () => {
    const r = enlacesPorProveedor(
      [fila("p1", "e-pol", 10, "30-1"), fila("p2", "e-ysa", 20)],
      EMPRESAS
    );
    expect(r.p1).toEqual([
      { empresaId: "e-pol", nombre: "POLCECAL", odooPartnerId: 10, cuit: "30-1" },
    ]);
    expect(r.p2).toEqual([
      { empresaId: "e-ysa", nombre: "POLYSAN", odooPartnerId: 20, cuit: null },
    ]);
  });

  it("devuelve los dos enlaces del proveedor que está en las dos empresas", () => {
    // Las filas llegan en el orden inverso: el resultado sigue el de `empresas`.
    const r = enlacesPorProveedor(
      [fila("p1", "e-ysa", 11), fila("p1", "e-pol", 10)],
      EMPRESAS
    );
    expect(r.p1).toHaveLength(2);
    expect(r.p1.map((e) => e.nombre)).toEqual(["POLCECAL", "POLYSAN"]);
  });

  it("saltea la fila de una empresa que no está en la lista, sin romper", () => {
    // Una empresa dada de baja: el proveedor queda con los enlaces que sí se
    // pueden nombrar, y nunca con `nombre: undefined`.
    const r = enlacesPorProveedor(
      [fila("p1", "e-baja", 99), fila("p1", "e-pol", 10)],
      EMPRESAS
    );
    expect(r.p1).toHaveLength(1);
    expect(r.p1[0].nombre).toBe("POLCECAL");
    expect(JSON.stringify(r)).not.toContain("undefined");
  });

  it("no inventa una entrada para un proveedor sin filas", () => {
    const r = enlacesPorProveedor([fila("p1", "e-pol", 10)], EMPRESAS);
    expect("p2" in r).toBe(false);
    expect(Object.keys(r)).toEqual(["p1"]);
  });
});

describe("sinEnlace", () => {
  it("es true con undefined y con lista vacía", () => {
    expect(sinEnlace(undefined)).toBe(true);
    expect(sinEnlace([])).toBe(true);
  });

  it("es false con un solo enlace, aunque el proveedor pudiera tener dos", () => {
    // 39 proveedores de una sola fila y ninguno declara su empresa: el sistema
    // no sabe si está completo, y no lo adivina.
    const r = enlacesPorProveedor([fila("p1", "e-pol", 10)], EMPRESAS);
    expect(sinEnlace(r.p1)).toBe(false);
  });
});
