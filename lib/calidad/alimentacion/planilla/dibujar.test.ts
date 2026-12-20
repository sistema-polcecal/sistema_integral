import { describe, expect, it } from "vitest";
import { serialDelDia } from "@/lib/core/fechaDeSheets";
import { TAMICES } from "../tamices";
import { losSeis, promedioPonderado, promedioSimple } from "../promedios";
import type { Ensayo, Molino } from "../tipos";
import type { BloqueLeido } from "./leer";
import { dibujarLaPlanilla, type Rectangulo } from "./dibujar";

/** Un ensayo de 200 g donde cada tamiz retiene los gramos que se digan (por omisión, 10). */
function ensayo(molino: Molino, fecha: string, gramos: (number | null)[] = TAMICES.map(() => 10)): Ensayo {
  return {
    id: `${molino}-${fecha}`,
    molino,
    fecha,
    muestra_inicial_g: 200,
    observaciones: null,
    retenidos: TAMICES.map((t, i) => ({ abertura_mm: t.abertura_mm, retenido_g: gramos[i] ?? null })),
  };
}

/** `n` ensayos de un molino, en días consecutivos de julio. */
function ensayos(molino: Molino, n: number): Ensayo[] {
  return Array.from({ length: n }, (_, i) => ensayo(molino, `2026-07-${String(8 + i).padStart(2, "0")}`));
}

/** Un bloque tal como lo leería `leerElLayout`: gramos en 1, 3, 5…; el resumen pegado a la última fecha. */
function bloque(molino: Molino, filaFecha: number, nFechas: number): BloqueLeido {
  return {
    molino,
    filaFecha,
    filaPrimerTamiz: filaFecha + 3,
    fechas: Array.from({ length: nFechas }, (_, i) => ({ iso: `2026-07-${String(8 + i).padStart(2, "0")}`, columna: 1 + 2 * i })),
    columnaResumen: 1 + 2 * nFechas,
    anchoResumen: 3,
  };
}

/** Todas las celdas que escriben los rectángulos. Dos rectángulos que pisan la misma celda es un defecto: gana el que se escriba último. */
function celdasDe(rs: Rectangulo[]): Map<string, string | number> {
  const celdas = new Map<string, string | number>();
  for (const r of rs) {
    r.filas.forEach((fila, i) =>
      fila.forEach((valor, j) => {
        const clave = `${r.filaInicial + i},${r.columnaInicial + j}`;
        if (celdas.has(clave)) throw new Error(`La celda ${clave} está en dos rectángulos`);
        celdas.set(clave, valor);
      })
    );
  }
  return celdas;
}

const BLOQUES_DE_HOY = [bloque("Filler 1", 4, 15), bloque("Filler 2", 22, 14)];

/** El cuerpo de un molino (fechas y gramos), que arranca en la columna 1 para no tocar los rótulos de la A. */
const cuerpoDe = (rs: Rectangulo[], filaFecha: number) =>
  rs.find((r) => r.filaInicial === filaFecha && r.columnaInicial === 1)!;

/** El resumen de un molino: el que está en esa fila y no es el cuerpo ni la tablita. */
const resumenDe = (rs: Rectangulo[], filaFecha: number, columna: number) =>
  rs.find((r) => r.filaInicial === filaFecha && r.columnaInicial === columna)!;

describe("dibujarLaPlanilla", () => {
  it("los dos resúmenes arrancan en la misma columna, 1 + 2 × 15 + 2", () => {
    const rs = dibujarLaPlanilla([...ensayos("Filler 1", 15), ...ensayos("Filler 2", 14)], BLOQUES_DE_HOY);
    const columna = 1 + 2 * 15 + 2;
    expect(resumenDe(rs, 4, columna)).toBeDefined();
    expect(resumenDe(rs, 22, columna)).toBeDefined();
    expect(resumenDe(rs, 4, columna).columnaInicial).toBe(resumenDe(rs, 22, columna).columnaInicial);
  });

  it("el molino más corto queda con un par de columnas en blanco antes del resumen", () => {
    const rs = dibujarLaPlanilla([...ensayos("Filler 1", 15), ...ensayos("Filler 2", 14)], BLOQUES_DE_HOY);
    const corto = cuerpoDe(rs, 22);
    // El cuerpo llega justo hasta la columna anterior al resumen.
    expect(corto.columnaInicial + corto.filas[0].length).toBe(1 + 2 * 15 + 2);
    for (const fila of corto.filas) {
      expect(fila.slice(-2)).toEqual(["", ""]);
    }
    // Y las catorce fechas son las únicas celdas con algo en el renglón de fechas.
    expect(corto.filas[0].filter((c) => c !== "")).toHaveLength(14);
  });

  it("las fechas van en orden y como serial, no como texto", () => {
    const desordenados = [ensayo("Filler 1", "2026-07-10"), ensayo("Filler 1", "2026-07-08"), ensayo("Filler 1", "2026-07-09")];
    const rs = dibujarLaPlanilla(desordenados, [bloque("Filler 1", 4, 3)]);
    const fechas = cuerpoDe(rs, 4).filas[0];
    expect(typeof fechas[0]).toBe("number");
    expect(fechas[0]).toBe(serialDelDia("2026-07-08"));
    expect(fechas[2]).toBe(serialDelDia("2026-07-09"));
    expect(fechas[4]).toBe(serialDelDia("2026-07-10"));
    // La celda del porcentaje de cada fecha queda sin nada.
    expect(fechas[1]).toBe("");
  });

  it("un tamiz sin pesar va vacío y un cero va cero", () => {
    const gramos: (number | null)[] = TAMICES.map(() => 10);
    gramos[1] = 0; // pesó cero
    gramos[2] = null; // nadie lo pesó
    const rs = dibujarLaPlanilla([ensayo("Filler 1", "2026-07-08", gramos)], [bloque("Filler 1", 4, 1)]);
    const filas = cuerpoDe(rs, 4).filas;
    const primerTamiz = 3; // fecha, muestra inicial, rótulos
    const gramosYPorcentaje = (i: number) => filas[primerTamiz + i].slice(0, 2);
    expect(gramosYPorcentaje(1)).toEqual([0, 0]);
    expect(gramosYPorcentaje(2)).toEqual(["", ""]);
    expect(gramosYPorcentaje(0)).toEqual([10, 10 / 200]);
  });

  it("el porcentaje se escribe calculado y como fracción, nunca una fórmula", () => {
    const rs = dibujarLaPlanilla([...ensayos("Filler 1", 2), ...ensayos("Filler 2", 2)], [bloque("Filler 1", 4, 2), bloque("Filler 2", 22, 2)]);
    const celdas = rs.flatMap((r) => r.filas.flat());
    expect(celdas.length).toBeGreaterThan(0);
    for (const c of celdas) {
      if (typeof c === "string") expect(c.startsWith("=")).toBe(false);
    }
    // Medido en la planilla real el 03/12/2026: sus celdas de porcentaje guardan
    // 0,4508 y muestran «45,08%». 10 g de una muestra de 200 son 5 %, o sea 0,05.
    const filas = cuerpoDe(rs, 4).filas;
    expect(filas[3][1]).toBe(0.05);
    // El mismo criterio en el resumen: el promedio simple de un 5 % constante.
    const resumen = resumenDe(rs, 4, 1 + 2 * 2 + 2);
    expect(resumen.filas[3][1]).toBeCloseTo(0.05, 12);
    expect(resumen.filas[3][2]).toBeCloseTo(0.05, 12);
  });

  it("rellena hasta el ancho anterior cuando el bloque se achica", () => {
    // Antes eran cuatro fechas y el resumen estaba en la columna 9 (hasta la 11).
    // Ahora son dos y el resumen cae en la 7: la 10 y la 11 serían un resto viejo.
    const rs = dibujarLaPlanilla(ensayos("Filler 1", 2), [bloque("Filler 1", 4, 4)]);
    const resumen = resumenDe(rs, 4, 1 + 2 * 2 + 2);
    const bordeViejo = 9 + 2; // última columna que tenía algo
    expect(resumen.columnaInicial + resumen.filas[0].length - 1).toBe(bordeViejo);
    for (const fila of resumen.filas) {
      expect(fila.slice(-2)).toEqual(["", ""]);
    }
    // Y la parte que sí es resumen sigue adelante: la columna de mallas lleva números.
    expect(resumen.filas[3][0]).toBe(TAMICES[0].abertura_mm);
  });

  it("el relleno del resumen no pisa la tablita cuando el bloque se achica mucho", () => {
    // Cinco fechas en la planilla y dos ensayos en el sistema: el resumen nuevo
    // cae en la 7, su relleno llega hasta la 13 —el borde del resumen viejo— y
    // la tablita nueva arranca justo en la 13, en las mismas filas 4 a 7. Sin
    // recortar, ese relleno borra la columna de rótulos de la tablita recién
    // escrita y `leerLosSeisDeLaPlanilla` deja de encontrarla.
    const rs = dibujarLaPlanilla(ensayos("Filler 1", 2), [bloque("Filler 1", 4, 5)]);
    const celdas = celdasDe(rs); // tira si dos rectángulos escriben la misma celda
    expect(celdas.get("4,13")).toBe("Tamaño aproximado");
    expect(celdas.get("5,13")).toBe("Arena (0 a 6mm)");
    // Debajo de la tablita no hay nada que proteger, así que ahí el relleno sigue.
    expect(celdas.get("8,13")).toBe("");
    // Y lo que el resumen nuevo sí escribe no se tocó.
    expect(celdas.get("7,7")).toBe(TAMICES[0].abertura_mm);
  });

  it("el pedazo de puros vacíos que tapa el `Malla` viejo queda marcado, y sólo esa fila", () => {
    // Ocho fechas en la planilla y dos ensayos: el resumen nuevo cae en la 7, su
    // relleno llega hasta la 19 —el borde del viejo— y la tablita nueva se le
    // cruza en la 13 a la 15, filas 4 a 7. El corte deja entonces un pedazo a la
    // derecha, de la 16 a la 19, que es de puros vacíos y tapa el `Malla (mm)`
    // viejo, el de la 17. Quien escriba tiene que ponerlo DESPUÉS del pedazo que
    // trae el `Malla` nuevo: al revés, un corte en el medio deja la planilla sin
    // ningún `Malla` y la redibujada siguiente ya no puede leerla.
    // No se pasa por `celdasDe`: con Filler 2 sin ensayos, la tablita deja su
    // tercera columna vacía y el relleno que pasa de largo la solapa ahí. Son
    // dos vacíos sobre la misma celda, que no cambia nada —lo que `sinPisarse`
    // impide es un vacío sobre contenido—.
    const rs = dibujarLaPlanilla(ensayos("Filler 1", 2), [bloque("Filler 1", 4, 8)]);

    const tapa = (r: Rectangulo, fila: number, columna: number) =>
      fila >= r.filaInicial &&
      fila < r.filaInicial + r.filas.length &&
      columna >= r.columnaInicial &&
      columna < r.columnaInicial + r.filas[0].length;

    const sobreElViejo = rs.filter((r) => tapa(r, 6, 17));
    expect(sobreElViejo).toHaveLength(1);
    expect(sobreElViejo[0].filas.flat().every((v) => v === "")).toBe(true);
    expect(sobreElViejo[0].sacaUnAnclaVieja).toBe(true);

    // Y el que pone el `Malla` nuevo no está marcado: es contenido, no sobrante.
    const elNuevo = rs.filter((r) => tapa(r, 6, 7));
    expect(elNuevo).toHaveLength(1);
    expect(elNuevo[0].filas[6 - elNuevo[0].filaInicial][7 - elNuevo[0].columnaInicial]).toBe("Malla (mm)");
    expect(elNuevo[0].sacaUnAnclaVieja).toBeUndefined();
  });

  it("el corte por filas: sólo la del `Malla` viejo se marca y las demás del mismo pedazo quedan sin marcar", () => {
    // Mismo escenario que el anterior. El pedazo de vacíos de la 16 a la 19 abarca
    // las filas 4 a 18: tapa fechas viejas (fila 4), la muestra inicial (5), el
    // `Malla` viejo (6) y el primer tamiz (7). Sólo la 6 puede ir al final; las
    // demás hay que sacarlas TEMPRANO, porque una fecha suelta a la derecha hace
    // que el lector se niegue igual que si faltara el ancla. Si todo el pedazo
    // se marcara, las fechas viejas viajarían al final con el ancla.
    const rs = dibujarLaPlanilla(ensayos("Filler 1", 2), [bloque("Filler 1", 4, 8)]);

    const marcados = rs.filter((r) => r.sacaUnAnclaVieja === true);
    expect(marcados).toHaveLength(1);
    expect(marcados[0].filaInicial).toBe(6);
    expect(marcados[0].filas).toHaveLength(1);
    expect(marcados[0].columnaInicial).toBeLessThanOrEqual(17);
    expect(marcados[0].columnaInicial + marcados[0].filas[0].length).toBeGreaterThan(17);

    // El corte sólo existe donde la tablita nueva parte el resumen, o sea en las
    // filas 4 a 7; de la 8 para abajo el relleno va en el mismo rectángulo que el
    // contenido y no hay nada que separar. Las demás filas de esa franja, en la
    // columna 17, son vacíos y NO están marcados.
    const cubre = (r: Rectangulo, fila: number, columna: number) =>
      fila >= r.filaInicial &&
      fila < r.filaInicial + r.filas.length &&
      columna >= r.columnaInicial &&
      columna < r.columnaInicial + r.filas[0].length;
    for (const fila of [4, 5, 7]) {
      const duenos = rs.filter((r) => cubre(r, fila, 17));
      expect(duenos, `la fila ${fila}`).toHaveLength(1);
      expect(duenos[0].filas.flat().every((v) => v === ""), `la fila ${fila} es de vacíos`).toBe(true);
      expect(duenos[0].sacaUnAnclaVieja, `la fila ${fila} no se marca`).toBeUndefined();
    }
  });

  it("todas las filas de un rectángulo tienen el mismo largo", () => {
    const rs = dibujarLaPlanilla(ensayos("Filler 1", 2), [bloque("Filler 1", 4, 4)]);
    for (const r of rs) {
      expect(new Set(r.filas.map((f) => f.length)).size).toBe(1);
    }
  });

  it("la tablita lleva los seis y los rótulos viejos de la planilla", () => {
    const f1 = ensayos("Filler 1", 3);
    const f2 = [ensayo("Filler 2", "2026-07-08", TAMICES.map((_, i) => (i < 4 ? 20 : 5)))];
    const rs = dibujarLaPlanilla([...f1, ...f2], [bloque("Filler 1", 4, 3), bloque("Filler 2", 22, 1)]);
    const tablita = rs.find((r) => r.filas.some((f) => f[0] === "Arena (0 a 6mm)"))!;
    expect(tablita).toBeDefined();
    expect(tablita.filaInicial).toBe(4);
    expect(tablita.filas.map((f) => f[0])).toEqual(["Tamaño aproximado", "Arena (0 a 6mm)", "Binder (6 a 10mm)", "Piedra (mayor a 12)"]);
    expect(tablita.filas[0]).toEqual(["Tamaño aproximado", "Filler 1", "Filler 2"]);

    const seisF1 = losSeis(f1);
    const seisF2 = losSeis(f2);
    // Fracciones, como las demás celdas de porcentaje.
    expect(tablita.filas[1][1]).toBeCloseTo(seisF1.arena / 100, 12);
    expect(tablita.filas[2][1]).toBeCloseTo(seisF1.binder / 100, 12);
    expect(tablita.filas[3][1]).toBeCloseTo(seisF1.piedra / 100, 12);
    expect(tablita.filas[1][2]).toBeCloseTo(seisF2.arena / 100, 12);
    expect(tablita.filas[2][2]).toBeCloseTo(seisF2.binder / 100, 12);
    expect(tablita.filas[3][2]).toBeCloseTo(seisF2.piedra / 100, 12);
  });

  it("el resumen lleva el promedio simple y el ponderado de cada tamiz", () => {
    const todos = [
      ensayo("Filler 1", "2026-07-08", TAMICES.map(() => 10)),
      { ...ensayo("Filler 1", "2026-07-09", TAMICES.map(() => 30)), muestra_inicial_g: 300 },
    ];
    const rs = dibujarLaPlanilla(todos, [bloque("Filler 1", 4, 2)]);
    const resumen = resumenDe(rs, 4, 1 + 2 * 2 + 2);
    const simple = promedioSimple(todos);
    const ponderado = promedioPonderado(todos);
    TAMICES.forEach((t, i) => {
      const fila = resumen.filas[3 + i];
      expect(fila[0]).toBe(t.abertura_mm);
      expect(fila[1]).toBeCloseTo((simple[i].porcentaje as number) / 100, 12);
      expect(fila[2]).toBeCloseTo((ponderado[i].porcentaje as number) / 100, 12);
    });
    // Que los dos no sean el mismo número es lo que hace que la prueba mida algo.
    expect(simple[0].porcentaje as number).not.toBeCloseTo(ponderado[0].porcentaje as number, 6);
  });

  describe("la tablita vieja", () => {
    // Dos ensayos en Filler 1: el cuerpo ocupa las columnas 1 a 6, el resumen la
    // 7 a la 9 y la tablita nueva la 13 a la 15, filas 4 a 7.
    const f1 = ensayos("Filler 1", 2);
    const bloques = [bloque("Filler 1", 4, 2)];

    it("una copia que quedó en el hueco que abre el layout nuevo se blanquea", () => {
      // Es lo que pasa en cuanto entra un ensayo: la tablita se corre y la vieja
      // quedaría a su izquierda, y el lector la encuentra por su rótulo.
      const vieja = { fila: 4, columna: 10, ancho: 3, alto: 4 };
      const celdas = celdasDe(dibujarLaPlanilla(f1, bloques, vieja));
      for (let f = 4; f <= 7; f++) {
        for (let c = 10; c <= 12; c++) expect(celdas.get(`${f},${c}`)).toBe("");
      }
      // Y la nueva sigue en su sitio.
      expect(celdas.get("4,13")).toBe("Tamaño aproximado");
    });

    it("lo que la copia vieja compartía con el resumen nuevo no se pisa con vacíos", () => {
      const vieja = { fila: 4, columna: 8, ancho: 3, alto: 4 }; // columnas 8 a 10
      const celdas = celdasDe(dibujarLaPlanilla(f1, bloques, vieja));
      // La 8 y la 9 son del resumen nuevo (la malla del primer tamiz y su par); la 10 es de nadie.
      expect(celdas.get("7,7")).toBe(TAMICES[0].abertura_mm);
      expect(celdas.get("7,8")).not.toBe("");
      expect(celdas.get("7,9")).not.toBe("");
      expect(celdas.get("4,10")).toBe("");
    });

    it("sin copia vieja, o con la copia en su lugar, no agrega rectángulos", () => {
      const sin = dibujarLaPlanilla(f1, bloques);
      const enSuLugar = dibujarLaPlanilla(f1, bloques, { fila: 4, columna: 13, ancho: 3, alto: 4 });
      expect(enSuLugar).toEqual(sin);
      expect(dibujarLaPlanilla(f1, bloques, null)).toEqual(sin);
    });
  });

  it("el relleno del resumen sale del ancho leído y no de uno escrito", () => {
    // Un resumen viejo de cuatro columnas en vez de tres: el relleno tiene que
    // llegar a su borde. Con un ancho escrito a mano quedaría una columna fantasma.
    const viejo = { ...bloque("Filler 1", 4, 4), anchoResumen: 4 };
    const resumen = resumenDe(dibujarLaPlanilla(ensayos("Filler 1", 2), [viejo]), 4, 7);
    expect(resumen.columnaInicial + resumen.filas[0].length - 1).toBe(9 + 4 - 1);
  });

  it("un tamiz que ninguna fecha pesó va vacío en el resumen y no cero", () => {
    const gramos: (number | null)[] = TAMICES.map(() => 10);
    gramos[5] = null;
    const sinPesar = [ensayo("Filler 1", "2026-07-08", gramos), ensayo("Filler 1", "2026-07-09", gramos)];
    expect(promedioSimple(sinPesar)[5].porcentaje).toBeNull();
    const resumen = resumenDe(dibujarLaPlanilla(sinPesar, [bloque("Filler 1", 4, 2)]), 4, 7);
    expect(resumen.filas[3 + 5]).toEqual([TAMICES[5].abertura_mm, "", ""]);
    // Y el de al lado, que sí se pesó, lleva su número.
    expect(resumen.filas[3 + 4][1]).toBe(0.05);
  });

  it("sin ensayos de un molino no dibuja ese bloque", () => {
    const rs = dibujarLaPlanilla(ensayos("Filler 2", 3), BLOQUES_DE_HOY);
    expect(rs.some((r) => r.filaInicial === 4 && r.columnaInicial === 1)).toBe(false);
    expect(cuerpoDe(rs, 22)).toBeDefined();
    expect(resumenDe(rs, 22, 1 + 2 * 3 + 2)).toBeDefined();
    // La tablita sí sale, con la columna del molino ausente en blanco.
    const tablita = rs.find((r) => r.filas[0][0] === "Tamaño aproximado")!;
    expect(tablita.filas[1][1]).toBe("");
    expect(typeof tablita.filas[1][2]).toBe("number");
  });

  it("sin ensayos de ningún molino no dibuja nada", () => {
    expect(dibujarLaPlanilla([], BLOQUES_DE_HOY)).toEqual([]);
  });
});
