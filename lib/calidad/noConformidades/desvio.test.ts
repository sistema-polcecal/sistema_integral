import { describe, expect, it } from "vitest";
import type { Limite, ValorEvaluado } from "@/lib/calidad/ensayos/types";
import type { MuestraEvaluada } from "@/lib/calidad/ensayos/limites";
import { determinacionesFuera, resumenDelDesvio } from "./desvio";

const limite = (
  determinacion: Limite["determinacion"],
  malla: number | null,
  minimo: number | null,
  maximo: number | null
): Limite => ({ id: `${determinacion}-${malla}`, producto_id: "p", determinacion, malla, minimo, maximo });

const valor = (v: number | null, fuera?: ValorEvaluado["fuera"]): ValorEvaluado =>
  fuera ? { valor: v, fuera } : { valor: v };

const evaluada = (parcial: Partial<MuestraEvaluada>): MuestraEvaluada => ({
  humedad: valor(null),
  pesoVolumetrico: valor(null),
  calUtilVial: valor(null),
  granulometria: { filas: [] },
  hayFueraDeLimite: false,
  ...parcial,
});

describe("determinacionesFuera", () => {
  it("junta humedad, peso volumétrico y cal útil cuando se fueron", () => {
    const fuera = determinacionesFuera(
      evaluada({
        humedad: valor(2.5, "alto"),
        pesoVolumetrico: valor(500, "bajo"),
        calUtilVial: valor(40, "bajo"),
      }),
      [
        limite("humedad", null, null, 2),
        limite("peso_volumetrico", null, 600, null),
        limite("cal_util_vial", null, 55, null),
      ]
    );
    expect(fuera.map((f) => f.etiqueta)).toEqual([
      "Humedad",
      "Peso volumétrico",
      "Cal útil vial",
    ]);
  });

  it("recorre las dos columnas de cada malla, retenido y acumulado", () => {
    const fuera = determinacionesFuera(
      evaluada({
        granulometria: {
          filas: [
            { malla: 50, retenido: valor(5, "alto"), acumulado: valor(5) },
            { malla: 200, retenido: valor(20), acumulado: valor(38.2, "alto") },
          ],
        },
      }),
      [limite("retenido", 50, null, 3), limite("acumulado", 200, null, 37)]
    );
    expect(fuera.map((f) => f.etiqueta)).toEqual(["Retenido #50", "Acumulado #200"]);
  });

  it("nombra la malla en la etiqueta: 'Acumulado #200'", () => {
    const fuera = determinacionesFuera(
      evaluada({
        granulometria: { filas: [{ malla: 200, retenido: valor(20), acumulado: valor(38.2, "alto") }] },
      }),
      [limite("acumulado", 200, null, 37)]
    );
    expect(fuera[0]).toEqual({
      etiqueta: "Acumulado #200",
      valor: 38.2,
      limite: "máx 37",
      lado: "alto",
    });
  });

  it("dice el límite del lado que se violó: máximo alto, mínimo bajo", () => {
    const conLosDos = [limite("humedad", null, 0.5, 2)];
    expect(determinacionesFuera(evaluada({ humedad: valor(2.5, "alto") }), conLosDos)[0].limite).toBe(
      "máx 2"
    );
    expect(determinacionesFuera(evaluada({ humedad: valor(0.1, "bajo") }), conLosDos)[0].limite).toBe(
      "mín 0,5"
    );
  });

  // Un null no es un desvío, es un dato que falta: lo fija `fueraDeLimite` y
  // esto no lo puede deshacer.
  it("una determinación sin valor no entra", () => {
    const fuera = determinacionesFuera(
      evaluada({ humedad: { valor: null, fuera: "alto" } }),
      [limite("humedad", null, null, 2)]
    );
    expect(fuera).toEqual([]);
  });

  it("una muestra adentro de todo devuelve lista vacía", () => {
    const fuera = determinacionesFuera(
      evaluada({
        humedad: valor(1.2),
        granulometria: { filas: [{ malla: 200, retenido: valor(20), acumulado: valor(30) }] },
      }),
      [limite("humedad", null, null, 2), limite("acumulado", 200, null, 37)]
    );
    expect(fuera).toEqual([]);
  });

  // Sin límite cargado no hay fuera de límite: el `fuera` no puede existir sin
  // su `Limite`, pero si llegara, no se inventa el texto del límite.
  it("un valor marcado fuera cuyo límite ya no está no rompe", () => {
    const fuera = determinacionesFuera(evaluada({ humedad: valor(2.5, "alto") }), []);
    expect(fuera).toEqual([]);
  });
});

describe("resumenDelDesvio", () => {
  it("con una sola dice la determinación, el valor y el límite", () => {
    expect(
      resumenDelDesvio([
        { etiqueta: "Acumulado #200", valor: 38.2, limite: "máx 37", lado: "alto" },
      ])
    ).toBe("Acumulado #200: 38,2 (máx 37)");
  });

  // Una muestra es UNA no conformidad aunque se vayan tres tamices.
  it("con varias las lista separadas por ' · ' en una sola línea", () => {
    expect(
      resumenDelDesvio([
        { etiqueta: "Retenido #50", valor: 5, limite: "máx 3", lado: "alto" },
        { etiqueta: "Acumulado #200", valor: 38.2, limite: "máx 37", lado: "alto" },
        { etiqueta: "Humedad", valor: 0.1, limite: "mín 0,5", lado: "bajo" },
      ])
    ).toBe(
      "Retenido #50: 5 (máx 3) · Acumulado #200: 38,2 (máx 37) · Humedad: 0,1 (mín 0,5)"
    );
  });

  it("sin ninguna devuelve cadena vacía", () => {
    expect(resumenDelDesvio([])).toBe("");
  });
});
