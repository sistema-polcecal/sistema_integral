import { describe, it, expect } from "vitest";
import {
  analisisPorArea,
  desgloseDeEstados,
  ROTULOS_DE_ESTADO,
  UMBRAL_DE_ANALISIS,
} from "./analisisPorArea";
import type { RiParaInforme } from "./informeMensual";
import type { EstadoCompra } from "@/lib/compras/types";

let n = 0;
const ri = (p: Partial<RiParaInforme> = {}): RiParaInforme => ({
  nro_ri: ++n,
  fecha: "2026-11-10",
  estado_compra: "PEDIDO",
  estado_aprobacion: "APROBADA",
  costo_iva: 1000,
  costo_envio: 0,
  area: "Mantenimiento",
  ubicacion: "Taller de mantenimiento",
  empresa: "POLCECAL",
  paga_ambas: false,
  proveedor: "ACME",
  ...p,
});

/**
 * El desglose es la frase que el informe a mano escribe a mano:
 * «63 RI gestionados (39 pedidos + 1 aprobados + 2 en proceso + 21 para
 * comprar + 0 a definir + 0 stand by)».
 */
describe("el desglose de estados", () => {
  it("usa los seis rotulos del informe a mano, en ese orden", () => {
    expect(ROTULOS_DE_ESTADO.map((r) => r.rotulo)).toEqual([
      "pedidos",
      "aprobados",
      "en proceso",
      "para comprar",
      "a definir",
      "stand by",
    ]);
  });

  /**
   * Lo que de verdad protege este archivo. La frase del informe a mano es una
   * suma escrita al lado de su total, así que si los rótulos no cubren todos
   * los estados la resta queda a la vista de cualquiera que sume: «63 RI
   * gestionados (…)» con paréntesis que dan 61.
   */
  it("los seis rotulos suman siempre el total de gestionados", () => {
    const ris = [
      ri({ estado_compra: "PEDIDO" }),
      ri({ estado_compra: "RECIBIDO" }),
      ri({ estado_compra: "APROBADO" }),
      ri({ estado_compra: "EN_COMPARATIVA" }),
      ri({ estado_compra: "PARA_COMPRAR" }),
      ri({ estado_compra: "SIN_INICIAR" }),
      ri({ estado_compra: "EN_ESPERA" }),
      ri({ estado_compra: "DENEGADO" }),
    ];
    const d = desgloseDeEstados(ris);
    // Siete gestionados: el denegado no cuenta, como en `resumenDelMes`.
    expect(d.reduce((s, x) => s + x.cantidad, 0)).toBe(7);
  });

  /**
   * RECIBIDO va con «pedidos» y no afuera: un recibido es un pedido que además
   * llegó. En noviembre de 2026 no hubo ninguno, que es por qué el informe a
   * mano pudo escribir seis rótulos y cerrar igual — pero el mes que haya uno,
   * dejarlo afuera rompe la suma de arriba sin que nada avise.
   */
  it("un recibido cuenta como pedido", () => {
    const d = desgloseDeEstados([ri({ estado_compra: "RECIBIDO" })]);
    expect(d.find((x) => x.rotulo === "pedidos")?.cantidad).toBe(1);
  });

  it("un denegado no entra en ningun rotulo", () => {
    const d = desgloseDeEstados([ri({ estado_compra: "DENEGADO" })]);
    expect(d.reduce((s, x) => s + x.cantidad, 0)).toBe(0);
  });

  it("los seis rotulos cubren los siete estados que no son DENEGADO", () => {
    const cubiertos = ROTULOS_DE_ESTADO.flatMap((r) => r.estados);
    const todos: EstadoCompra[] = [
      "SIN_INICIAR", "EN_COMPARATIVA", "PARA_COMPRAR", "APROBADO",
      "PEDIDO", "RECIBIDO", "EN_ESPERA",
    ];
    for (const e of todos) expect(cubiertos).toContain(e);
    expect(cubiertos).not.toContain("DENEGADO");
    // Y ninguno en dos rótulos a la vez, que contaría doble.
    expect(new Set(cubiertos).size).toBe(cubiertos.length);
  });
});

describe("el analisis por area", () => {
  const ris = [
    // Mantenimiento: mucho gasto, se analiza.
    ri({ area: "Mantenimiento", costo_iva: 9_000_000, proveedor: "NAVARRO", empresa: "POLCECAL" }),
    ri({ area: "Mantenimiento", costo_iva: 250_000, proveedor: "SINGLA", empresa: "POLYSAN",
         ubicacion: "Hidratación", estado_compra: "PARA_COMPRAR" }),
    ri({ area: "Mantenimiento", costo_iva: 0, estado_compra: "DENEGADO" }),
    // Taller vial: también pasa el umbral.
    ri({ area: "Taller vial", costo_iva: 8_000_000, proveedor: "COWDIN", empresa: "POLYSAN" }),
    // Producción: un RI sin gasto, va a bajo volumen.
    ri({ area: "Producción", costo_iva: 0 }),
  ];
  const { analizadas, de_bajo_volumen } = analisisPorArea(ris, []);

  it("separa por gasto y no por cantidad de RI", () => {
    expect(analizadas.map((a) => a.nombre)).toEqual(["Mantenimiento", "Taller vial"]);
    expect(de_bajo_volumen.map((a) => a.nombre)).toEqual(["Producción"]);
  });

  it("el denegado no suma al gasto ni a los gestionados", () => {
    const m = analizadas[0];
    expect(m.ri_gestionados).toBe(2);
    expect(m.ri_denegados).toBe(1);
    expect(m.gasto).toBe(9_250_000);
  });

  it("nombra la empresa que mas gasto en el area", () => {
    expect(analizadas[0].empresa_mayor).toEqual({ nombre: "POLCECAL", gasto: 9_000_000 });
    expect(analizadas[1].empresa_mayor).toEqual({ nombre: "POLYSAN", gasto: 8_000_000 });
  });

  it("cada area trae sus propios sectores y proveedores, no los del mes", () => {
    expect(analizadas[0].sectores.map((s) => s.nombre)).toEqual([
      "Taller de mantenimiento",
      "Hidratación",
    ]);
    expect(analizadas[0].pareto.map((p) => p.nombre)).toEqual(["NAVARRO", "SINGLA"]);
    expect(analizadas[1].pareto.map((p) => p.nombre)).toEqual(["COWDIN"]);
  });

  /**
   * El porcentaje acumulado de un área se mide contra el gasto DE ESA ÁREA.
   * Contra el del mes, el Pareto de un área chica nunca llegaría al 80% y su
   * título —«80% del costo según Pareto»— diría cualquier cosa.
   */
  it("el acumulado del pareto de un area cierra en 100 dentro del area", () => {
    expect(analizadas[1].pareto[0].acumulado).toBeCloseTo(100);
    const m = analizadas[0].pareto;
    expect(m[m.length - 1].acumulado).toBeCloseTo(100);
  });

  it("compara contra el gasto de la misma area del mes anterior", () => {
    const antes = [ri({ area: "Mantenimiento", costo_iva: 20_000_000 })];
    const { analizadas: a } = analisisPorArea(ris, antes);
    expect(a[0].gasto_anterior).toBe(20_000_000);
    expect(a[0].variacion).toBeCloseTo(-53.75);
  });

  /**
   * Un área que no existía el mes anterior no tiene contra qué compararse, y
   * un 0 → algo no es «+∞%» ni «+100%»: es que no hay variación que decir. Es
   * la misma decisión que `varia()` en informeDelMes.
   */
  it("sin mes anterior la variacion es null y no un numero inventado", () => {
    expect(analizadas[0].gasto_anterior).toBe(0);
    expect(analizadas[0].variacion).toBeNull();
  });

  it("el umbral es una parte del gasto del mes y esta escrito en un solo lugar", () => {
    expect(UMBRAL_DE_ANALISIS).toBeGreaterThan(0);
    expect(UMBRAL_DE_ANALISIS).toBeLessThan(0.5);
  });

  /**
   * Un RI sin área no desaparece: cae en «Sin área», que es visible. Tirarlo
   * haría que la suma de las áreas no diera el total del mes, y ésa es
   * justamente la comprobación que hace cualquiera que lea el informe.
   */
  it("un RI sin area cae en una fila visible y no se pierde", () => {
    const { analizadas: a, de_bajo_volumen: b } = analisisPorArea(
      [ri({ area: null, costo_iva: 500 })],
      []
    );
    const nombres = [...a, ...b].map((x) => x.nombre);
    expect(nombres).toContain("Sin área");
  });

  it("un mes sin RI no revienta", () => {
    expect(analisisPorArea([], [])).toEqual({ analizadas: [], de_bajo_volumen: [] });
  });

  /**
   * El control que hace cualquiera que lea el informe: las áreas tienen que
   * sumar el gasto del mes. Si una se cae entre las dos tablas, el lector lo
   * ve antes que nosotros.
   */
  it("analizadas y de bajo volumen juntas suman el gasto del mes", () => {
    const total = [...analizadas, ...de_bajo_volumen].reduce((s, a) => s + a.gasto, 0);
    expect(total).toBe(17_250_000);
  });
});
