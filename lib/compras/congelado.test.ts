import { describe, it, expect } from "vitest";
import { completarCongelado, faltanLosCapitulosPorArea } from "./congelado";
import type { InformeDelMes } from "./informeDelMes";

/**
 * El cálculo tal como lo congeló una emisión del 24/12/2026 a las 12:01 UTC,
 * unas horas antes de que el informe tuviera capítulos por área. Las claves
 * son las que trajo de verdad la fila de diciembre, leídas de producción: es
 * el caso que rompió la pantalla y no un ejemplo inventado.
 */
const CONGELADO_VIEJO = {
  mes: "2026-12",
  mes_nombre: "diciembre de 2026",
  envases: { unidades: 0, por_articulo: [] },
  resumen: {
    ri_totales: 10,
    ri_gestionados: 9,
    gasto_total: 100,
    gasto_envio: 0,
    pendientes_de_cierre: 1,
    tasa_de_aprobacion: 1,
    por_estado: {},
  },
  facturas: { odoo: 208, drive: 345, arrastre: 0 },
  por_area: [],
  carbonilla: { toneladas: 0, camiones: 0, por_carbon: [] },
  por_sector: [],
  por_empresa: [],
  calculado_el: "2026-12-24T12:01:54.974Z",
  variacion_ri: { anterior: 0, porcentaje: null },
  comparado_con: "noviembre de 2026",
  variacion_gasto: { anterior: 0, porcentaje: null },
  pareto_proveedores: [],
  proveedores_hasta_el_80: null,
};

describe("faltanLosCapitulosPorArea", () => {
  it("es verdadero en el calculo que rompio la pantalla", () => {
    expect(faltanLosCapitulosPorArea(CONGELADO_VIEJO)).toBe(true);
  });

  it("es falso cuando el calculo trae las areas, aunque esten vacias", () => {
    const nuevo = { ...CONGELADO_VIEJO, areas: { analizadas: [], de_bajo_volumen: [] } };
    expect(faltanLosCapitulosPorArea(nuevo)).toBe(false);
  });

  it("un mes repartido de verdad no se confunde con uno viejo", () => {
    // Las dos listas vacías son un resultado posible: ninguna área llegó al
    // umbral. Eso NO es un cálculo viejo, y tratarlo como tal le diría a quien
    // mira que el informe está desactualizado cuando está bien.
    const repartido = { ...CONGELADO_VIEJO, areas: { analizadas: [], de_bajo_volumen: [] } };
    expect(faltanLosCapitulosPorArea(repartido)).toBe(false);
  });

  it("tolera un null, que es lo que hay mientras el mes es borrador", () => {
    expect(faltanLosCapitulosPorArea(null)).toBe(false);
  });
});

describe("completarCongelado", () => {
  it("le pone las areas vacias al calculo viejo, para que la pantalla no explote", () => {
    const c = completarCongelado(CONGELADO_VIEJO);
    expect(c.areas).toEqual({ analizadas: [], de_bajo_volumen: [] });
  });

  it("no toca ninguno de los campos que el calculo ya traia", () => {
    const c = completarCongelado(CONGELADO_VIEJO);
    expect(c.facturas).toEqual({ odoo: 208, drive: 345, arrastre: 0 });
    expect(c.mes_nombre).toBe("diciembre de 2026");
    expect(c.comparado_con).toBe("noviembre de 2026");
  });

  it("respeta las areas que ya vienen y no las pisa con vacio", () => {
    const conAreas = {
      ...CONGELADO_VIEJO,
      areas: {
        analizadas: [{ nombre: "Mantenimiento" }],
        de_bajo_volumen: [{ nombre: "Otras", ri: 3, gasto: 9 }],
      },
    };
    const c = completarCongelado(conAreas) as unknown as {
      areas: { analizadas: { nombre: string }[] };
    };
    expect(c.areas.analizadas).toHaveLength(1);
    expect(c.areas.analizadas[0].nombre).toBe("Mantenimiento");
  });

  it("completa tambien las facturas, que son el otro campo que se agrego despues", () => {
    const sinFacturas = { ...CONGELADO_VIEJO } as Record<string, unknown>;
    delete sinFacturas.facturas;
    const c = completarCongelado(sinFacturas);
    expect(c.facturas).toEqual({ odoo: null, drive: null, arrastre: null });
  });

  it("no inventa un cero donde la factura no se pudo leer", () => {
    // null es «no se sabe» y 0 es «ninguna». Si esto devolviera 0, la pantalla
    // restaría y acusaría de faltantes a 345 facturas que sí están.
    const sinFacturas = { ...CONGELADO_VIEJO } as Record<string, unknown>;
    delete sinFacturas.facturas;
    expect(completarCongelado(sinFacturas).facturas.odoo).not.toBe(0);
  });
});

describe("el contrato que esto protege", () => {
  it("un calculo recien hecho pasa entero y sin cambios", () => {
    const hoy = {
      ...CONGELADO_VIEJO,
      areas: { analizadas: [], de_bajo_volumen: [] },
    } as unknown as InformeDelMes;
    expect(completarCongelado(hoy)).toEqual(hoy);
  });
});
