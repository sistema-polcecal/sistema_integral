import { describe, expect, it } from "vitest";
import { serialDelDia } from "@/lib/core/fechaDeSheets";
import { TAMICES } from "../tamices";
import { losSeis, promedioPonderado, promedioSimple } from "../promedios";
import type { Ensayo, Molino } from "../tipos";
import type { BloqueLeido } from "./leer";
import { dibujarLaPlanilla, type Rectangulo } from "./dibujar";

/** Un ensayo de 200 g donde cada tamiz retiene los gramos que se digan (por omisión, 10). */
function ensayo(molino: Molino, fecha: string, gramos: (number | null)[] = TAMICES.map(() => 10)): Ensayo {
  return {
    id: `${molino}-${fecha}`,
    molino,
    fecha,
    muestra_inicial_g: 200,
    observaciones: null,
    retenidos: TAMICES.map((t, i) => ({ abertura_mm: t.abertura_mm, retenido_g: gramos[i] ?? null })),
  };
}

/** `n` ensayos de un molino, en días consecutivos de julio. */
function ensayos(molino: Molino, n: number): Ensayo[] {
  return Array.from({ length: n }, (_, i) => ensayo(molino, `2026-07-${String(8 + i).padStart(2, "0")}`));
}

/** Un bloque tal como lo leería `leerElLayout`: gramos en 1, 3, 5…; el resumen pegado a la última fecha. */
function bloque(molino: Molino, filaFecha: number, nFechas: number): BloqueLeido {
  return {
    molino,
    filaFecha,
    filaPrimerTamiz: filaFecha + 3,
    fechas: Array.from({ length: nFechas }, (_, i) => ({ iso: `2026-07-${String(8 + i).padStart(2, "0")}`, columna: 1 + 2 * i })),
    columnaResumen: 1 + 2 * nFechas,
  };
}

const BLOQUES_DE_HOY = [bloque("Filler 1", 4, 15), bloque("Filler 2", 22, 14)];

/** El cuerpo de un molino (fechas y gramos), que arranca en la columna 1 para no tocar los rótulos de la A. */
const cuerpoDe = (rs: Rectangulo[], filaFecha: number) =>
  rs.find((r) => r.filaInicial === filaFecha && r.columnaInicial === 1)!;

/** El resumen de un molino: el que está en esa fila y no es el cuerpo ni la tablita. */
const resumenDe = (rs: Rectangulo[], filaFecha: number, columna: number) =>
  rs.find((r) => r.filaInicial === filaFecha && r.columnaInicial === columna)!;

describe("dibujarLaPlanilla", () => {
  it("los dos resúmenes arrancan en la misma columna, 1 + 2 × 15 + 2", () => {
    const rs = dibujarLaPlanilla([...ensayos("Filler 1", 15), ...ensayos("Filler 2", 14)], BLOQUES_DE_HOY);
    const columna = 1 + 2 * 15 + 2;
    expect(resumenDe(rs, 4, columna)).toBeDefined();
    expect(resumenDe(rs, 22, columna)).toBeDefined();
    expect(resumenDe(rs, 4, columna).columnaInicial).toBe(resumenDe(rs, 22, columna).columnaInicial);
  });

  it("el molino más corto queda con un par de columnas en blanco antes del resumen", () => {
    const rs = dibujarLaPlanilla([...ensayos("Filler 1", 15), ...ensayos("Filler 2", 14)], BLOQUES_DE_HOY);
    const corto = cuerpoDe(rs, 22);
    // El cuerpo llega justo hasta la columna anterior al resumen.
    expect(corto.columnaInicial + corto.filas[0].length).toBe(1 + 2 * 15 + 2);
    for (const fila of corto.filas) {
      expect(fila.slice(-2)).toEqual(["", ""]);
    }
    // Y las catorce fechas son las únicas celdas con algo en el renglón de fechas.
    expect(corto.filas[0].filter((c) => c !== "")).toHaveLength(14);
  });

  it("las fechas van en orden y como serial, no como texto", () => {
    const desordenados = [ensayo("Filler 1", "2026-07-10"), ensayo("Filler 1", "2026-07-08"), ensayo("Filler 1", "2026-07-09")];
    const rs = dibujarLaPlanilla(desordenados, [bloque("Filler 1", 4, 3)]);
    const fechas = cuerpoDe(rs, 4).filas[0];
    expect(typeof fechas[0]).toBe("number");
    expect(fechas[0]).toBe(serialDelDia("2026-07-08"));
    expect(fechas[2]).toBe(serialDelDia("2026-07-09"));
    expect(fechas[4]).toBe(serialDelDia("2026-07-10"));
    // La celda del porcentaje de cada fecha queda sin nada.
    expect(fechas[1]).toBe("");
  });

  it("un tamiz sin pesar va vacío y un cero va cero", () => {
    const gramos: (number | null)[] = TAMICES.map(() => 10);
    gramos[1] = 0; // pesó cero
    gramos[2] = null; // nadie lo pesó
    const rs = dibujarLaPlanilla([ensayo("Filler 1", "2026-07-08", gramos)], [bloque("Filler 1", 4, 1)]);
    const filas = cuerpoDe(rs, 4).filas;
    const primerTamiz = 3; // fecha, muestra inicial, rótulos
    const gramosYPorcentaje = (i: number) => filas[primerTamiz + i].slice(0, 2);
    expect(gramosYPorcentaje(1)).toEqual([0, 0]);
    expect(gramosYPorcentaje(2)).toEqual(["", ""]);
    expect(gramosYPorcentaje(0)).toEqual([10, 10 / 200]);
  });

  it("el porcentaje se escribe calculado y como fracción, nunca una fórmula", () => {
    const rs = dibujarLaPlanilla([...ensayos("Filler 1", 2), ...ensayos("Filler 2", 2)], [bloque("Filler 1", 4, 2), bloque("Filler 2", 22, 2)]);
    const celdas = rs.flatMap((r) => r.filas.flat());
    expect(celdas.length).toBeGreaterThan(0);
    for (const c of celdas) {
      if (typeof c === "string") expect(c.startsWith("=")).toBe(false);
    }
    // Medido en la planilla real el 03/12/2026: sus celdas de porcentaje guardan
    // 0,4508 y muestran «45,08%». 10 g de una muestra de 200 son 5 %, o sea 0,05.
    const filas = cuerpoDe(rs, 4).filas;
    expect(filas[3][1]).toBe(0.05);
    // El mismo criterio en el resumen: el promedio simple de un 5 % constante.
    const resumen = resumenDe(rs, 4, 1 + 2 * 2 + 2);
    expect(resumen.filas[3][1]).toBeCloseTo(0.05, 12);
    expect(resumen.filas[3][2]).toBeCloseTo(0.05, 12);
  });

  it("rellena hasta el ancho anterior cuando el bloque se achica", () => {
    // Antes eran cuatro fechas y el resumen estaba en la columna 9 (hasta la 11).
    // Ahora son dos y el resumen cae en la 7: la 10 y la 11 serían un resto viejo.
    const rs = dibujarLaPlanilla(ensayos("Filler 1", 2), [bloque("Filler 1", 4, 4)]);
    const resumen = resumenDe(rs, 4, 1 + 2 * 2 + 2);
    const bordeViejo = 9 + 2; // última columna que tenía algo
    expect(resumen.columnaInicial + resumen.filas[0].length - 1).toBe(bordeViejo);
    for (const fila of resumen.filas) {
      expect(fila.slice(-2)).toEqual(["", ""]);
    }
    // Y la parte que sí es resumen sigue adelante: la columna de mallas lleva números.
    expect(resumen.filas[3][0]).toBe(TAMICES[0].abertura_mm);
  });

  it("todas las filas de un rectángulo tienen el mismo largo", () => {
    const rs = dibujarLaPlanilla(ensayos("Filler 1", 2), [bloque("Filler 1", 4, 4)]);
    for (const r of rs) {
      expect(new Set(r.filas.map((f) => f.length)).size).toBe(1);
    }
  });

  it("la tablita lleva los seis y los rótulos viejos de la planilla", () => {
    const f1 = ensayos("Filler 1", 3);
    const f2 = [ensayo("Filler 2", "2026-07-08", TAMICES.map((_, i) => (i < 4 ? 20 : 5)))];
    const rs = dibujarLaPlanilla([...f1, ...f2], [bloque("Filler 1", 4, 3), bloque("Filler 2", 22, 1)]);
    const tablita = rs.find((r) => r.filas.some((f) => f[0] === "Arena (0 a 6mm)"))!;
    expect(tablita).toBeDefined();
    expect(tablita.filaInicial).toBe(4);
    expect(tablita.filas.map((f) => f[0])).toEqual(["Tamaño aproximado", "Arena (0 a 6mm)", "Binder (6 a 10mm)", "Piedra (mayor a 12)"]);
    expect(tablita.filas[0]).toEqual(["Tamaño aproximado", "Filler 1", "Filler 2"]);

    const seisF1 = losSeis(f1);
    const seisF2 = losSeis(f2);
    // Fracciones, como las demás celdas de porcentaje.
    expect(tablita.filas[1][1]).toBeCloseTo(seisF1.arena / 100, 12);
    expect(tablita.filas[2][1]).toBeCloseTo(seisF1.binder / 100, 12);
    expect(tablita.filas[3][1]).toBeCloseTo(seisF1.piedra / 100, 12);
    expect(tablita.filas[1][2]).toBeCloseTo(seisF2.arena / 100, 12);
    expect(tablita.filas[2][2]).toBeCloseTo(seisF2.binder / 100, 12);
    expect(tablita.filas[3][2]).toBeCloseTo(seisF2.piedra / 100, 12);
  });

  it("el resumen lleva el promedio simple y el ponderado de cada tamiz", () => {
    const todos = [
      ensayo("Filler 1", "2026-07-08", TAMICES.map(() => 10)),
      { ...ensayo("Filler 1", "2026-07-09", TAMICES.map(() => 30)), muestra_inicial_g: 300 },
    ];
    const rs = dibujarLaPlanilla(todos, [bloque("Filler 1", 4, 2)]);
    const resumen = resumenDe(rs, 4, 1 + 2 * 2 + 2);
    const simple = promedioSimple(todos);
    const ponderado = promedioPonderado(todos);
    TAMICES.forEach((t, i) => {
      const fila = resumen.filas[3 + i];
      expect(fila[0]).toBe(t.abertura_mm);
      expect(fila[1]).toBeCloseTo(simple[i].porcentaje / 100, 12);
      expect(fila[2]).toBeCloseTo(ponderado[i].porcentaje / 100, 12);
    });
    // Que los dos no sean el mismo número es lo que hace que la prueba mida algo.
    expect(simple[0].porcentaje).not.toBeCloseTo(ponderado[0].porcentaje, 6);
  });

  it("sin ensayos de un molino no dibuja ese bloque", () => {
    const rs = dibujarLaPlanilla(ensayos("Filler 2", 3), BLOQUES_DE_HOY);
    expect(rs.some((r) => r.filaInicial === 4 && r.columnaInicial === 1)).toBe(false);
    expect(cuerpoDe(rs, 22)).toBeDefined();
    expect(resumenDe(rs, 22, 1 + 2 * 3 + 2)).toBeDefined();
    // La tablita sí sale, con la columna del molino ausente en blanco.
    const tablita = rs.find((r) => r.filas[0][0] === "Tamaño aproximado")!;
    expect(tablita.filas[1][1]).toBe("");
    expect(typeof tablita.filas[1][2]).toBe("number");
  });

  it("sin ensayos de ningún molino no dibuja nada", () => {
    expect(dibujarLaPlanilla([], BLOQUES_DE_HOY)).toEqual([]);
  });
});
