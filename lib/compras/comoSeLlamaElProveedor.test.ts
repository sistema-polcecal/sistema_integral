import { describe, it, expect } from "vitest";
import { comoSeLlamaElProveedor } from "./comoSeLlamaElProveedor";

describe("cómo se nombra al proveedor de un pedido", () => {
  it("con uno dice su nombre", () => {
    expect(comoSeLlamaElProveedor(["TORRACO"])).toBe("TORRACO");
  });

  it("con varios dice cuántos", () => {
    // El nombre de los cuatro no entra en una celda de 114 px, y el que
    // importa para decidir es que son varios.
    expect(comoSeLlamaElProveedor(["TORRACO", "BOLSAFLEX"])).toBe("2 proveedores");
    expect(comoSeLlamaElProveedor(["a", "b", "c", "d"])).toBe("4 proveedores");
  });

  it("con ninguno no dice nada", () => {
    // Vacío y no un guión ni «sin proveedor»: la pantalla decide cómo se ve
    // un hueco, y en este módulo todas las columnas vacías se ven igual.
    expect(comoSeLlamaElProveedor([])).toBe("");
  });

  it("no cuenta dos veces al mismo proveedor", () => {
    expect(comoSeLlamaElProveedor(["TORRACO", "TORRACO"])).toBe("TORRACO");
  });

  it("descarta los nombres vacíos antes de contar", () => {
    // Un embed puede traer una fila sin nombre; contarla diría «2
    // proveedores» sobre un pedido que tiene uno.
    expect(comoSeLlamaElProveedor(["TORRACO", ""])).toBe("TORRACO");
    expect(comoSeLlamaElProveedor(["", "  "])).toBe("");
  });
});
