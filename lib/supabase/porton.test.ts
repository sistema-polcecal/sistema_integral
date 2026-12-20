import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { encabezadosConRuta, respuestaDelPorton } from "./porton";

const pedido = () =>
  new NextRequest("https://h/inventario/stock", { headers: { "x-sdg-ruta": "/trucho" } });

describe("encabezadosConRuta", () => {
  it("pisa el x-sdg-ruta que mande el cliente con la ruta de verdad", () => {
    expect(encabezadosConRuta(pedido()).get("x-sdg-ruta")).toBe("/inventario/stock");
  });
});

describe("respuestaDelPorton", () => {
  it("redirigir es un 307 a la misma origin", () => {
    const r = respuestaDelPorton(pedido(), { tipo: "redirigir", a: "/inventario/stock" });
    expect(r?.status).toBe(307);
    expect(r?.headers.get("location")).toBe("https://h/inventario/stock");
  });

  it("prohibido es un 403 con el cuerpo exacto", async () => {
    const r = respuestaDelPorton(pedido(), { tipo: "prohibido" });
    expect(r?.status).toBe(403);
    expect(await r?.json()).toEqual({ error: "Sin acceso a esta sección" });
  });

  it("pasa no devuelve respuesta", () => {
    expect(respuestaDelPorton(pedido(), { tipo: "pasa" })).toBeNull();
  });
});
