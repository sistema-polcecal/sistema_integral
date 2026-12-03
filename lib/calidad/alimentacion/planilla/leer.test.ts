// lib/calidad/alimentacion/planilla/leer.test.ts
import { describe, expect, it } from "vitest";
import { leerElLayout, loQueLaPlanillaTieneDeMas } from "./leer";
import type { Ensayo } from "../tipos";

/** Una grilla mínima con los dos bloques y dos fechas en el primero. */
const grilla = (): unknown[][] => {
  const g: unknown[][] = Array.from({ length: 40 }, () => []);
  g[2] = ["Filler 1"];
  g[3] = ["Fecha:", "8/7/2026", "", "25/11/2026", "", "Promedio"];
  g[4] = ["Muestra inicial (g)", 200.41, "", 377.45];
  g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Malla (mm)"];
  g[20] = ["Filler 2"];
  g[21] = ["Fecha:", "8/7/2026", "", "Promedio"];
  g[22] = ["Muestra inicial (g)", 205.97];
  g[23] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Malla (mm)"];
  return g;
};

describe("leerElLayout", () => {
  it("encuentra los dos bloques por el nombre del molino en la columna A", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques.map((b) => b.molino)).toEqual(["Filler 1", "Filler 2"]);
    expect(r.bloques[0].filaFecha).toBe(4);
    expect(r.bloques[1].filaFecha).toBe(22);
  });

  it("deriva el ancho: cuenta fechas hasta la primera columna que no lo es", () => {
    // Es el defecto que este trabajo existe para matar: el 26/11/2026 el
    // medidor tenía el ancho escrito a mano y el 02/12 se salteó el ensayo
    // nuevo sin decir nada.
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas).toEqual([
      { iso: "2026-07-08", columna: 1 },
      { iso: "2026-11-25", columna: 3 },
    ]);
    expect(r.bloques[1].fechas).toHaveLength(1);
  });

  it("el resumen arranca en la primera columna que no es una fecha", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].columnaResumen).toBe(5);
  });

  it("lee las fechas en d/m y no en m/d", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas[0].iso).toBe("2026-07-08");
  });

  it("una celda del renglón de fechas que no es fecha corta el bloque, no lo adivina", () => {
    const g = grilla();
    g[3] = ["Fecha:", "8/7/2026", "", "basura", "", "25/11/2026"];
    const r = leerElLayout(g);
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas).toHaveLength(1);
  });

  it("una grilla sin ninguna fecha es un problema, no un bloque vacío", () => {
    // Es lo que devuelve una planilla que está recalculando.
    const g = grilla();
    g[3] = ["Fecha:"];
    g[21] = ["Fecha:"];
    expect(leerElLayout(g)).toMatchObject({
      problema: expect.stringMatching(/recalculando|sin fechas|no trajo/i),
    });
  });

  it("una grilla sin los dos molinos es un problema", () => {
    expect(leerElLayout([[]])).toMatchObject({
      problema: expect.stringMatching(/molino|bloque/i),
    });
  });
});

describe("loQueLaPlanillaTieneDeMas", () => {
  const unEnsayo = (molino: Ensayo["molino"], fecha: string) =>
    ({ id: "x", molino, fecha, muestra_inicial_g: 1, observaciones: null, retenidos: [] }) as Ensayo;

  it("nombra las fechas que están en la planilla y no en el sistema", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(loQueLaPlanillaTieneDeMas(r.bloques, [unEnsayo("Filler 1", "2026-07-08")])).toEqual([
      { molino: "Filler 1", fecha: "2026-11-25" },
      { molino: "Filler 2", fecha: "2026-07-08" },
    ]);
  });

  it("con el sistema al día no sobra nada", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(
      loQueLaPlanillaTieneDeMas(r.bloques, [
        unEnsayo("Filler 1", "2026-07-08"),
        unEnsayo("Filler 1", "2026-11-25"),
        unEnsayo("Filler 2", "2026-07-08"),
      ])
    ).toEqual([]);
  });

  it("que el sistema tenga una fecha de más no sobra: eso es un ensayo nuevo", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    const todos = [
      unEnsayo("Filler 1", "2026-07-08"),
      unEnsayo("Filler 1", "2026-11-25"),
      unEnsayo("Filler 2", "2026-07-08"),
      unEnsayo("Filler 2", "2026-12-01"),
    ];
    expect(loQueLaPlanillaTieneDeMas(r.bloques, todos)).toEqual([]);
  });
});
