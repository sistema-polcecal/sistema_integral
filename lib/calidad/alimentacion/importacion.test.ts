// lib/calidad/alimentacion/importacion.test.ts
import { describe, expect, it } from "vitest";
import {
  ROTULOS_DE_LA_COLUMNA_A,
  TOLERANCIA_DE_LOS_SEIS,
  TOLERANCIA_SIN_REDONDEAR,
  compararLosSeis,
  enPorcentaje,
  compararRetenidos,
  compararPromediosPorTamiz,
  ensayosIncompletos,
  ensayosQueLaPlanillaAporta,
  lineasParaDeshacer,
  type OpcionesDeImportacion,
  prepararLaImportacion,
  type Preparado,
  problemaDeRotulos,
} from "./importacion";
import { leerElLayout } from "./planilla/leer";
import type { Ensayo } from "./tipos";
import { TAMICES } from "./tamices";

/**
 * Una grilla con dos bloques de tamaño parejo. Cada fecha recibe su muestra y
 * sus doce gramos; los rótulos de la columna A son los que trae la planilla.
 */
function grilla(opciones: {
  filler1: { fecha: string; inicial: number | string; gramos: (number | string)[] }[];
  rotulos?: unknown[];
}): unknown[][] {
  const g: unknown[][] = Array.from({ length: 40 }, () => []);
  const rotulos = opciones.rotulos ?? ROTULOS_DE_LA_COLUMNA_A;

  const bloque = (nombre: string, filaNombre: number, ensayos: typeof opciones.filler1) => {
    g[filaNombre - 1] = [nombre];
    const fechas: unknown[] = ["Fecha:"];
    const iniciales: unknown[] = ["Muestra inicial (g)"];
    ensayos.forEach((e, k) => {
      fechas[1 + 2 * k] = e.fecha;
      iniciales[1 + 2 * k] = e.inicial;
    });
    g[filaNombre] = fechas;
    g[filaNombre + 1] = iniciales;
    const ancho = 1 + 2 * ensayos.length;
    const enc: unknown[] = ["Tamiz"];
    enc[ancho + 1] = "Malla (mm)";
    g[filaNombre + 2] = enc;
    for (let i = 0; i < 12; i++) {
      const fila: unknown[] = [rotulos[i]];
      ensayos.forEach((e, k) => (fila[1 + 2 * k] = e.gramos[i]));
      g[filaNombre + 3 + i] = fila;
    }
  };

  bloque("Filler 1", 1, opciones.filler1);
  bloque("Filler 2", 20, [{ fecha: "8/7/2026", inicial: 200, gramos: [0, 0, 0, 0, 10, 20, 20, 20, 20, 20, 20, 10] }]);
  return g;
}

const buenos = [0, 0, 0, 10, 10, 20, 20, 20, 20, 20, 20, 10];

function preparar(g: unknown[][], opciones?: OpcionesDeImportacion) {
  const l = leerElLayout(g);
  if ("problema" in l) throw new Error(l.problema);
  return prepararLaImportacion(g, l.bloques, opciones);
}

describe("los rótulos de la columna A", () => {
  it("los doce que trae la planilla coinciden con el orden de TAMICES", () => {
    expect(ROTULOS_DE_LA_COLUMNA_A).toHaveLength(TAMICES.length);
    expect(ROTULOS_DE_LA_COLUMNA_A).toEqual(["1", "7/8", "5/8", "1/2", "3/8", "4", "12", "20", "50", "100", "200", "325"]);
  });

  it("con los rótulos correctos no hay problema", () => {
    const g = grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: buenos }] });
    const l = leerElLayout(g);
    if ("problema" in l) throw new Error(l.problema);
    expect(problemaDeRotulos(g, l.bloques[0])).toBeNull();
  });

  it("dos tamices cambiados de lugar se nombran: una abertura mal puesta es peor que un ensayo salteado", () => {
    const rotulos: unknown[] = [...ROTULOS_DE_LA_COLUMNA_A];
    [rotulos[1], rotulos[2]] = [rotulos[2], rotulos[1]];
    const g = grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: buenos }], rotulos });
    const l = leerElLayout(g);
    if ("problema" in l) throw new Error(l.problema);
    expect(problemaDeRotulos(g, l.bloques[0])).toMatch(/7\/8/);
  });

  it("un rótulo que Google leyó como fecha (el serial) NO se adivina: se informa", () => {
    const rotulos: unknown[] = [...ROTULOS_DE_LA_COLUMNA_A];
    rotulos[1] = 46241;
    const g = grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: buenos }], rotulos });
    const l = leerElLayout(g);
    if ("problema" in l) throw new Error(l.problema);
    expect(problemaDeRotulos(g, l.bloques[0])).toMatch(/46241/);
  });

  it("y el bloque con rótulos dudosos no entra a la importación, y se dice por qué", () => {
    const rotulos: unknown[] = [...ROTULOS_DE_LA_COLUMNA_A];
    rotulos[1] = 46241;
    const r = preparar(grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: buenos }], rotulos }));
    expect(r.aInsertar).toEqual([]);
    expect(r.omitidos.length).toBeGreaterThan(0);
    expect(r.omitidos[0].motivo).toMatch(/rótulo/i);
  });
});

describe("prepararLaImportacion", () => {
  it("una planilla sana entra entera, con los doce retenidos de cada fecha", () => {
    const r = preparar(
      grilla({
        filler1: [
          { fecha: "8/7/2026", inicial: 200, gramos: buenos },
          { fecha: "9/7/2026", inicial: 300, gramos: buenos },
        ],
      })
    );
    expect(r.aInsertar.filter((e) => e.molino === "Filler 1")).toHaveLength(2);
    expect(r.aInsertar.every((e) => e.retenidos.length === 12)).toBe(true);
    expect(r.omitidos).toEqual([]);
  });

  it("una fecha repetida en un molino no entra NINGUNA de las dos: decide una persona", () => {
    const r = preparar(
      grilla({
        filler1: [
          { fecha: "8/7/2026", inicial: 200, gramos: buenos },
          { fecha: "8/7/2026", inicial: 210, gramos: buenos },
          { fecha: "9/7/2026", inicial: 300, gramos: buenos },
        ],
      })
    );
    expect(r.aInsertar.filter((e) => e.molino === "Filler 1").map((e) => e.fecha)).toEqual(["2026-07-09"]);
    expect(r.repetidas).toEqual([{ molino: "Filler 1", fecha: "2026-07-08", veces: 2 }]);
    expect(r.omitidos.some((o) => /repetida/i.test(o.motivo))).toBe(true);
  });

  it("una fecha sin muestra inicial legible se saltea y se dice", () => {
    const r = preparar(
      grilla({
        filler1: [
          { fecha: "8/7/2026", inicial: "", gramos: buenos },
          { fecha: "9/7/2026", inicial: 300, gramos: buenos },
        ],
      })
    );
    expect(r.aInsertar.filter((e) => e.molino === "Filler 1")).toHaveLength(1);
    expect(r.omitidos).toContainEqual(expect.objectContaining({ molino: "Filler 1", fecha: "2026-07-08" }));
  });

  it("un retenido negativo es un error de carga: la fecha no entra", () => {
    const g = [...buenos];
    g[3] = -5;
    const r = preparar(grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: g }] }));
    expect(r.aInsertar.filter((e) => e.molino === "Filler 1")).toEqual([]);
    expect(r.omitidos[0].motivo).toMatch(/negativ/i);
  });

  it("señala, sin sacar del conjunto, el ensayo cuyo retenido pesa más que su muestra", () => {
    const g = [0, 0, 0, 100, 100, 100, 100, 100, 100, 100, 100, 100];
    const r = preparar(grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: g }] }));
    expect(r.aInsertar.filter((e) => e.molino === "Filler 1")).toHaveLength(1);
    expect(r.sumaRara).toContainEqual(expect.objectContaining({ molino: "Filler 1", fecha: "2026-07-08" }));
  });

  it("un tamiz sin pesar queda en null y no en cero", () => {
    const g: (number | string)[] = [...buenos];
    g[11] = "";
    const r = preparar(grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: g }] }));
    const e = r.aInsertar.find((x) => x.molino === "Filler 1")!;
    expect(e.retenidos[11].retenido_g).toBeNull();
  });

  // La decisión del 22/12/2026, para la importación del historial y sólo para
  // ella: la planilla cuenta como cero el tamiz que nadie pesó, y se pidió que
  // el historial entre diciendo lo mismo que la planilla. Es opt-in porque la
  // conducta de arriba —la que usa la pantalla— no cambia: un tamiz en blanco
  // cargado a mano sigue quedando en null.
  it("con tamizSinPesar 'cero' el tamiz sin pesar entra como cero", () => {
    const g: (number | string)[] = [...buenos];
    g[11] = "";
    const r = preparar(grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: g }] }), {
      tamizSinPesar: "cero",
    });
    const e = r.aInsertar.find((x) => x.molino === "Filler 1")!;
    expect(e.retenidos[11].retenido_g).toBe(0);
  });

  it("sin la opción, el tamiz sin pesar sigue quedando en null", () => {
    const g: (number | string)[] = [...buenos];
    g[11] = "";
    const r = preparar(grilla({ filler1: [{ fecha: "8/7/2026", inicial: 200, gramos: g }] }), {});
    const e = r.aInsertar.find((x) => x.molino === "Filler 1")!;
    expect(e.retenidos[11].retenido_g).toBeNull();
  });
});

describe("compararLosSeis", () => {
  const ens = (molino: "Filler 1" | "Filler 2", gramos: number[]): Ensayo => ({
    id: "x",
    molino,
    fecha: "2026-01-01",
    muestra_inicial_g: 100,
    observaciones: null,
    retenidos: TAMICES.map((t, i) => ({ abertura_mm: t.abertura_mm, retenido_g: gramos[i] })),
  });
  // 0..3 piedra: 10 | binder (3/8): 20 | arena: 30 en #4 + pasante 40
  const g = [10, 0, 0, 0, 20, 30, 0, 0, 0, 0, 0, 0];

  it("coincide cuando la cuenta da lo mismo que las celdas", () => {
    const r = compararLosSeis(
      [ens("Filler 1", g), ens("Filler 2", g)],
      { "Filler 1": { piedra: 10, binder: 20, arena: 70 }, "Filler 2": { piedra: 10, binder: 20, arena: 70 } },
      TOLERANCIA_DE_LOS_SEIS
    );
    expect(r.coincide).toBe(true);
    expect(r.filas).toHaveLength(6);
    expect(r.diferenciaMaxima).toBeCloseTo(0, 6);
  });

  it("no coincide cuando algo difiere en más de 0,05, y lo marca en la fila", () => {
    const r = compararLosSeis(
      [ens("Filler 1", g), ens("Filler 2", g)],
      { "Filler 1": { piedra: 10.2, binder: 20, arena: 69.8 }, "Filler 2": { piedra: 10, binder: 20, arena: 70 } },
      TOLERANCIA_DE_LOS_SEIS
    );
    expect(r.coincide).toBe(false);
    expect(r.filas.filter((f) => !f.ok).map((f) => `${f.molino}/${f.balde}`)).toEqual([
      "Filler 1/piedra",
      "Filler 1/arena",
    ]);
  });

  it("un molino sin ensayos que importar NO coincide: ceros contra la planilla es una diferencia", () => {
    const r = compararLosSeis(
      [ens("Filler 1", g)],
      {
        "Filler 1": { piedra: 10, binder: 20, arena: 70 },
        "Filler 2": { piedra: 10, binder: 20, arena: 70 },
      },
      TOLERANCIA_DE_LOS_SEIS
    );
    expect(r.coincide).toBe(false);
  });

  const planilla = (piedra: number) => ({
    "Filler 1": { piedra, binder: 20, arena: 100 - piedra - 20 },
    "Filler 2": { piedra: 10, binder: 20, arena: 70 },
  });
  const piedraDeF1 = (r: ReturnType<typeof compararLosSeis>) =>
    r.filas.find((f) => f.molino === "Filler 1" && f.balde === "piedra")!.ok;

  it("la tolerancia de lo que se ve está clavada en 0,05: 0,049 pasa y 0,051 no", () => {
    expect(TOLERANCIA_DE_LOS_SEIS).toBe(0.05);
    const dos = [ens("Filler 1", g), ens("Filler 2", g)];
    expect(piedraDeF1(compararLosSeis(dos, planilla(10.049), TOLERANCIA_DE_LOS_SEIS))).toBe(true);
    expect(piedraDeF1(compararLosSeis(dos, planilla(10.051), TOLERANCIA_DE_LOS_SEIS))).toBe(false);
  });

  it("la de las celdas sin redondear está clavada en 0,01: 0,009 pasa y 0,011 no", () => {
    expect(TOLERANCIA_SIN_REDONDEAR).toBe(0.01);
    const dos = [ens("Filler 1", g), ens("Filler 2", g)];
    expect(piedraDeF1(compararLosSeis(dos, planilla(10.009), TOLERANCIA_SIN_REDONDEAR))).toBe(true);
    expect(piedraDeF1(compararLosSeis(dos, planilla(10.011), TOLERANCIA_SIN_REDONDEAR))).toBe(false);
  });

  /**
   * Es la razón de ser de la compuerta nueva, y las dos mitades importan:
   * un error de 0,04 puntos **pasa** con la tolerancia de lo que se ve —ahí se
   * confunde con el redondeo de una celda de un decimal— y **no pasa** contra
   * las celdas sin redondear, donde el redondeo no juega.
   */
  it("un error de 0,04 pasa contra lo que se ve y no pasa contra lo sin redondear", () => {
    const dos = [ens("Filler 1", g), ens("Filler 2", g)];
    expect(piedraDeF1(compararLosSeis(dos, planilla(10.04), TOLERANCIA_DE_LOS_SEIS))).toBe(true);
    expect(piedraDeF1(compararLosSeis(dos, planilla(10.04), TOLERANCIA_SIN_REDONDEAR))).toBe(false);
  });

  /**
   * El residuo medido de Filler 1 —0,0073 el 09/12/2026, la fórmula `=F7/$D$5`
   * que divide por la muestra de la fecha anterior— tiene que seguir pasando: es
   * un defecto conocido de la planilla, no una lectura mal hecha, y una compuerta
   * que se niegue por él no se distingue de una que encontró algo.
   */
  it("el residuo conocido de la planilla (0,0073) pasa la compuerta sin redondear", () => {
    const dos = [ens("Filler 1", g), ens("Filler 2", g)];
    expect(compararLosSeis(dos, planilla(10.0073), TOLERANCIA_SIN_REDONDEAR).coincide).toBe(true);
  });
});

describe("enPorcentaje", () => {
  it("pasa las fracciones de la lectura cruda a puntos de porcentaje", () => {
    const r = enPorcentaje({
      "Filler 1": { piedra: 0.696936, binder: 0.075282, arena: 0.227781 },
      "Filler 2": { piedra: 0.5958, binder: 0.079541, arena: 0.324659 },
    });
    expect(r["Filler 1"].piedra).toBeCloseTo(69.6936, 9);
    expect(r["Filler 1"].binder).toBeCloseTo(7.5282, 9);
    expect(r["Filler 1"].arena).toBeCloseTo(22.7781, 9);
    expect(r["Filler 2"].piedra).toBeCloseTo(59.58, 9);
    expect(r["Filler 2"].binder).toBeCloseTo(7.9541, 9);
    expect(r["Filler 2"].arena).toBeCloseTo(32.4659, 9);
  });

  it("devuelve los dos molinos y no pierde ninguno", () => {
    const r = enPorcentaje({
      "Filler 1": { piedra: 0.1, binder: 0.2, arena: 0.7 },
      "Filler 2": { piedra: 0.3, binder: 0.4, arena: 0.3 },
    });
    expect(Object.keys(r).sort()).toEqual(["Filler 1", "Filler 2"]);
  });
});

describe("ensayosIncompletos", () => {
  const ensayos = [
    { id: "a", molino: "Filler 1" as const, fecha: "2026-07-08" },
    { id: "b", molino: "Filler 2" as const, fecha: "2026-07-08" },
    { id: "c", molino: "Filler 1" as const, fecha: "2026-07-10" },
  ];
  const filas = (id: string, n: number) => Array.from({ length: n }, () => ({ ensayo_id: id }));

  it("no nombra a los que tienen sus doce", () => {
    expect(ensayosIncompletos(ensayos, [...filas("a", 12), ...filas("b", 12), ...filas("c", 12)])).toEqual([]);
  });

  it("nombra al que no tiene ninguno (el de cabecera sola) y al que tiene de menos, con cuántos tiene", () => {
    const r = ensayosIncompletos(ensayos, [...filas("a", 12), ...filas("b", 7)]);
    expect(r).toEqual([
      { id: "b", molino: "Filler 2", fecha: "2026-07-08", tiene: 7 },
      { id: "c", molino: "Filler 1", fecha: "2026-07-10", tiene: 0 },
    ]);
  });

  it("tampoco acepta de más", () => {
    expect(ensayosIncompletos(ensayos.slice(0, 1), filas("a", 13))).toHaveLength(1);
  });
});

describe("compararPromediosPorTamiz", () => {
  it("pone el promedio de la planilla (en %) al lado del nuestro y cuenta los tamices sin pesar", () => {
    const g: (number | string)[] = [...buenos];
    g[6] = ""; // #12 sin pesar en la primera fecha
    const gr = grilla({
      filler1: [
        { fecha: "8/7/2026", inicial: 100, gramos: g },
        { fecha: "9/7/2026", inicial: 100, gramos: buenos },
      ],
    });
    const l = leerElLayout(gr);
    if ("problema" in l) throw new Error(l.problema);
    const b = l.bloques[0];
    // El promedio de la planilla vive una columna a la derecha de «Malla»; ahí lo escribimos
    // tal como lo guarda Sheets: fracción, no porcentaje. La planilla cuenta lo sin pesar como cero.
    for (let i = 0; i < 12; i++) gr[b.filaPrimerTamiz - 1 + i][b.columnaResumen + 1] = ((buenos[i] + (i === 6 ? 0 : buenos[i])) / 2) / 100;
    const e = preparar(gr).aInsertar.filter((x) => x.molino === "Filler 1");
    const r = compararPromediosPorTamiz(e, gr, [b]);
    expect(r).toHaveLength(12);
    expect(r[0]).toMatchObject({ molino: "Filler 1", rotulo: '1"', sinPesar: 0 });
    expect(r[0].diferencia).toBeCloseTo(0, 6);
    // Nosotros promediamos sólo lo pesado (20), la planilla contó un cero (10): difieren y hay 1 sin pesar.
    expect(r[6].sinPesar).toBe(1);
    expect(r[6].nuestro).toBeCloseTo(20, 6);
    expect(r[6].planilla).toBeCloseTo(10, 6);
    expect(r[6].diferencia).toBeCloseTo(10, 6);
  });
});

describe("compararRetenidos", () => {
  const ens = (molino: "Filler 1" | "Filler 2", fecha: string, gramos: (number | null)[]) => ({
    molino,
    fecha,
    retenidos: gramos.map((g, i) => ({ abertura_mm: i + 1, retenido_g: g })),
  });

  it("cuenta todos los valores enviados y no encuentra diferencias si coinciden, incluido el null", () => {
    const enviados = [ens("Filler 1", "2026-01-01", [1.5, null, 3]), ens("Filler 2", "2026-01-01", [4, 5, 6])];
    const r = compararRetenidos(enviados, structuredClone(enviados));
    expect(r.comparados).toBe(6);
    expect(r.difieren).toEqual([]);
  });

  it("nombra el ensayo y la abertura de un tamiz fino que cambió, sin tolerancia", () => {
    const enviados = [ens("Filler 1", "2026-01-01", [1, 2, 3])];
    const base = [ens("Filler 1", "2026-01-01", [1, 2, 3.0000001])];
    expect(compararRetenidos(enviados, base).difieren).toEqual([
      { molino: "Filler 1", fecha: "2026-01-01", abertura_mm: 3, enviado: 3, leido: 3.0000001 },
    ]);
  });

  it("un valor que no volvió, o un null que pasó a número, es diferencia", () => {
    const enviados = [ens("Filler 1", "2026-01-01", [1, null]), ens("Filler 2", "2026-01-02", [7])];
    const base = [ens("Filler 1", "2026-01-01", [1, 0])];
    const r = compararRetenidos(enviados, base);
    expect(r.comparados).toBe(3);
    expect(r.difieren.map((d) => [d.molino, d.abertura_mm, d.leido])).toEqual([
      ["Filler 1", 2, 0],
      ["Filler 2", 1, "falta"],
    ]);
  });

  it("ignora lo que la base tiene de más", () => {
    const enviados = [ens("Filler 1", "2026-01-01", [1])];
    const base = [ens("Filler 1", "2026-01-01", [1]), ens("Filler 2", "2026-02-02", [9])];
    expect(compararRetenidos(enviados, base).difieren).toEqual([]);
  });
});

describe("ensayosQueLaPlanillaAporta", () => {
  const bloque = (molino: "Filler 1" | "Filler 2", n: number) =>
    ({ molino, fechas: Array.from({ length: n }, (_, i) => ({ iso: `2026-01-${String(i + 1).padStart(2, "0")}`, columna: i })) }) as never;
  const plan = (omitidos: Preparado["omitidos"], repetidas: Preparado["repetidas"] = []) =>
    ({ aInsertar: [], omitidos, repetidas, sumaRara: [], sinTamicesPesados: [] }) as unknown as Preparado;

  it("columnas de fecha menos lo que se dejó afuera, contando un bloque entero y cada vez de una repetida", () => {
    const bloques = [bloque("Filler 1", 10), bloque("Filler 2", 5)];
    const p = plan(
      [
        { molino: "Filler 2", fecha: null, motivo: "rótulos" },
        { molino: "Filler 1", fecha: "2026-01-03", motivo: "sin muestra" },
        { molino: "Filler 1", fecha: "2026-01-04", motivo: "repetida" },
      ],
      [{ molino: "Filler 1", fecha: "2026-01-04", veces: 2 }]
    );
    expect(ensayosQueLaPlanillaAporta(bloques, p)).toBe(10 - 1 - 2);
  });
});

describe("lineasParaDeshacer", () => {
  const todo = (l: string[]) => l.join("\n");

  it("sin ids y sin alta dudosa dice que ninguna alta terminó creando nada", () => {
    const t = todo(lineasParaDeshacer([], null));
    expect(t).toMatch(/ninguna/i);
    expect(t).not.toMatch(/delete/);
  });

  it("sin ids pero con un alta que no se sabe si llegó NO dice que no se escribió nada", () => {
    const t = todo(lineasParaDeshacer([], { molino: "Filler 1", fecha: "2026-01-03", motivo: "timeout" }));
    expect(t).not.toMatch(/no hay nada que deshacer/i);
    expect(t).toMatch(/Filler 1 2026-01-03/);
    expect(t).toMatch(/puede haber quedado/i);
    expect(t).toMatch(/ensayosIncompletos|a medio cargar/i);
  });

  it("con ids lista el delete, y si además hay un alta dudosa la nombra", () => {
    const t = todo(lineasParaDeshacer(["a", "b"], { molino: "Filler 2", fecha: "2026-02-02", motivo: "x" }));
    expect(t).toContain("where id in ('a', 'b')");
    expect(t).toMatch(/Filler 2 2026-02-02/);
  });
});

