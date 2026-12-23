import { describe, it, expect, vi, beforeEach } from "vitest";

const headersMock = vi.fn();
vi.mock("next/headers", () => ({ headers: () => headersMock() }));

import { rutaDelPedido, ENCABEZADO_RUTA } from "./rutaDelPedido";

describe("rutaDelPedido", () => {
  // Con llaves: si el arrow devuelve el mock, vitest lo toma como teardown y lo
  // llama después del test.
  beforeEach(() => {
    headersMock.mockReset();
  });

  it("devuelve la ruta que dejó el proxy en el encabezado", async () => {
    headersMock.mockResolvedValue(new Headers({ [ENCABEZADO_RUTA]: "/rrhh/x" }));
    expect(await rutaDelPedido()).toBe("/rrhh/x");
  });

  it("sin el encabezado devuelve undefined", async () => {
    headersMock.mockResolvedValue(new Headers());
    expect(await rutaDelPedido()).toBeUndefined();
  });

  it("fuera de un pedido (headers tira) devuelve undefined", async () => {
    headersMock.mockImplementation(() => {
      throw new Error("headers fue llamado fuera de un pedido");
    });
    expect(await rutaDelPedido()).toBeUndefined();
  });
});
