// lib/calidad/alimentacion/promedios.test.ts
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ensayos-2026-12-03.json";
import { losSeis, promedioSimple, promedioPonderado } from "./promedios";
import { TAMICES } from "./tamices";
import type { Ensayo, Molino } from "./tipos";

const ensayos = fixture.ensayos as Ensayo[];
const de = (m: Molino) => ensayos.filter((e) => e.molino === m);

describe("los seis números, contra lo que la planilla mostraba", () => {
  // El esperado NO se calcula acá: viene de las celdas de la planilla, leídas
  // el mismo día que los gramos. Si saliera de nuestra cuenta, el test sería
  // circular. La tolerancia es 0,05 porque la planilla redondea a uno o dos
  // decimales según el molino.
  for (const molino of ["Filler 1", "Filler 2"] as Molino[]) {
    it(`reproduce los de ${molino}`, () => {
      const esperado = fixture.seisDeLaPlanilla[molino];
      const dio = losSeis(de(molino));
      expect(dio.piedra).toBeCloseTo(esperado.piedra, 1);
      expect(dio.binder).toBeCloseTo(esperado.binder, 1);
      expect(dio.arena).toBeCloseTo(esperado.arena, 1);
    });
  }

  it("dice sobre cuántos ensayos está hecho", () => {
    expect(losSeis(de("Filler 1")).cuantos).toBe(de("Filler 1").length);
  });

  it("sin ensayos no explota: devuelve ceros y cuantos en cero", () => {
    expect(losSeis([])).toEqual({ piedra: 0, binder: 0, arena: 0, cuantos: 0 });
  });
});

describe("los dos promedios", () => {
  /** Un ensayo a mano: sólo se nombran los tamices que importan; el resto queda en cero. */
  const ensayo = (inicial: number, gramos: Record<number, number | null>): Ensayo => ({
    id: `a-mano-${inicial}-${JSON.stringify(gramos)}`,
    molino: "Filler 1",
    fecha: "2026-01-01",
    muestra_inicial_g: inicial,
    observaciones: null,
    retenidos: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, retenido_g: t.abertura_mm in gramos ? gramos[t.abertura_mm] : 0,
    })),
  });
  const en = (p: { abertura_mm: number; porcentaje: number | null }[], mm: number) =>
    p.find((x) => x.abertura_mm === mm)!.porcentaje as number;

  it("el simple promedia el porcentaje de cada fecha, y un tamiz sin pesar no cuenta como cero", () => {
    // A: 100 g de muestra. B: 200 g, y no se pesó el 7/8".
    const a = ensayo(100, { 25.4: 10, 22.6: 20 });
    const b = ensayo(200, { 25.4: 30, 22.6: null });
    const r = promedioSimple([a, b]);
    expect(r).toHaveLength(12);
    // 1": 10 % y 15 % -> 12,5. Es promedio de porcentajes, no gramos sobre gramos (que daría 13,33).
    expect(en(r, 25.4)).toBeCloseTo(12.5, 9);
    // 7/8": sólo A lo pesó -> 20. Contar el vacío como cero daría 10.
    expect(en(r, 22.6)).toBeCloseTo(20, 9);
    // Un tamiz que ambos pesaron en cero sigue siendo cero.
    expect(en(r, 16)).toBe(0);
  });

  it("el ponderado es gramos sobre muestra de todas las fechas juntas", () => {
    // A: 10 g de 100 (10 %). B: 90 g de 300 (30 %). El simple da 20; el ponderado
    // 100 g sobre 400 g = 25, porque la fecha con más muestra pesa más.
    const a = ensayo(100, { 25.4: 10, 22.6: 20 });
    const b = ensayo(300, { 25.4: 90 });
    const r = promedioPonderado([a, b]);
    expect(en(r, 25.4)).toBeCloseTo(25, 9);
    expect(en(r, 22.6)).toBeCloseTo(5, 9); // 20 g sobre 400 g
    expect(en(promedioSimple([a, b]), 25.4)).toBeCloseTo(20, 9);
  });

  it("el ponderado incluye todas las fechas que se le pasan, que es lo que la planilla no hacía", () => {
    // A la fórmula de la planilla le falta una fecha en cada bloque porque las
    // enumera a mano. Sumar una tercera fecha tiene que mover el resultado.
    const a = ensayo(100, { 25.4: 10 });
    const b = ensayo(300, { 25.4: 90 });
    const c = ensayo(100, { 25.4: 50 });
    expect(en(promedioPonderado([a, b]), 25.4)).toBeCloseTo(25, 9); // 100/400
    expect(en(promedioPonderado([a, b, c]), 25.4)).toBeCloseTo(30, 9); // 150/500
  });

  it("un tamiz que ninguna fecha pesó da null en los dos promedios, y un cero pesado da cero", () => {
    // `0` afirmaría una medición que nadie hizo: es el mismo «no se pesó» contra
    // «pesó cero» del ensayo, un nivel más arriba.
    const a = ensayo(100, { 25.4: 10, 22.6: null, 16: 0 });
    const b = ensayo(200, { 25.4: 30, 22.6: null, 16: 0 });
    for (const r of [promedioSimple([a, b]), promedioPonderado([a, b])]) {
      expect(r.find((x) => x.abertura_mm === 22.6)!.porcentaje).toBeNull();
      expect(r.find((x) => x.abertura_mm === 16)!.porcentaje).toBe(0);
      expect(r.find((x) => x.abertura_mm === 25.4)!.porcentaje).not.toBeNull();
    }
    // Sin ensayos no se pesó nada en ningún tamiz.
    expect(promedioSimple([]).every((x) => x.porcentaje === null)).toBe(true);
    expect(promedioPonderado([]).every((x) => x.porcentaje === null)).toBe(true);
  });

  it("los dos promedios no son el mismo número", () => {
    expect(promedioSimple(de("Filler 1"))[0].porcentaje as number).not.toBeCloseTo(
      promedioPonderado(de("Filler 1"))[0].porcentaje as number,
      6
    );
  });
});
