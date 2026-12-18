import { describe, it, expect } from "vitest";
import { armarInforme, type BochonParaInforme, type VoladuraParaInforme } from "./informe";
import { armarInformeCompleto, mesCompleto, mostrar, type Tabla } from "./informeTablas";

function voladura(v: Partial<VoladuraParaInforme> & { codigo: string; cantera: string }): VoladuraParaInforme {
  return {
    perfFin: null, perfPozos: null, perfMetros: null, perfMontoUsd: null, perfMontoArs: null, perfTc: null,
    volFecha: null, volTc: null, volMetros: null, volPozos: null, toneladas: null, consumos: [],
    ...v,
  };
}

// Una cantera C1 con una voladura completa y una D1 con perforación sola.
const voladuras: VoladuraParaInforme[] = [
  voladura({
    codigo: "V07C126", cantera: "C1",
    perfFin: "2026-11-06", perfPozos: 6, perfMetros: 33, perfMontoUsd: 422.73, perfMontoArs: 663686, perfTc: 1570,
    volFecha: "2026-11-06", volTc: 1570, volMetros: 33, volPozos: 6, toneladas: 311.85,
    consumos: [
      { tipo: "detonador", cantidad: 50, precio_usd: 4.24, insumo: "Emulex" },
      { tipo: "otros_insumos", cantidad: 2, precio_usd: 1.36, insumo: "Mecha lenta" },
    ],
  }),
  voladura({
    codigo: "V22D126", cantera: "D1",
    perfFin: "2026-11-13", perfPozos: 31, perfMetros: 263.5, perfMontoUsd: 3538.8, perfMontoArs: 5555924, perfTc: 1570,
  }),
];
const bochones: BochonParaInforme[] = [
  { codigo: "B19D126", cantera: "D1", fecha: "2026-11-06", cantidad: 149, metros: 1, precioUsdM: 5.07, tc: 1570, montoUsd: 755.43, montoArs: 1186025 },
];

const completo = armarInformeCompleto(armarInforme("2026-11-01", "2026-11-31", voladuras, bochones), new Date("2026-12-01T15:53:36Z"));
const tabla = (id: string): Tabla => {
  const t = completo.tablas.find((x) => x.id === id);
  if (!t) throw new Error(`falta la tabla ${id}`);
  return t;
};

describe("mesCompleto", () => {
  it("reconoce un mes entero, con el último día o con el 31 que arma rangoDelMes", () => {
    expect(mesCompleto("2026-11-01", "2026-11-30")).toBe("2026-11");
    expect(mesCompleto("2026-11-01", "2026-11-31")).toBe("2026-11");
    expect(mesCompleto("2026-02-01", "2026-02-28")).toBe("2026-02");
  });
  it("un período a mano no es un mes", () => {
    expect(mesCompleto("2026-11-01", "2026-11-15")).toBeNull();
    expect(mesCompleto("2026-11-05", "2026-11-30")).toBeNull();
    expect(mesCompleto("2026-10-01", "2026-11-30")).toBeNull();
  });
});

describe("mostrar: los formatos de la planilla", () => {
  it("USD con centavos por debajo de mil y sin ellos desde mil", () => {
    expect(mostrar(422.73, "usd")).toBe("USD $422,73");
    expect(mostrar(3538.8, "usd")).toBe("USD $3.539");
    expect(mostrar(0, "usd")).toBe("USD $0,00");
  });
  it("separa los miles aunque sean cuatro cifras (es-AR no lo hace solo)", () => {
    expect(mostrar(1570, "entero")).toBe("1.570");
    expect(mostrar(663686, "ars")).toBe("$ 663.686");
  });
  it("decimales y porcentaje", () => {
    expect(mostrar(33, "dec1")).toBe("33,0");
    expect(mostrar(5.5, "dec2")).toBe("5,50");
    expect(mostrar(0, "dec3")).toBe("0,000");
    expect(mostrar(0.1, "pct")).toBe("10,0%");
  });
  it("las fechas ISO salen en d/m/a y lo vacío, vacío", () => {
    expect(mostrar("2026-11-06", "fecha")).toBe("06/11/2026");
    expect(mostrar(null, "usd")).toBe("");
  });
});

describe("armarInformeCompleto", () => {
  it("el título y el subtítulo son los de la hoja de la planilla", () => {
    expect(completo.titulo).toBe("INFORME MENSUAL DE CANTERAS — NOVIEMBRE 2026");
    expect(completo.nombreDeHoja).toBe("INFORME NOVIEMBRE 2026");
    expect(completo.subtitulo).toMatch(/^Generado: 1\/12\/2026, 12:53:36 {3}\| {3}Filtro: fin de perforación \/ fecha voladura \/ fecha fin bochón$/);
  });

  it("un período a mano titula con las fechas y no dice 'mes'", () => {
    const c = armarInformeCompleto(armarInforme("2026-11-01", "2026-11-15", voladuras, bochones));
    expect(c.titulo).toBe("INFORME DE CANTERAS — 01/11/2026 a 15/11/2026");
    expect(c.tablas[0].titulo).toBe("Tabla 2. Perforaciones que se ejecutaron en el período");
  });

  it("las siete tablas van en el orden de la planilla", () => {
    expect(completo.tablas.map((t) => t.id)).toEqual([
      "perforaciones", "voladuras", "bochones", "consumos", "indicadores", "resumen", "kpis",
    ]);
    expect(completo.tablas[0].titulo).toBe("Tabla 2. Perforaciones que se ejecutaron en el mes");
    expect(completo.tablas[2].titulo).toBe("Tabla 4. Registro de voladuras secundarias.");
    expect(completo.tablas[6].titulo).toMatch(/^Tabla 1\. Se muestran los KPIs gerenciales/);
  });

  it("las perforaciones llevan TC y salen por fecha, con su fila de TOTALES", () => {
    const t = tabla("perforaciones");
    expect(t.columnas.map((c) => c.titulo)).toEqual(["Código", "Cantera", "Fin Perf.", "Prof. (mts)", "Pozos", "Metros Perf.", "TC USD", "Total USD", "Total ARS"]);
    expect(t.filas.map((f) => f.tipo)).toEqual(["dato", "dato", "total"]);
    expect(t.filas[0].celdas).toEqual(["V07C126", "C1", "2026-11-06", 5.5, 6, 33, 1570, 422.73, 663686]);
    expect(t.filas[2].celdas[4]).toBe(37); // pozos
    expect(t.filas[2].celdas[5]).toBeCloseTo(296.5);
  });

  it("los bochones: 'Pozos' es la cantidad y 'Metros Perf.' los metros de cada uno", () => {
    const t = tabla("bochones");
    expect(t.columnas.map((c) => c.titulo)).toEqual(["Código", "Cantera", "Fecha Fin", "Precio USD/m", "Metros Perf.", "Pozos", "TC USD", "Total USD", "Total ARS"]);
    expect(t.filas[0].celdas).toEqual(["B19D126", "D1", "2026-11-06", 5.07, 1, 149, 1570, 755.43, 1186025]);
  });

  it("la Tabla 3 es ámbar pero sus TOTALES van en verde", () => {
    const t = tabla("voladuras");
    expect(t.color).toBe("ambar");
    expect(t.colorTotal).toBe("verde");
  });

  it("los consumos van por grupos —detonador, voladura, otros insumos—, cada uno con su subtotal, y cierran con TOTAL GENERAL", () => {
    const t = tabla("consumos");
    const etiquetas = t.filas.filter((f) => f.tipo !== "dato").map((f) => f.celdas[0]);
    expect(etiquetas).toEqual(["Subtotal Detonador", "Subtotal Voladura", "Subtotal Otros insumos", "TOTAL GENERAL"]);
    const servicio = t.filas.find((f) => f.celdas[1] === "Voladura");
    expect(servicio?.celdas[2]).toBe("servicios de voladuras");
    // el TOTAL GENERAL de consumos es el USD de las voladuras: insumos + 4%
    const total = t.filas[t.filas.length - 1];
    expect(total.celdas[5]).toBeCloseTo((50 * 4.24 + 2 * 1.36) * 1.04, 6);
  });

  it("los indicadores por cantera: gramos por metro, por tonelada, y USD por tonelada de cada rubro", () => {
    const t = tabla("indicadores");
    const c1 = t.filas[0].celdas;
    expect(c1[0]).toBe("C1");
    expect(c1[1]).toBeCloseTo(311.85);
    expect(c1[2]).toBe(50000); // 50 kg de detonador = 50.000 g
    expect(c1[3]).toBeCloseTo(50000 / 33);
    expect(c1[4]).toBeCloseTo(50000 / 311.85);
    expect(c1[5]).toBeCloseTo(422.73 / 311.85); // perforación USD/ton
    expect(c1[6]).toBeCloseTo((50 * 4.24) / 311.85); // explosivo
    expect(t.nota).toMatch(/^\* Gr explosivo = CANTIDAD de CONSUMOS/);
    // D1 no voló: sin toneladas no hay USD/ton, y no 0
    expect(t.filas[1].celdas[5]).toBeNull();
  });

  it("el resumen de costos suma 100% y su total es la suma de las canteras", () => {
    const t = tabla("resumen");
    const total = t.filas[t.filas.length - 1];
    expect(total.celdas[0]).toBe("TOTAL GENERAL");
    expect(total.celdas[6]).toBe(1);
    const porcentajes = t.filas.filter((f) => f.tipo === "dato").map((f) => f.celdas[6] as number);
    expect(porcentajes.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  });

  it("los KPIs: una columna por cantera más el TOTAL, y la facturación suma perforación + voladura + bochones", () => {
    const t = tabla("kpis");
    expect(t.columnas.map((c) => c.titulo)).toEqual(["Indicador", "C1", "D1", "TOTAL"]);
    const fila = (nombre: string) => t.filas.find((f) => (f.celdas[0] as { v: string }).v === nombre)!.celdas.slice(1).map((c) => (c as { v: unknown }).v);
    expect(fila("Perforaciones en el mes")).toEqual([1, 1, 2]);
    expect(fila("Voladuras en el mes")).toEqual([1, 0, 1]);
    expect(fila("Bochones en el mes")).toEqual([0, 1, 1]);
    expect(fila("Canteras activas")).toEqual(["Activa", "Activa", 2]);
    const fact = fila("Facturación (ARS)");
    expect(fact[0]).toBeCloseTo(663686 + (50 * 4.24 + 2 * 1.36) * 1.04 * 1570, 0); // perf + voladura de C1
    expect(fact[1]).toBeCloseTo(5555924 + 1186025, 0); // perf + bochón de D1
    expect(fila("Profundidad promedio por pozo (m)")[2]).toBeCloseTo(296.5 / 37, 9);
  });

  it("los seis gráficos, con los títulos y bloques de datos de la planilla", () => {
    expect(completo.graficos.map((g) => [g.tipo, g.titulo])).toEqual([
      ["torta", "Costo Total USD por Cantera"],
      ["barras", "Costo USD/Ton por Cantera"],
      ["columnasApiladas", "Composición de Costos USD por Cantera"],
      ["barras", "Gr Explosivo / Ton por Cantera"],
      ["barras", "Toneladas / Metros Perforados por Cantera"],
      ["torta", "Toneladas por Cantera"],
    ]);
    expect(completo.graficos[2].datos.encabezados).toEqual(["Cantera", "Perf. USD", "Explosivo USD", "Servicio USD", "Accesorios USD"]);
    expect(completo.graficos[2].colores).toEqual(["1E7D34", "E8A020", "5CB85C", "F0AD4E"]);
    expect(completo.graficos.map((g) => g.ejeTitulo)).toEqual([undefined, "USD/Ton", "USD", "Gr/Ton", "Ton/m Perf.", undefined]);
    expect(completo.graficos[0].datos.filas.map((f) => f[0])).toEqual(["C1", "D1"]);
  });

  it("sin actividad: las tablas avisan que no hay datos y no hay nada que graficar", () => {
    const vacio = armarInformeCompleto(armarInforme("2026-01-01", "2026-01-31", voladuras, bochones));
    expect(vacio.tablas.every((t) => t.filas.length === 0)).toBe(true);
    expect(vacio.tablas[0].vacio).toBe("Sin datos en el período seleccionado.");
    expect(vacio.graficos.every((g) => g.datos.filas.length === 0)).toBe(true);
  });
});
