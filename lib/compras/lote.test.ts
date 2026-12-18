import { describe, expect, it } from "vitest";
import { entraAlLote, repartirLote, type FilaDeLote } from "./lote";

describe("entraAlLote", () => {
  it("avanzar a EN_COMPARATIVA no pide datos: entra", () => {
    expect(entraAlLote("SIN_INICIAR")).toBe(true);
  });
  it("APROBADO pasa a PEDIDO, que pide proveedor y costos: no entra", () => {
    expect(entraAlLote("APROBADO")).toBe(false);
  });
  it("un estado sin paso siguiente no entra", () => {
    expect(entraAlLote("RECIBIDO")).toBe(false);
    expect(entraAlLote("DENEGADO")).toBe(false);
  });
});

describe("repartirLote", () => {
  const fila = (o: Partial<FilaDeLote>): FilaDeLote => ({
    id: "x", nro_ri: 1, estado_compra: "SIN_INICIAR", estado_aprobacion: "APROBADA",
    etapa_previa: null, compra_asignada_a: null, ...o,
  });

  it("en PARA_COMPRAR sólo entra lo que tiene asignado quien mira", () => {
    const { entran, afuera } = repartirLote("avanzar", [
      fila({ id: "a", estado_compra: "PARA_COMPRAR", compra_asignada_a: "yo" }),
      fila({ id: "b", estado_compra: "PARA_COMPRAR", compra_asignada_a: "otro" }),
    ], "yo");
    expect(entran.map((f) => f.id)).toEqual(["a"]);
    expect(afuera.map((f) => f.id)).toEqual(["b"]);
  });

  it("sacar de la espera sólo toma los que están en espera", () => {
    const { entran } = repartirLote("sacar_de_espera", [
      fila({ id: "a", estado_compra: "EN_ESPERA" }),
      fila({ id: "b" }),
    ], "yo");
    expect(entran.map((f) => f.id)).toEqual(["a"]);
  });
});
