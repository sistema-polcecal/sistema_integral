import { describe, expect, it } from "vitest";
import type { Limite, Muestra, Retenido } from "@/lib/calidad/ensayos/types";
import { loQueHayQueRegistrar } from "./registrarElDesvio";

const PRODUCTO = "11111111-1111-4111-8111-111111111111";

const muestra = (parcial: Partial<Muestra> = {}): Muestra =>
  ({
    id: "m1",
    fecha: "2026-11-10",
    producto_id: PRODUCTO,
    observaciones: null,
    materia_prima: null,
    humedad_p_recipiente: null,
    humedad_p_inicial: null,
    humedad_p_final: null,
    peso_vol_gramos: null,
    peso_vol_volumen_cc: null,
    cal_util_ml_acido: null,
    cal_util_peso_muestra_g: null,
    granulometria_peso_muestra_g: null,
    cargado_por: null,
    cargado_en: "2026-11-10T12:00:00Z",
    actualizado_por: null,
    actualizado_en: null,
    ...parcial,
  }) as Muestra;

// Humedad = (inicial - final) / (inicial - recipiente) * 100.
// 100 → 98 sobre 100 - 50 = 4 %.
const humeda = muestra({
  humedad_p_recipiente: 50,
  humedad_p_inicial: 100,
  humedad_p_final: 98,
});

const limiteHumedad = (minimo: number | null, maximo: number | null): Limite => ({
  id: "l1",
  producto_id: PRODUCTO,
  determinacion: "humedad",
  malla: null,
  minimo,
  maximo,
});

const SIN_RETENIDOS: Retenido[] = [];

describe("loQueHayQueRegistrar", () => {
  it("devuelve null cuando la muestra está adentro de todo", () => {
    expect(loQueHayQueRegistrar(humeda, SIN_RETENIDOS, [limiteHumedad(null, 10)])).toBeNull();
  });

  // Hoy hay 9 límites cargados sobre 93 pares (producto, determinación): el
  // caso normal es que el producto no tenga ninguno.
  it("devuelve null cuando el producto no tiene ningún límite cargado", () => {
    expect(loQueHayQueRegistrar(humeda, SIN_RETENIDOS, [])).toBeNull();
  });

  it("arma la descripción con resumenDelDesvio", () => {
    const r = loQueHayQueRegistrar(humeda, SIN_RETENIDOS, [limiteHumedad(null, 2)]);
    expect(r?.descripcion).toBe("Humedad: 4 (máx 2)");
  });

  // El desvío pasó el día que se midió, no el día que alguien lo cargó: si
  // fuera hoy, una muestra vieja corregida contaría en el mes equivocado.
  it("detectada_el es la fecha de la muestra y no la de hoy", () => {
    const r = loQueHayQueRegistrar(humeda, SIN_RETENIDOS, [limiteHumedad(null, 2)]);
    expect(r?.detectada_el).toBe("2026-11-10");
  });

  // Review Focus 5: sin límite no hay fuera de límite, nunca. Un número
  // absurdo no es un desvío si nadie dijo contra qué.
  it("un valor altísimo sin límite cargado no registra nada", () => {
    const absurda = muestra({
      humedad_p_recipiente: 0,
      humedad_p_inicial: 100,
      humedad_p_final: 1,
    });
    expect(loQueHayQueRegistrar(absurda, SIN_RETENIDOS, [])).toBeNull();
  });

  // Los límites de OTRO producto no son los de éste.
  it("ignora los límites de otro producto", () => {
    const deOtro: Limite = { ...limiteHumedad(null, 2), producto_id: "otro" };
    expect(loQueHayQueRegistrar(humeda, SIN_RETENIDOS, [deOtro])).toBeNull();
  });

  it("una granulometría fuera de límite también registra", () => {
    const conGranulometria = muestra({ granulometria_peso_muestra_g: 100 });
    const retenidos: Retenido[] = [{ muestra_id: "m1", malla: 200, retenido_g: 40 }];
    const limite: Limite = {
      id: "l2",
      producto_id: PRODUCTO,
      determinacion: "acumulado",
      malla: 200,
      minimo: null,
      maximo: 37,
    };
    const r = loQueHayQueRegistrar(conGranulometria, retenidos, [limite]);
    expect(r?.descripcion).toBe("Acumulado #200: 40 (máx 37)");
  });
});
