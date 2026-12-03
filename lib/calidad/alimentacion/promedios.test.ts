// lib/calidad/alimentacion/promedios.test.ts
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ensayos-2026-12-03.json";
import { losSeis, promedioSimple, promedioPonderado } from "./promedios";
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
  it("el simple promedia los porcentajes de cada fecha", () => {
    expect(promedioSimple(de("Filler 1"))).toHaveLength(12);
  });

  it("el ponderado usa TODAS las fechas, que es lo que la planilla no hacía", () => {
    // A la fórmula de la planilla le falta una fecha en los dos bloques.
    // Acá el denominador es la suma de todas las muestras iniciales.
    const unos = promedioPonderado(de("Filler 2"));
    const total = de("Filler 2").reduce((a, e) => a + e.muestra_inicial_g, 0);
    const gramos = de("Filler 2").reduce(
      (a, e) => a + (e.retenidos.find((r) => r.abertura_mm === 25.4)?.retenido_g ?? 0),
      0
    );
    expect(unos.find((p) => p.abertura_mm === 25.4)!.porcentaje).toBeCloseTo((gramos / total) * 100, 6);
  });

  it("los dos promedios no son el mismo número", () => {
    expect(promedioSimple(de("Filler 1"))[0].porcentaje).not.toBeCloseTo(
      promedioPonderado(de("Filler 1"))[0].porcentaje,
      6
    );
  });
});
