import { describe, expect, it } from "vitest";
import {
  ACCIONES_DE_LOTE, entraAlLote, repartirLote, MAXIMO_POR_TANDA, type FilaDeLote,
} from "./lote";

describe("ACCIONES_DE_LOTE", () => {
  it("el lote frena y destraba, y no avanza de etapa", () => {
    // Avanzar salió del lote: el único paso que `entraAlLote` deja pasar es
    // SIN_INICIAR → EN_COMPARATIVA, y ése lo hace «Pasar a comparativa», que
    // es la ruta con la cadencia medida para Google. Un segundo camino a la
    // planilla sin esa cadencia era riesgo nuevo.
    expect(ACCIONES_DE_LOTE).toEqual(["a_espera", "sacar_de_espera"]);
    expect(ACCIONES_DE_LOTE).not.toContain("avanzar");
  });
});

describe("entraAlLote", () => {
  // Esta función ya no la llama ninguna acción de lote y se queda igual: dice
  // qué paso **podría** moverse de a muchos el día que haya uno. Hoy sobrevive
  // uno solo, y es justamente el que el lote no ofrece.
  it("pasar a comparativa no pide datos: sería el único que entraría", () => {
    expect(entraAlLote("SIN_INICIAR")).toBe(true);
    const todos = ["SIN_INICIAR", "EN_COMPARATIVA", "PARA_COMPRAR", "APROBADO", "PEDIDO", "RECIBIDO"];
    expect(todos.filter((e) => entraAlLote(e))).toEqual(["SIN_INICIAR"]);
  });
  it("APROBADO pasa a PEDIDO, que pide proveedor y costos: no entra", () => {
    expect(entraAlLote("APROBADO")).toBe(false);
  });
  it("aprobar la compra (PARA_COMPRAR) no entra: es irreversible y se audita", () => {
    expect(entraAlLote("PARA_COMPRAR")).toBe(false);
  });
  it("un estado sin paso siguiente no entra", () => {
    expect(entraAlLote("RECIBIDO")).toBe(false);
    expect(entraAlLote("DENEGADO")).toBe(false);
  });
});

describe("repartirLote", () => {
  it("lo que pasa del tope de la tanda queda afuera con su motivo", () => {
    // Con «avanzar» afuera el tope sigue siendo alcanzable: la página muestra
    // 50 y el tope son 25, así que una página llena de aprobados lo toca.
    const muchas = Array.from({ length: MAXIMO_POR_TANDA + 3 }, (_, i) =>
      ({ id: String(i), nro_ri: i, estado_compra: "SIN_INICIAR", estado_aprobacion: "APROBADA",
         etapa_previa: null, compra_asignada_a: null }));
    const { entran, afuera } = repartirLote("a_espera", muchas);
    expect(entran).toHaveLength(MAXIMO_POR_TANDA);
    expect(afuera).toHaveLength(3);
    expect(afuera[0].motivo).toMatch(/tope/);
  });

  const fila = (o: Partial<FilaDeLote>): FilaDeLote => ({
    id: "x", nro_ri: 1, estado_compra: "SIN_INICIAR", estado_aprobacion: "APROBADA",
    etapa_previa: null, compra_asignada_a: null, ...o,
  });

  it("poner en espera toma una compra para comprar: frenarla no la aprueba", () => {
    const { entran } = repartirLote("a_espera", [
      fila({ id: "a", estado_compra: "PARA_COMPRAR", compra_asignada_a: "yo" }),
    ]);
    expect(entran.map((f) => f.id)).toEqual(["a"]);
  });

  it("un pedido sin etapa abierta no se puede frenar", () => {
    const { entran, afuera } = repartirLote("a_espera", [fila({ id: "a", estado_compra: "RECIBIDO" })]);
    expect(entran).toEqual([]);
    expect(afuera[0].motivo).toMatch(/etapa abierta/);
  });

  it("un pedido sin aprobar no entra a ninguna acción", () => {
    for (const accion of ACCIONES_DE_LOTE) {
      const { entran } = repartirLote(accion, [fila({ estado_aprobacion: "PENDIENTE" })]);
      expect(entran).toEqual([]);
    }
  });

  it("sacar de la espera un pedido que venía de APROBADO no lo aprueba de nuevo", () => {
    const { entran } = repartirLote("sacar_de_espera", [
      fila({ id: "a", estado_compra: "EN_ESPERA", etapa_previa: "APROBADO" }),
    ]);
    expect(entran).toEqual([]);
  });

  it("sacar de la espera sólo toma los que están en espera", () => {
    const { entran } = repartirLote("sacar_de_espera", [
      fila({ id: "a", estado_compra: "EN_ESPERA" }),
      fila({ id: "b" }),
    ]);
    expect(entran.map((f) => f.id)).toEqual(["a"]);
  });
});
