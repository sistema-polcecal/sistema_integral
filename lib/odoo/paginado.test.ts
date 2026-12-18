import { describe, it, expect } from "vitest";
import { traerPaginando } from "./paginado";

describe("traer de Odoo de a páginas", () => {
  it("pide otra página mientras la anterior venga llena", async () => {
    const todo = Array.from({ length: 250 }, (_, i) => i);
    const pedidos: number[] = [];
    const r = await traerPaginando(async (d, l) => {
      pedidos.push(d);
      return todo.slice(d, d + l);
    }, 100);
    expect(r).toHaveLength(250);
    expect(pedidos).toEqual([0, 100, 200]);
  });

  it("una página a medio llenar corta", async () => {
    const pedidos: number[] = [];
    const r = await traerPaginando(async (d) => {
      pedidos.push(d);
      return d === 0 ? [1, 2] : [];
    }, 100);
    expect(r).toEqual([1, 2]);
    expect(pedidos).toEqual([0]);
  });

  it("exactamente un múltiplo del tamaño pide una página más y se detiene", async () => {
    const pedidos: number[] = [];
    await traerPaginando(async (d, l) => {
      pedidos.push(d);
      return d === 0 ? Array<number>(l).fill(0) : [];
    }, 100);
    expect(pedidos).toEqual([0, 100]);
  });

  it("sin nada que traer pide una sola vez", async () => {
    const pedidos: number[] = [];
    const r = await traerPaginando(async (d) => {
      pedidos.push(d);
      return [];
    }, 100);
    expect(r).toEqual([]);
    expect(pedidos).toEqual([0]);
  });

  it("devuelve las páginas en orden", async () => {
    const r = await traerPaginando(async (d, l) => {
      const todo = ["a", "b", "c", "d", "e"];
      return todo.slice(d, d + l);
    }, 2);
    expect(r).toEqual(["a", "b", "c", "d", "e"]);
  });
});
