import { describe, expect, it } from "vitest";
import { textoDeLoYaUsado } from "./archivoYaUsado";

describe("textoDeLoYaUsado", () => {
  it("dice en qué pedido se usó y qué se tomó", () => {
    expect(textoDeLoYaUsado([{ nro_ri: 2501, descripcion: "Ficha macho 32A" }], 2488))
      .toBe("Ya lo subiste en el pedido 2501, donde tomaste «Ficha macho 32A».");
  });

  it("sin usos anteriores no dice nada", () => {
    expect(textoDeLoYaUsado([], 2488)).toBeNull();
  });

  it("avisa distinto cuando ya se usó en ESTE mismo pedido", () => {
    expect(textoDeLoYaUsado([{ nro_ri: 2488, descripcion: "Cable 3x2,5" }], 2488))
      .toMatch(/en este mismo pedido/);
  });

  it("nombra los tres pedidos cuando fueron tres", () => {
    const t = textoDeLoYaUsado(
      [{ nro_ri: 2501, descripcion: "A" }, { nro_ri: 2502, descripcion: "B" }, { nro_ri: 2503, descripcion: "C" }], 2488);
    expect(t).toMatch(/2501/); expect(t).toMatch(/2503/);
  });
});

describe("renglonYaTomado", () => {
  const tomados = [{ marca: "Schneider", precio_unitario: 1500, cantidad: 4 }];
  const base = { marca: "schneider ", precio_unitario: 1500, cantidad: 4 };

  it("reconoce por marca, precio y cantidad, sin mirar mayúsculas", async () => {
    const { renglonYaTomado } = await import("./archivoYaUsado");
    expect(renglonYaTomado(base, tomados)).toBe(true);
  });

  it("si falta cualquiera de los tres, no coincide", async () => {
    const { renglonYaTomado } = await import("./archivoYaUsado");
    expect(renglonYaTomado({ ...base, precio_unitario: 1600 }, tomados)).toBe(false);
    expect(renglonYaTomado({ ...base, cantidad: 5 }, tomados)).toBe(false);
    expect(renglonYaTomado({ ...base, cantidad: null }, tomados)).toBe(false);
  });

  it("una marca vacía o null no es comodín", async () => {
    const { renglonYaTomado } = await import("./archivoYaUsado");
    const sinMarca = [{ marca: null, precio_unitario: 1500, cantidad: 4 }];
    expect(renglonYaTomado({ marca: null, precio_unitario: 1500, cantidad: 4 }, sinMarca)).toBe(false);
    expect(renglonYaTomado({ marca: "  ", precio_unitario: 1500, cantidad: 4 }, sinMarca)).toBe(false);
  });
});
