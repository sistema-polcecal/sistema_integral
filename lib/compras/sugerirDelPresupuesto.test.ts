import { describe, expect, it } from "vitest";
import { sugerirProveedor, sugerirRenglon } from "./sugerirDelPresupuesto";
import type { RenglonDePresupuesto } from "./presupuestoLectura";

describe("sugerirProveedor", () => {
  const lista = [
    { id: "a", nombre: "FASE 3 S.R.L." },
    { id: "b", nombre: "Singla Hermanos" },
    { id: "c", nombre: "Bulonera del Sur" },
  ];

  it("reconoce al proveedor aunque cambie la forma social", () => {
    expect(sugerirProveedor("FASE 3 SRL", lista)).toBe("a");
  });

  it("ignora acentos y mayúsculas", () => {
    expect(sugerirProveedor("bulonera del sùr", lista)).toBe("c");
  });

  it("ante la duda no sugiere nada", () => {
    expect(sugerirProveedor("Electro Sur", lista)).toBeNull();
  });

  it("sin nombre leído no sugiere nada", () => {
    expect(sugerirProveedor(null, lista)).toBeNull();
  });

  it("con dos proveedores igual de parecidos no elige ninguno", () => {
    const dos = [
      { id: "x", nombre: "Fundición Navarro" },
      { id: "y", nombre: "Navarro Hermanos Fundición" },
    ];
    expect(sugerirProveedor("Fundiciones Navarro", dos)).toBeNull();
  });
});

describe("sugerirProveedor con nombres repetidos", () => {
  it("si dos filas del padrón se llaman igual no elige ninguna", () => {
    const dos = [
      { id: "1", nombre: "Navarro SRL" },
      { id: "2", nombre: "NAVARRO S.R.L." },
    ];
    expect(sugerirProveedor("Navarro S.R.L.", dos)).toBeNull();
  });
});

describe("sugerirRenglon", () => {
  // Fixture del archivo de test: un renglón válido del que sólo importa la
  // descripción.
  const renglon = (descripcion: string): RenglonDePresupuesto => ({
    descripcion, marca: null, cantidad: 1, precio_unitario: 100,
    descuento: 0, iva: 0.21, moneda: "ARS", dudoso: false, loQueDecia: [],
  });

  it("sugiere el renglón que comparte las palabras del pedido", () => {
    const rs = [renglon("Cable 3x2,5 mm"), renglon("Ficha macho 32A 3P+N+T")];
    expect(sugerirRenglon("Ficha Macho 32A - 3P+N+T", rs)).toBe(1);
  });

  it("con dos renglones igual de parecidos no sugiere ninguno", () => {
    const rs = [renglon("Ladrillo refractario 622"), renglon("Ladrillo refractario 322")];
    expect(sugerirRenglon("Ladrillo refractario", rs)).toBeNull();
  });

  it("sin ningún parecido devuelve null", () => {
    expect(sugerirRenglon("Anemómetro", [renglon("Cable 3x2,5 mm")])).toBeNull();
  });

  it("la ñ no se confunde con la n", () => {
    expect(sugerirRenglon("Cabaña", [renglon("Cabana")])).toBeNull();
  });

  it("las palabras de relleno no deciden: no gana el renglón largo", () => {
    const rs = [renglon("Rodamiento 6205"), renglon("Soporte para cinta transportadora")];
    expect(sugerirRenglon("Rodamiento para cinta", rs)).toBeNull();
  });

  it("una sola palabra compartida entre varias no alcanza", () => {
    expect(sugerirRenglon("Cable 3x2,5 mm", [renglon("Cable 4x6")])).toBeNull();
  });

  it("la ñ ya descompuesta tampoco se confunde con la n", () => {
    expect(sugerirRenglon("Caban\u0303a", [renglon("Cabana")])).toBeNull();
  });
});
