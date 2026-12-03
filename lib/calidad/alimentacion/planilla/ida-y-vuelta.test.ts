/**
 * El lector y el dibujante son las dos mitades de un mismo contrato: lo que uno
 * escribe, el otro lo tiene que poder leer. Los tests de cada uno por separado
 * usan grillas armadas a mano que coinciden con lo que ese archivo supone, y por
 * eso no vieron que el lector medía el resumen pegado a la última fecha y el
 * dibujante lo deja dos columnas más allá: la primera redibujada hacía que la
 * planilla recién escrita no se pudiera leer.
 *
 * Acá no hay ninguna grilla a mano después de la semilla: se dibuja, se aplica
 * sobre una grilla, se lee esa grilla y se compara.
 */
import { describe, expect, it } from "vitest";
import { TAMICES } from "../tamices";
import { losSeis } from "../promedios";
import type { Ensayo, Molino } from "../tipos";
import { dibujarLaPlanilla, type Rectangulo } from "./dibujar";
import { ensayosDeLaGrilla, leerElLayout, leerLosSeisDeLaPlanilla } from "./leer";

/** La planilla de antes de la primera redibujada: dos fechas en Filler 1, una en Filler 2, el resumen pegado. */
function semilla(): unknown[][] {
  const g: unknown[][] = Array.from({ length: 40 }, () => []);
  g[2] = ["Filler 1"];
  g[3] = ["Fecha:", "8/7/2026", "", "25/11/2026", "", "Promedio"];
  g[4] = ["Muestra inicial (g)", 200.41, "", 377.45];
  g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Malla (mm)", "Retenido (%)", "Retenido (%)"];
  g[20] = ["Filler 2"];
  g[21] = ["Fecha:", "8/7/2026", "", "Promedio"];
  g[22] = ["Muestra inicial (g)", 205.97];
  g[23] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Malla (mm)", "Retenido (%)", "Retenido (%)"];
  return g;
}

/** Lo que haría el escritor: pisar cada celda del rectángulo, en la fila y columna que dice. */
function aplicar(grilla: unknown[][], rectangulos: Rectangulo[]): void {
  for (const r of rectangulos) {
    r.filas.forEach((fila, i) => {
      const destino = (grilla[r.filaInicial - 1 + i] ??= []);
      fila.forEach((valor, j) => {
        destino[r.columnaInicial + j] = valor;
      });
    });
  }
}

function ensayo(molino: Molino, fecha: string, inicial: number, base: number, sinPesar: number[] = []): Ensayo {
  return {
    id: `${molino}-${fecha}`,
    molino,
    fecha,
    muestra_inicial_g: inicial,
    observaciones: null,
    retenidos: TAMICES.map((t, i) => ({
      abertura_mm: t.abertura_mm,
      // Un cero de verdad en el tamiz 1, y tamices que nadie pesó donde se pida.
      retenido_g: sinPesar.includes(i) ? null : i === 1 ? 0 : base + i,
    })),
  };
}

const ENSAYOS: Ensayo[] = [
  ensayo("Filler 1", "2026-07-08", 200, 10),
  ensayo("Filler 1", "2026-09-02", 250, 12, [11]),
  ensayo("Filler 1", "2026-11-25", 300, 9),
  ensayo("Filler 2", "2026-07-08", 210, 11),
  ensayo("Filler 2", "2026-10-14", 220, 8, [10, 11]),
];

function leer(grilla: unknown[][]) {
  const r = leerElLayout(grilla);
  if ("problema" in r) throw new Error(`El lector no pudo con lo que el dibujante escribió: ${r.problema}`);
  return r;
}

function redibujar(grilla: unknown[][], ensayos: Ensayo[]) {
  const antes = leer(grilla);
  aplicar(grilla, dibujarLaPlanilla(ensayos, antes.bloques, antes.tablita));
  return leer(grilla);
}

/** Cuántas celdas dicen `Tamaño aproximado`: si hay más de una, el lector no sabe cuál es la viva. */
const cuantasTablitas = (grilla: unknown[][]) =>
  grilla.flat().filter((v) => String(v ?? "").trim().toLowerCase() === "tamaño aproximado").length;

describe("lo que dibujar escribe, leer lo entiende", () => {
  it("el layout que sale de leer lo escrito es el que dibujar suponía", () => {
    const grilla = semilla();
    const layout = redibujar(grilla, ENSAYOS);

    const [f1, f2] = layout.bloques;
    // Los dos resúmenes en la misma columna: 1 + 2 × 3 + 2.
    expect(f1.columnaResumen).toBe(9);
    expect(f2.columnaResumen).toBe(9);
    expect(f1.anchoResumen).toBe(3);
    expect(f2.anchoResumen).toBe(3);
    expect(f1.fechas.map((f) => f.columna)).toEqual([1, 3, 5]);
    expect(f2.fechas.map((f) => f.columna)).toEqual([1, 3]);
    expect(f1.fechas.map((f) => f.iso)).toEqual(["2026-07-08", "2026-09-02", "2026-11-25"]);
    // La tablita, a la altura del primer bloque y seis columnas después del resumen.
    expect(layout.tablita).toEqual({ fila: 4, columna: 15, ancho: 3, alto: 4 });
  });

  it("los ensayos que se leen son los que se dibujaron, con el vacío y el cero donde estaban", () => {
    const grilla = semilla();
    const layout = redibujar(grilla, ENSAYOS);
    const leidos = ensayosDeLaGrilla(grilla, layout.bloques);

    const sinId = (e: Ensayo) => ({ ...e, id: "" });
    expect(leidos.map(sinId)).toEqual(ENSAYOS.map(sinId));
    // Los dos casos que no se pueden confundir, mirados a propósito.
    const segundo = leidos.find((e) => e.fecha === "2026-09-02")!;
    expect(segundo.retenidos[1].retenido_g).toBe(0);
    expect(segundo.retenidos[11].retenido_g).toBeNull();
  });

  it("los seis de la tablita se leen como los que calcula el sistema, en fracción", () => {
    const grilla = semilla();
    redibujar(grilla, ENSAYOS);
    const seis = leerLosSeisDeLaPlanilla(grilla);
    if ("problema" in seis) throw new Error(seis.problema);
    for (const molino of ["Filler 1", "Filler 2"] as Molino[]) {
      const esperado = losSeis(ENSAYOS.filter((e) => e.molino === molino));
      expect(seis[molino].piedra).toBeCloseTo(esperado.piedra / 100, 12);
      expect(seis[molino].binder).toBeCloseTo(esperado.binder / 100, 12);
      expect(seis[molino].arena).toBeCloseTo(esperado.arena / 100, 12);
    }
  });

  it("redibujar lo ya redibujado no cambia nada", () => {
    const grilla = semilla();
    const primero = redibujar(grilla, ENSAYOS);
    const foto = JSON.stringify(grilla);
    const segundo = redibujar(grilla, ENSAYOS);
    expect(segundo).toEqual(primero);
    expect(JSON.stringify(grilla)).toBe(foto);
  });

  it("al entrar un ensayo la tablita se corre, la copia vieja desaparece y se leen los seis nuevos", () => {
    const grilla = semilla();
    redibujar(grilla, ENSAYOS);
    expect(cuantasTablitas(grilla)).toBe(1);

    const nuevos = [...ENSAYOS, ensayo("Filler 1", "2026-12-02", 280, 30)];
    const layout = redibujar(grilla, nuevos);

    expect(layout.bloques[0].columnaResumen).toBe(11);
    expect(layout.tablita!.columna).toBe(17);
    // Dos tablitas, una con los seis de antes, es lo que no puede pasar.
    expect(cuantasTablitas(grilla)).toBe(1);
    const seis = leerLosSeisDeLaPlanilla(grilla);
    if ("problema" in seis) throw new Error(seis.problema);
    expect(seis["Filler 1"].piedra).toBeCloseTo(losSeis(nuevos.filter((e) => e.molino === "Filler 1")).piedra / 100, 12);
    expect(seis["Filler 1"].piedra).not.toBeCloseTo(losSeis(ENSAYOS.filter((e) => e.molino === "Filler 1")).piedra / 100, 6);
  });

  it("cuando un bloque se achica, lo que se lee es lo nuevo y no quedan restos del resumen viejo", () => {
    const grilla = semilla();
    redibujar(grilla, ENSAYOS);
    const menos = ENSAYOS.filter((e) => e.fecha !== "2026-11-25");
    const layout = redibujar(grilla, menos);
    expect(layout.bloques[0].fechas).toHaveLength(2);
    expect(layout.bloques[0].columnaResumen).toBe(7);
    expect(cuantasTablitas(grilla)).toBe(1);
    expect(ensayosDeLaGrilla(grilla, layout.bloques).map((e) => `${e.molino}|${e.fecha}`)).toEqual(
      menos.map((e) => `${e.molino}|${e.fecha}`)
    );
  });
});
