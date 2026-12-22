import { describe, expect, it } from "vitest";
import { hoyEnArgentina } from "../core/fechas";
import { CERRADAS, COLUMNAS, ESTADOS, elOrdenDeLaColumna, estaVencida, type Estado } from "./tarea";

const HOY = "2026-12-22";

function tarea(
  numero: number,
  vence: string | null,
  estado: Estado = "PARA_HACER",
  cerrada_el: string | null = null
) {
  return { numero, vence, estado, cerrada_el };
}

describe("los estados", () => {
  it("el tablero dibuja todos menos la cancelada", () => {
    expect(COLUMNAS).toEqual(ESTADOS.filter((e) => e !== "CANCELADA"));
  });
  it("cerradas son la hecha y la cancelada", () => {
    expect(CERRADAS).toEqual(["HECHA", "CANCELADA"]);
  });
});

describe("estaVencida", () => {
  it("una con vence anterior a hoy y abierta está vencida", () => {
    expect(estaVencida({ vence: "2026-12-21", estado: "EN_CURSO" }, HOY)).toBe(true);
  });
  it("una que vence hoy no está vencida", () => {
    expect(estaVencida({ vence: "2026-12-22", estado: "EN_CURSO" }, HOY)).toBe(false);
  });
  // Review Focus 1
  it("una sin fecha nunca está vencida", () => {
    expect(estaVencida({ vence: null, estado: "PARA_HACER" }, HOY)).toBe(false);
  });
  it("una cerrada no está vencida aunque la fecha haya pasado", () => {
    expect(estaVencida({ vence: "2026-01-01", estado: "HECHA" }, HOY)).toBe(false);
    expect(estaVencida({ vence: "2026-01-01", estado: "CANCELADA" }, HOY)).toBe(false);
  });
});

// Review Focus 2
describe("hoyEnArgentina decide el corte", () => {
  it("a las 23:00 UTC del 22 todavía es el 22 en Argentina", () => {
    expect(hoyEnArgentina(new Date("2026-12-22T23:00:00Z"))).toBe("2026-12-22");
    expect(
      estaVencida(
        { vence: "2026-12-22", estado: "EN_CURSO" },
        hoyEnArgentina(new Date("2026-12-22T23:00:00Z"))
      )
    ).toBe(false);
  });
  it("a la 01:00 UTC del 23 sigue siendo el 22 y la que vence ese día no se pone roja", () => {
    const hoy = hoyEnArgentina(new Date("2026-12-23T01:00:00Z"));
    expect(estaVencida({ vence: "2026-12-22", estado: "EN_CURSO" }, hoy)).toBe(false);
  });
});

describe("elOrdenDeLaColumna", () => {
  const numeros = (tareas: { numero: number }[]) => tareas.map((t) => t.numero);

  it("las vencidas arriba, después por fecha, y las sin fecha al fondo", () => {
    const desordenadas = [
      tarea(1, null),
      tarea(2, "2027-03-01"),
      tarea(3, "2026-12-01"),
      tarea(4, "2026-12-23"),
    ];
    expect(numeros(elOrdenDeLaColumna(desordenadas, HOY))).toEqual([3, 4, 2, 1]);
  });
  it("una vencida va arriba de una cerrada con fecha más vieja", () => {
    const mezcladas = [tarea(1, "2026-01-01", "HECHA"), tarea(2, "2026-12-21", "EN_CURSO")];
    expect(numeros(elOrdenDeLaColumna(mezcladas, HOY))).toEqual([2, 1]);
  });
  it("empata por número de tarea, para que dos personas vean lo mismo", () => {
    const empatadas = [
      tarea(9, null),
      tarea(7, "2026-12-30"),
      tarea(8, null),
      tarea(5, "2026-12-30"),
    ];
    expect(numeros(elOrdenDeLaColumna(empatadas, HOY))).toEqual([5, 7, 8, 9]);
  });
  it("en Hecho van las últimas cerradas arriba, sin mirar cuándo vencían", () => {
    const hechas = [
      tarea(1, "2026-01-01", "HECHA", "2026-12-01T12:00:00+00:00"),
      tarea(2, "2027-01-01", "HECHA", "2026-12-20T12:00:00+00:00"),
      tarea(3, null, "HECHA", "2026-12-10T12:00:00+00:00"),
    ];
    expect(numeros(elOrdenDeLaColumna(hechas, HOY))).toEqual([2, 3, 1]);
  });
  // La base omite la fracción cuando es cero, así que el texto no tiene largo fijo.
  it("compara el cierre como instante y no como texto", () => {
    const hechas = [
      tarea(1, null, "HECHA", "2026-12-20T12:00:00+00:00"),
      tarea(2, null, "HECHA", "2026-12-20T12:00:00.5+00:00"),
    ];
    expect(numeros(elOrdenDeLaColumna(hechas, HOY))).toEqual([2, 1]);
  });
  it("una hecha sin fecha de cierre va al fondo de Hecho", () => {
    const hechas = [
      tarea(1, "2026-01-01", "HECHA", null),
      tarea(2, null, "HECHA", "2026-12-01T12:00:00+00:00"),
    ];
    expect(numeros(elOrdenDeLaColumna(hechas, HOY))).toEqual([2, 1]);
  });
  it("dos hechas cerradas en el mismo instante, o ninguna con cierre, salen por número", () => {
    const cierre = "2026-12-01T12:00:00+00:00";
    const hechas = [
      tarea(9, null, "HECHA", null),
      tarea(7, "2026-01-01", "HECHA", cierre),
      tarea(8, "2026-01-01", "HECHA", null),
      tarea(5, "2027-01-01", "HECHA", cierre),
    ];
    expect(numeros(elOrdenDeLaColumna(hechas, HOY))).toEqual([5, 7, 8, 9]);
  });
  it("no toca la lista que recibe", () => {
    const original = [tarea(2, null), tarea(1, "2026-12-30")];
    elOrdenDeLaColumna(original, HOY);
    expect(numeros(original)).toEqual([2, 1]);
  });
});
