import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { encabezadosConRuta, respuestaDelPorton, rutaNormalizada } from "./porton";

describe("rutaNormalizada", () => {
  it("decodifica el percent-encoding", () => {
    expect(rutaNormalizada("/%69nventario/movimientos")).toBe("/inventario/movimientos");
  });

  it("junta las barras repetidas", () => {
    expect(rutaNormalizada("//inventario//stock")).toBe("/inventario/stock");
  });

  it("un encoding roto da null", () => {
    expect(rutaNormalizada("/%E0%A4%A")).toBeNull();
  });

  it("una ruta limpia queda igual", () => {
    expect(rutaNormalizada("/inventario/stock")).toBe("/inventario/stock");
  });
});

describe("encabezadosConRuta con encoding", () => {
  it("deja la ruta normalizada, la misma con la que decide el portón", () => {
    const r = new NextRequest("https://h/%69nventario/movimientos");
    expect(encabezadosConRuta(r).get("x-sdg-ruta")).toBe("/inventario/movimientos");
  });
});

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
