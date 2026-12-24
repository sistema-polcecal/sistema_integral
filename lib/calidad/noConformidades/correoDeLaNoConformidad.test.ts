import { describe, expect, it } from "vitest";
import type { NoConformidad } from "./types";
import { correoDeLaNoConformidad } from "./correoDeLaNoConformidad";

const base: NoConformidad = {
  id: "nc1",
  numero: 12,
  origen: "interna",
  muestra_id: "m1",
  producto_id: "p1",
  cliente: null,
  remito: null,
  fecha_carga: null,
  descripcion: "Acumulado #200: 38,2 (máx 37)",
  detectada_el: "2026-11-10",
  que_se_hizo: null,
  respondida_el: null,
  estado: "abierta",
  cerrada_el: null,
  cerrada_por: null,
  cargada_por: null,
  cargada_en: "2026-11-10T12:00:00Z",
  actualizada_por: null,
  actualizada_en: null,
};

describe("correoDeLaNoConformidad", () => {
  it("el asunto lleva el número y el producto", () => {
    expect(correoDeLaNoConformidad(base, "Filler 1").asunto).toBe(
      "No conformidad N° 12 — Filler 1"
    );
  });

  it("sin producto el asunto no deja un guion colgado", () => {
    expect(correoDeLaNoConformidad(base, null).asunto).toBe("No conformidad N° 12");
  });

  it("una interna nombra la muestra y qué se fue de límite", () => {
    const { cuerpo } = correoDeLaNoConformidad(base, "Filler 1");
    expect(cuerpo).toContain("Detectada en un ensayo de laboratorio");
    expect(cuerpo).toContain("Acumulado #200: 38,2 (máx 37)");
    expect(cuerpo).toContain("10/11/2026");
  });

  it("una externa nombra al cliente y el remito si lo hay", () => {
    const { cuerpo } = correoDeLaNoConformidad(
      { ...base, origen: "externa", muestra_id: null, cliente: "Techflex", remito: "0001-77045" },
      "Cal"
    );
    expect(cuerpo).toContain("Cliente: Techflex");
    expect(cuerpo).toContain("Remito: 0001-77045");
  });

  // Un renglón que dice "Remito: —" hace pensar que el dato se buscó y no
  // estaba; omitirlo dice lo mismo sin afirmarlo.
  it("sin remito no deja el renglón vacío: lo omite", () => {
    const { cuerpo } = correoDeLaNoConformidad(
      { ...base, origen: "externa", muestra_id: null, cliente: "Techflex" },
      "Cal"
    );
    expect(cuerpo).toContain("Cliente: Techflex");
    expect(cuerpo).not.toContain("Remito:");
  });

  it("dice si está abierta o cerrada, y con qué se hizo si lo tiene", () => {
    expect(correoDeLaNoConformidad(base, "Filler 1").cuerpo).toContain("Estado: abierta");

    const cerrada = correoDeLaNoConformidad(
      { ...base, estado: "cerrada", cerrada_el: "2026-11-12", que_se_hizo: "Se reprocesó el lote" },
      "Filler 1"
    );
    expect(cerrada.cuerpo).toContain("Estado: cerrada el 12/11/2026");
    expect(cerrada.cuerpo).toContain("Qué se hizo: Se reprocesó el lote");
  });

  it("abierta y sin intervención no inventa el renglón de qué se hizo", () => {
    expect(correoDeLaNoConformidad(base, "Filler 1").cuerpo).not.toContain("Qué se hizo:");
  });
});
