import { describe, it, expect } from "vitest";
import { armarTablasDeAcarreo, type CargaManualParaInforme, type PesadaParaInforme } from "./informeAcarreo";
import type { Tabla } from "./informeTablas";

const p = (origen: string | null, tipo: string | null, toneladas: number, fecha = "2026-10-10"): PesadaParaInforme => ({
  fecha, origen, tipo, toneladas,
});
const manual = (tipo: string, cantidad: number, fecha = "2026-10-12"): CargaManualParaInforme => ({ fecha, tipo, cantidad });

function tabla(pesadas: PesadaParaInforme[], manuales: CargaManualParaInforme[] = [], desde = "2026-10-01", hasta = "2026-10-31"): Tabla {
  const tablas = armarTablasDeAcarreo(pesadas, manuales, desde, hasta, "mes");
  expect(tablas).toHaveLength(1); // el acarreo del informe es una sola tabla
  return tablas[0];
}

/** El valor de una columna en la fila cuya primera celda es `etiqueta`. */
function celda(t: Tabla, etiqueta: string, columna: number): unknown {
  const f = t.filas.find((x) => x.celdas[0] === etiqueta);
  if (!f) throw new Error(`falta la fila «${etiqueta}»`);
  const c = f.celdas[columna];
  return c !== null && typeof c === "object" ? c.v : c;
}
const total = (t: Tabla) => celda(t, "TOTAL ACARREADO", 1) as number;
const etiquetas = (t: Tabla) => t.filas.map((f) => f.celdas[0]);

describe("la tabla de acarreo por material", () => {
  it("es la Tabla 7, con material, toneladas y porcentaje", () => {
    const t = tabla([p("D1", "dolomita_d1", 10)]);
    expect(t.id).toBe("acarreo-material");
    expect(t.titulo).toBe("Tabla 7. Toneladas acarreadas en el mes, por tipo de material.");
    expect(t.columnas.map((c) => c.titulo)).toEqual(["Material", "Toneladas", "% del total"]);
  });

  it("un período a mano dice «período», no «mes»", () => {
    const [t] = armarTablasDeAcarreo([], [], "2026-10-01", "2026-10-15", "período");
    expect(t.titulo).toContain("en el período");
  });

  it("separa la caliza de Loma Negra, la de Pezucchi y la dolomita de PT 2 de las de cantera propia", () => {
    const t = tabla([
      p("C3", "caliza", 100),
      p("L NEGRA", "caliza", 200),
      p("PEZUCCHI", "caliza", 300),
      p("D1", "dolomita_d1", 400),
      p("PT 2", "dolomita_d1", 500),
    ]);
    expect(celda(t, "Caliza", 1)).toBe(100);
    expect(celda(t, "Caliza de Loma Negra", 1)).toBe(200);
    expect(celda(t, "Caliza (Pezucchi)", 1)).toBe(300);
    expect(celda(t, "Dolomita D1", 1)).toBe(400);
    expect(celda(t, "Dolomita D1 de PT 2", 1)).toBe(500);
  });

  it("el origen no depende de mayúsculas ni de espacios", () => {
    const t = tabla([p("l negra", "caliza", 1), p("LNEGRA", "caliza", 2), p("P T 2", "dolomita_d1", 4), p("pt2", "dolomita_d1", 8)]);
    expect(celda(t, "Caliza de Loma Negra", 1)).toBe(3);
    expect(celda(t, "Dolomita D1 de PT 2", 1)).toBe(12);
  });

  it("Pezucchi de la balanza y Pezucchi cargado a mano son un solo renglón", () => {
    const t = tabla([p("PEZUCCHI", "caliza", 100)], [manual("pezucchi", 50)]);
    expect(celda(t, "Caliza (Pezucchi)", 1)).toBe(150);
  });

  it("lo que viene de Pezucchi es Pezucchi aunque el material no sea caliza", () => {
    const t = tabla([p("PEZUCCHI", "arcilla", 40)]);
    expect(celda(t, "Caliza (Pezucchi)", 1)).toBe(40);
    expect(etiquetas(t)).not.toContain("Arcilla");
  });

  it("la dolomita que figura con origen L NEGRA no se hace pasar por caliza de Loma Negra", () => {
    // Octubre/2026 tiene 21,3 t así. No es caliza: se queda en su material, no se fuerza a otro.
    const t = tabla([p("L NEGRA", "caliza", 1213.5), p("L NEGRA", "dolomita_d1", 21.3)]);
    expect(celda(t, "Caliza de Loma Negra", 1)).toBeCloseTo(1213.5, 6);
    expect(celda(t, "Dolomita D1", 1)).toBeCloseTo(21.3, 6);
  });

  it("va de más a menos toneladas, con lo que no tiene tipo al final", () => {
    const t = tabla([p("D1", "dolomita_d1", 10), p("C1", "chocolata_1", 90), p("C3", null, 500)]);
    expect(etiquetas(t)).toEqual(["Chocolata 1", "Dolomita D1", "Sin tipo cargado", "TOTAL ACARREADO"]);
  });
});

describe("el total", () => {
  // Octubre/2026 real, en chico: incluye lo que la pantalla de Acarreo deja afuera
  // (PT 1, dolomita con origen L NEGRA) y lo cargado a mano de Pezucchi.
  const pesadas = [
    p("D1", "dolomita_d1", 8342.2),
    p("C3", "chocolata_3", 1960.8),
    p("C1", "chocolata_1", 1465.4),
    p("C3", "caliza", 1429.4),
    p("PT 2", "dolomita_d1", 1371.9),
    p("L NEGRA", "caliza", 1213.5),
    p("C3", "chocolata_1", 477.6),
    p("PT 1", "finos_chocolata", 129.0),
    p("SERJEN", "material_desde_pavone", 89.9),
    p("PT 1", "estabilizado_a_cantera", 37.7),
    p("C1", "chocolata_3", 23.0),
    p("L NEGRA", "dolomita_d1", 21.3),
  ];

  it("es lo que dice la balanza más lo cargado a mano en toneladas: nada se pierde", () => {
    const t = tabla(pesadas, [manual("pezucchi", 63.66)]);
    expect(total(t)).toBeCloseTo(pesadas.reduce((s, x) => s + x.toneladas, 0) + 63.66, 6);
  });

  it("la suma de los renglones es el total, y los porcentajes suman 100", () => {
    const t = tabla(pesadas, [manual("pezucchi", 63.66)]);
    const datos = t.filas.filter((f) => f.tipo === "dato");
    expect(datos.reduce((s, f) => s + (f.celdas[1] as number), 0)).toBeCloseTo(total(t), 6);
    expect(datos.reduce((s, f) => s + (f.celdas[2] as number), 0)).toBeCloseTo(1, 9);
    expect(celda(t, "TOTAL ACARREADO", 2)).toBe(1);
  });

  it("las horas y los viajes cargados a mano no son material y no entran", () => {
    const sin = tabla(pesadas, []);
    const con = tabla(pesadas, [manual("horas_destape", 94), manual("viaje_de_bloques", 158), manual("viajes_estabilizado", 5)]);
    expect(total(con)).toBeCloseTo(total(sin), 6);
  });
});

describe("la nota y el aviso", () => {
  it("una pesada sin tipo no desaparece: tiene su fila y un aviso", () => {
    const t = tabla([p("C3", "chocolata_3", 100), p("C3", null, 8.3)]);
    expect(celda(t, "Sin tipo cargado", 1)).toBeCloseTo(8.3, 6);
    expect(total(t)).toBeCloseTo(108.3, 6);
    expect(t.aviso).toContain("8,3 t de pesadas no tienen tipo de material cargado");
  });

  it("sin datos dudosos no hay aviso", () => {
    expect(tabla([p("D1", "dolomita_d1", 5)]).aviso).toBeUndefined();
  });

  it("la nota de Pezucchi dice cuánto fue a mano; no es un aviso", () => {
    const t = tabla([p("PEZUCCHI", "caliza", 100)], [manual("pezucchi", 63.66)]);
    expect(t.nota).toContain("Pezucchi incluye 63,7 t cargadas a mano");
    expect(t.aviso).toBeUndefined();
  });

  it("sin nada cargado a mano de Pezucchi no hay nota", () => {
    expect(tabla([p("PEZUCCHI", "caliza", 100)]).nota).toBeUndefined();
  });
});

describe("el período", () => {
  const todas = [
    p("D1", "dolomita_d1", 1, "2026-09-30"),
    p("D1", "dolomita_d1", 10, "2026-10-01"),
    p("D1", "dolomita_d1", 100, "2026-10-31"),
    p("D1", "dolomita_d1", 1000, "2026-11-01"),
  ];

  it("incluye los dos extremos y deja afuera lo de antes y lo de después", () => {
    expect(total(tabla(todas))).toBe(110);
  });

  it("un hasta con día 31 en un mes de 30 —como lo arma rangoDelMes— funciona", () => {
    const noviembre = [p("D1", "dolomita_d1", 5, "2026-11-30"), p("D1", "dolomita_d1", 7, "2026-12-01")];
    expect(total(tabla(noviembre, [], "2026-11-01", "2026-11-31"))).toBe(5);
  });

  it("filtra también lo cargado a mano", () => {
    const t = tabla([], [manual("pezucchi", 10, "2026-09-30"), manual("pezucchi", 20, "2026-10-15")]);
    expect(celda(t, "Caliza (Pezucchi)", 1)).toBe(20);
  });
});

describe("sin acarreo", () => {
  it("la tabla sale igual, vacía, y lo dice", () => {
    const t = tabla([]);
    expect(t.filas).toEqual([]);
    expect(t.vacio).toContain("Sin acarreo");
    expect(t.nota).toBeUndefined();
    expect(t.aviso).toBeUndefined();
  });

  it("toneladas en cero no crean filas", () => {
    expect(tabla([p("D1", "dolomita_d1", 0)]).filas).toEqual([]);
  });
});
