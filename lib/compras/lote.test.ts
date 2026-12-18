import { describe, expect, it } from "vitest";
import { entraAlLote, repartirLote, MAXIMO_POR_TANDA, type FilaDeLote } from "./lote";

describe("entraAlLote", () => {
  it("avanzar a EN_COMPARATIVA no pide datos: entra", () => {
    expect(entraAlLote("SIN_INICIAR")).toBe(true);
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
    const muchas = Array.from({ length: MAXIMO_POR_TANDA + 3 }, (_, i) =>
      ({ id: String(i), nro_ri: i, estado_compra: "SIN_INICIAR", estado_aprobacion: "APROBADA",
         etapa_previa: null, compra_asignada_a: null }));
    const { entran, afuera } = repartirLote("avanzar", muchas);
    expect(entran).toHaveLength(MAXIMO_POR_TANDA);
    expect(afuera).toHaveLength(3);
    expect(afuera[0].motivo).toMatch(/tope/);
  });

  const fila = (o: Partial<FilaDeLote>): FilaDeLote => ({
    id: "x", nro_ri: 1, estado_compra: "SIN_INICIAR", estado_aprobacion: "APROBADA",
    etapa_previa: null, compra_asignada_a: null, ...o,
  });

  it("avanzar deja afuera una compra para comprar aunque esté asignada: aprobar es de a uno", () => {
    const { entran, afuera } = repartirLote("avanzar", [
      fila({ id: "a", estado_compra: "PARA_COMPRAR", compra_asignada_a: "yo" }),
    ]);
    expect(entran).toEqual([]);
    expect(afuera.map((f) => f.id)).toEqual(["a"]);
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
