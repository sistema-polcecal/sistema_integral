import { describe, expect, it } from "vitest";
import type { Estado } from "./tarea";
import {
  TOPE_DE_HECHAS,
  elTablero,
  lasQueSeDibujan,
  losPasos,
  type TareaDelTablero,
} from "./tablero";

const HOY = "2026-12-22";

function tarea(numero: number, estado: Estado, mas: Partial<TareaDelTablero> = {}): TareaDelTablero {
  return {
    id: `t${numero}`,
    numero,
    titulo: `Tarea ${numero}`,
    estado,
    area: "compras",
    vence: null,
    cerrada_el: null,
    responsable: null,
    pasos: [],
    ...mas,
  };
}

const numeros = (tareas: TareaDelTablero[]) => tareas.map((t) => t.numero);

describe("el tablero", () => {
  it("reparte cada tarjeta en la columna de su estado", () => {
    const { columnas } = elTablero(
      [tarea(1, "HECHA"), tarea(2, "PARA_HACER"), tarea(3, "ESPERANDO"), tarea(4, "EN_CURSO")],
      HOY,
      { area: "", verCanceladas: false }
    );
    expect(columnas.map((c) => [c.estado, numeros(c.tareas)])).toEqual([
      ["PARA_HACER", [2]],
      ["EN_CURSO", [4]],
      ["ESPERANDO", [3]],
      ["HECHA", [1]],
    ]);
  });

  it("ordena cada columna con lo vencido arriba", () => {
    const { columnas } = elTablero(
      [
        tarea(1, "PARA_HACER"),
        tarea(2, "PARA_HACER", { vence: "2027-01-10" }),
        tarea(3, "PARA_HACER", { vence: "2026-12-01" }),
      ],
      HOY,
      { area: "", verCanceladas: false }
    );
    expect(numeros(columnas[0].tareas)).toEqual([3, 2, 1]);
  });

  it("no dibuja las canceladas salvo que se las pida", () => {
    const tareas = [
      tarea(1, "CANCELADA", { cerrada_el: "2026-12-01T10:00:00Z" }),
      tarea(2, "CANCELADA", { cerrada_el: "2026-12-20T10:00:00Z" }),
      tarea(3, "HECHA"),
    ];
    const sin = elTablero(tareas, HOY, { area: "", verCanceladas: false });
    expect(sin.canceladas).toEqual([]);
    expect(sin.columnas.flatMap((c) => numeros(c.tareas))).toEqual([3]);

    const con = elTablero(tareas, HOY, { area: "", verCanceladas: true });
    // La cancelada más reciente primero, y nunca en «Hecho».
    expect(numeros(con.canceladas)).toEqual([2, 1]);
    expect(con.columnas.flatMap((c) => numeros(c.tareas))).toEqual([3]);
  });

  it("filtra por el área a la que se le pide, también las canceladas", () => {
    const { columnas, canceladas } = elTablero(
      [
        tarea(1, "PARA_HACER", { area: "compras" }),
        tarea(2, "PARA_HACER", { area: "calidad" }),
        tarea(3, "CANCELADA", { area: "compras" }),
        tarea(4, "CANCELADA", { area: "calidad" }),
      ],
      HOY,
      { area: "calidad", verCanceladas: true }
    );
    expect(columnas.flatMap((c) => numeros(c.tareas))).toEqual([2]);
    expect(numeros(canceladas)).toEqual([4]);
  });
});

describe("las que dibuja una columna", () => {
  const muchas = (estado: Estado) =>
    Array.from({ length: TOPE_DE_HECHAS + 3 }, (_, i) => tarea(i + 1, estado));

  it("«Hecho» muestra sólo las primeras, que son las últimas cerradas", () => {
    const dibujadas = lasQueSeDibujan("HECHA", muchas("HECHA"), false);
    expect(dibujadas).toHaveLength(TOPE_DE_HECHAS);
    expect(dibujadas[0].numero).toBe(1);
  });

  it("y todas si se las pide", () => {
    expect(lasQueSeDibujan("HECHA", muchas("HECHA"), true)).toHaveLength(TOPE_DE_HECHAS + 3);
  });

  it("una columna abierta no se recorta nunca", () => {
    expect(lasQueSeDibujan("PARA_HACER", muchas("PARA_HACER"), false)).toHaveLength(
      TOPE_DE_HECHAS + 3
    );
  });
});

describe("los pasos de una tarjeta", () => {
  it("dice cuántos van hechos sobre el total", () => {
    expect(losPasos([{ hecho: true }, { hecho: false }, { hecho: true }])).toBe("2/3");
  });

  it("sin pasos no dice nada", () => {
    expect(losPasos([])).toBeNull();
  });
});
