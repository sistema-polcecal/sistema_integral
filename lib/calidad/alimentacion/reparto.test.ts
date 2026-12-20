// lib/calidad/alimentacion/reparto.test.ts
import { describe, expect, it } from "vitest";
import { TAMICES } from "./tamices";
import { repartoDe } from "./reparto";

describe("TAMICES", () => {
  it("son doce, de mayor a menor abertura", () => {
    expect(TAMICES).toHaveLength(12);
    const aberturas = TAMICES.map((t) => t.abertura_mm);
    expect(aberturas).toEqual([...aberturas].sort((a, b) => b - a));
  });

  it("los cinco gruesos son pulgadas y son piedra salvo el 3/8\", que es binder", () => {
    expect(TAMICES.slice(0, 4).map((t) => t.balde)).toEqual(["piedra", "piedra", "piedra", "piedra"]);
    expect(TAMICES[4]).toMatchObject({ rotulo: '3/8"', abertura_mm: 9.51, balde: "binder" });
    expect(TAMICES.slice(5).every((t) => t.balde === "arena")).toBe(true);
  });

  it("el rótulo de los finos lleva almohadilla y el de los gruesos comillas", () => {
    expect(TAMICES[0]).toMatchObject({ rotulo: '1"', abertura_mm: 25.4 });
    expect(TAMICES[5]).toMatchObject({ rotulo: "#4", abertura_mm: 4.76 });
    expect(TAMICES[11]).toMatchObject({ rotulo: "#325", abertura_mm: 0.044 });
  });
});

/** Un ensayo con los gramos que se le pasen, en el orden de TAMICES. */
const ensayoCon = (inicial: number, gramos: (number | null)[]) => ({
  id: "x",
  molino: "Filler 1" as const,
  fecha: "2026-11-25",
  muestra_inicial_g: inicial,
  observaciones: null,
  retenidos: TAMICES.map((t, i) => ({ abertura_mm: t.abertura_mm, retenido_g: gramos[i] ?? null })),
});

describe("repartoDe", () => {
  it("el porcentaje de un tamiz es sus gramos sobre la muestra inicial", () => {
    const r = repartoDe(ensayoCon(200, [50, ...Array(11).fill(0)]));
    expect(r.porTamiz[0].porcentaje).toBeCloseTo(25, 6);
  });

  it("los tres baldes y el pasante suman cien", () => {
    const r = repartoDe(ensayoCon(100, [10, 10, 10, 10, 20, 10, 5, 0, 0, 0, 0, 0]));
    expect(r.piedra + r.binder + r.arena).toBeCloseTo(100, 6);
  });

  it("el pasante es lo que falta para cien y va dentro de la arena", () => {
    // 40 de piedra, 20 de binder, 15 de arena pesada ⇒ 25 de pasante.
    const r = repartoDe(ensayoCon(100, [10, 10, 10, 10, 20, 15, 0, 0, 0, 0, 0, 0]));
    expect(r.pasante).toBeCloseTo(25, 6);
    expect(r.arena).toBeCloseTo(40, 6);
  });

  it("un pasante negativo se devuelve negativo y se señala", () => {
    // Medido en producción: 2 de 29 ensayos pesan más retenido que la muestra.
    // Recortarlo a cero escondería justo lo que hay que corregir.
    const r = repartoDe(ensayoCon(100, [60, 30, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(r.pasante).toBeCloseTo(-10, 6);
    expect(r.problema).toMatch(/pesa más|más que la muestra/i);
  });

  it("un tamiz sin pesar no es un cero: su porcentaje es null y la suma lo trata como cero", () => {
    // Las diez celdas vacías de la planilla caen en mallas de Arena, igual que
    // el pasante que las absorbe, así que el balde no se mueve.
    const r = repartoDe(ensayoCon(100, [10, 10, 10, 10, 20, 15, null, null, null, null, null, null]));
    expect(r.porTamiz[6].porcentaje).toBeNull();
    expect(r.arena).toBeCloseTo(40, 6);
  });

  it("una muestra inicial en cero no da infinito: da null y lo dice", () => {
    const r = repartoDe(ensayoCon(0, [10, ...Array(11).fill(0)]));
    expect(r.porTamiz.every((p) => p.porcentaje === null)).toBe(true);
    expect(r.piedra).toBe(0);
    expect(r.problema).toMatch(/muestra inicial/i);
  });

  it("un ensayo sin ningún retenido no dice «todo arena»: lo señala", () => {
    const r = repartoDe(ensayoCon(300, Array(12).fill(null)));
    expect(r.problema).toMatch(/no se pesó|ningún tamiz/i);
  });
});
