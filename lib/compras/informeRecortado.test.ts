import { describe, it, expect } from "vitest";
import { sinLoQueNoAplica } from "./informeRecortado";
import type { InformeDelMes } from "./informeDelMes";

/*
 * El recorte de un informe calculado sobre un subconjunto de áreas.
 *
 * Lo que se prueba acá no es «se ocultan unas secciones» sino **cuáles no
 * pueden decirse sobre un subconjunto**: un Pareto de proveedores armado con
 * dos áreas tiene el mismo título y otro significado, y eso es peor que no
 * mostrarlo, porque quien lo lee no tiene cómo notarlo.
 */

const fila = (nombre: string, gasto: number) => ({
  nombre, ri: 1, gasto, porcentaje: 100, acumulado: 100,
});

const base = (): InformeDelMes => ({
  mes: "2026-11",
  mes_nombre: "noviembre de 2026",
  comparado_con: "octubre de 2026",
  resumen: {
    ri_totales: 10, ri_gestionados: 9, pendientes_de_cierre: 2,
    tasa_de_aprobacion: 0.9, gasto_total: 1000, gasto_envio: 50,
    por_estado: { PEDIDO: 10 },
  } as InformeDelMes["resumen"],
  variacion_gasto: { anterior: 900, porcentaje: 11.1 },
  variacion_ri: { anterior: 9, porcentaje: 11.1 },
  por_area: [fila("Mantenimiento", 1000)],
  por_sector: [fila("Molienda", 1000)],
  por_empresa: [fila("POLCECAL", 1000)],
  pareto_proveedores: [fila("ACME", 1000)],
  proveedores_hasta_el_80: 1,
  carbonilla: { toneladas: 822.24, camiones: 44, por_carbon: [] },
  envases: { unidades: 31940, por_articulo: [] },
  facturas: { odoo: 341, drive: 332, arrastre: 9 },
  areas: { analizadas: [], de_bajo_volumen: [] },
  calculado_el: "2026-12-22T10:00:00.000Z",
});

describe("sinLoQueNoAplica", () => {
  it("marca el informe como recortado", () => {
    expect(sinLoQueNoAplica(base()).recortado).toBe(true);
  });

  /*
   * El Pareto y el corte por empresa se van porque sobre dos áreas dicen otra
   * cosa que su título: «los proveedores más grandes» pasa a ser «los más
   * grandes de lo mío» sin que el rótulo cambie.
   */
  it("saca el Pareto de proveedores y su frase del 80%", () => {
    const r = sinLoQueNoAplica(base());
    expect(r.pareto_proveedores).toEqual([]);
    expect(r.proveedores_hasta_el_80).toBeNull();
  });

  it("saca el gasto por empresa", () => {
    expect(sinLoQueNoAplica(base()).por_empresa).toEqual([]);
  });

  /*
   * Carbonilla y envases no se filtran por área: son compras de Calidad y los
   * números son de toda la planta. Dejarlos sería meter en un informe recortado
   * un dato que no lo está, y la carbonilla es el renglón más grande del mes.
   */
  it("pone carbonilla y envases en cero, que no son de un área", () => {
    const r = sinLoQueNoAplica(base());
    expect(r.carbonilla).toEqual({ toneladas: 0, camiones: 0, por_carbon: [] });
    expect(r.envases).toEqual({ unidades: 0, por_articulo: [] });
  });

  it("deja el gasto por área y por sector, que sí son suyos", () => {
    const r = sinLoQueNoAplica(base());
    expect(r.por_area).toHaveLength(1);
    expect(r.por_sector).toHaveLength(1);
  });

  /*
   * Los indicadores quedan: ya vienen calculados sobre sus áreas, porque el
   * filtro se aplicó en la consulta y no acá. Si esto los tocara, estaría
   * recalculando sobre datos que no tiene.
   */
  it("no toca el resumen ni las variaciones", () => {
    const r = sinLoQueNoAplica(base());
    expect(r.resumen.gasto_total).toBe(1000);
    expect(r.variacion_gasto.porcentaje).toBeCloseTo(11.1);
  });

  it("no modifica el informe que recibe", () => {
    const original = base();
    sinLoQueNoAplica(original);
    expect(original.pareto_proveedores).toHaveLength(1);
    expect(original.carbonilla.toneladas).toBeCloseTo(822.24);
  });
});

/**
 * Las facturas se van por el mismo motivo que la carbonilla y los envases: son
 * conteos del mes entero que no se reparten por area. Dejarlas pondria «341
 * cargadas» arriba de un gasto que es el de dos areas, y el lector no tendria
 * como saber que una cosa esta recortada y la otra no.
 */
describe("las facturas del mes", () => {
  it("no van en un informe recortado", () => {
    const r = sinLoQueNoAplica(base());
    expect(r.facturas).toEqual({ odoo: null, drive: null, arrastre: null });
  });
});
