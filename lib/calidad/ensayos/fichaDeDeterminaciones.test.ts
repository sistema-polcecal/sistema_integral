import { describe, expect, it } from "vitest";
import { fichaDelProducto, porMateriaPrima } from "./fichaDeDeterminaciones";
import { estadisticaDe, type MuestraResuelta } from "./indicadores";
import type { Limite } from "./types";

function muestra(p: Partial<MuestraResuelta>): MuestraResuelta {
  return {
    fecha: "2026-11-02",
    producto_id: "f1",
    materia_prima: null,
    humedad: null,
    pesoVolumetrico: null,
    calUtilVial: null,
    fuera: false,
    retenidos: [],
    ...p,
  };
}

function limite(p: Partial<Limite>): Limite {
  return {
    id: "l1",
    producto_id: "f1",
    determinacion: "humedad",
    malla: null,
    minimo: null,
    maximo: null,
    ...p,
  } as Limite;
}

describe("estadisticaDe · el desvío", () => {
  it("es el muestral, con n−1", () => {
    // Promedio 4; desvíos 2, 0, 2 → 8/2 = 4 → raíz 2. Con n daría 1,63.
    expect(estadisticaDe([2, 4, 6]).desvio).toBe(2);
  });

  /**
   * Un cero diría «las tres muestras dieron lo mismo», que es un hecho sobre
   * el proceso. Con una sola no se sabe nada de la dispersión.
   */
  it("es null con menos de dos valores, no cero", () => {
    expect(estadisticaDe([7]).desvio).toBeNull();
    expect(estadisticaDe([]).desvio).toBeNull();
    expect(estadisticaDe([7, 7]).desvio).toBe(0);
  });

  it("no cuenta los null, igual que el promedio", () => {
    expect(estadisticaDe([2, null, 4, undefined, 6])).toEqual(
      estadisticaDe([2, 4, 6])
    );
  });
});

describe("fichaDelProducto", () => {
  const MUESTRAS = [
    muestra({ humedad: 0.5, retenidos: [{ malla: 200, retenido: 20, acumulado: 25 }] }),
    muestra({ humedad: 1.5, retenidos: [{ malla: 200, retenido: 30, acumulado: 35 }] }),
    muestra({ producto_id: "otro", humedad: 99 }),
  ];

  it("trae un renglón por determinación medida, y ninguno de las que no", () => {
    const ficha = fichaDelProducto(MUESTRAS, [], "f1");
    expect(ficha.renglones.map((r) => r.clave)).toEqual([
      "humedad",
      "retenido:200",
      "acumulado:200",
    ]);
    expect(ficha.muestras).toBe(2);
  });

  it("promedia sólo las del producto", () => {
    const ficha = fichaDelProducto(MUESTRAS, [], "f1");
    expect(ficha.renglones[0].estadistica.promedio).toBe(1);
    expect(ficha.renglones[0].estadistica.n).toBe(2);
  });

  /**
   * La distinción que sostiene la tabla entera: sin límite cargado no se puede
   * decir que estuvo adentro. Medido el 17/12/2026, 85 de los 93 pares con
   * dato están así.
   */
  it("sin límite los eventos son null y no cero", () => {
    const ficha = fichaDelProducto(MUESTRAS, [], "f1");
    expect(ficha.renglones.every((r) => r.eventos === null)).toBe(true);
    expect(ficha.conLimite).toBe(0);
    expect(ficha.eventos).toBe(0);
  });

  it("con límite cuenta los eventos, y cero quiere decir que estuvieron adentro", () => {
    const ficha = fichaDelProducto(MUESTRAS, [limite({ maximo: 1 })], "f1");
    const humedad = ficha.renglones.find((r) => r.clave === "humedad");
    expect(humedad?.eventos).toBe(1);
    expect(ficha.conLimite).toBe(1);

    const holgado = fichaDelProducto(MUESTRAS, [limite({ maximo: 9 })], "f1");
    expect(holgado.renglones.find((r) => r.clave === "humedad")?.eventos).toBe(0);
  });

  /**
   * Una muestra puede romper dos límites, y entonces son dos eventos en dos
   * renglones. La cuenta de muestras con algún desvío es otra pregunta, y la
   * contesta el resumen por producto.
   */
  it("cuenta eventos y no muestras", () => {
    const ficha = fichaDelProducto(
      [muestra({ humedad: 9, retenidos: [{ malla: 200, retenido: 9, acumulado: 99 }] })],
      [
        limite({ id: "a", maximo: 1 }),
        limite({ id: "b", determinacion: "acumulado", malla: 200, maximo: 50 }),
      ],
      "f1"
    );
    expect(ficha.eventos).toBe(2);
  });

  it("ordena las mallas y pone el retenido antes que su acumulado", () => {
    const ficha = fichaDelProducto(
      [
        muestra({
          retenidos: [
            { malla: 200, retenido: 1, acumulado: 2 },
            { malla: 20, retenido: 3, acumulado: 3 },
          ],
        }),
      ],
      [],
      "f1"
    );
    expect(ficha.renglones.map((r) => r.clave)).toEqual([
      "retenido:20",
      "acumulado:20",
      "retenido:200",
      "acumulado:200",
    ]);
  });

  /** Ofrecer la #6 en Filler 1 porque la midió un Calcio llena la tabla de vacíos. */
  it("sólo usa las mallas de ese producto", () => {
    const ficha = fichaDelProducto(
      [
        muestra({ retenidos: [{ malla: 200, retenido: 1, acumulado: 2 }] }),
        muestra({ producto_id: "calcio", retenidos: [{ malla: 6, retenido: 1, acumulado: 1 }] }),
      ],
      [],
      "f1"
    );
    expect(ficha.renglones.some((r) => r.malla === 6)).toBe(false);
  });
});

describe("porMateriaPrima", () => {
  const F1 = [
    muestra({ materia_prima: "Dolomita", humedad: 1 }),
    muestra({ materia_prima: "Dolomita", humedad: 3 }),
    muestra({ materia_prima: "Chocolata", humedad: 10 }),
    muestra({ materia_prima: null, humedad: 20 }),
    muestra({ producto_id: "otro", materia_prima: "Dolomita", humedad: 99 }),
  ];

  it("agrupa por material y promedia cada grupo", () => {
    const grupos = porMateriaPrima(F1, "f1", "humedad", null);
    expect(grupos.map((g) => [g.materia, g.muestras, g.estadistica.promedio])).toEqual([
      ["Chocolata", 1, 10],
      ["Dolomita", 2, 2],
      [null, 1, 20],
    ]);
  });

  /** Son 31 de las 40 muestras de Filler 1: esconderlas sería esconder la mayoría. */
  it("las que no dicen de cuál salió son un grupo más, y va último", () => {
    expect(porMateriaPrima(F1, "f1", "humedad", null).at(-1)?.materia).toBeNull();
  });

  it("un producto sin materias declaradas da un solo grupo", () => {
    expect(porMateriaPrima(F1, "otro", "humedad", null)).toHaveLength(1);
  });

  it("también corta por una malla", () => {
    const grupos = porMateriaPrima(
      [
        muestra({ materia_prima: "Caliza", retenidos: [{ malla: 200, retenido: 1, acumulado: 4 }] }),
        muestra({ materia_prima: "Caliza", retenidos: [{ malla: 200, retenido: 1, acumulado: 6 }] }),
      ],
      "f1",
      "acumulado",
      200
    );
    expect(grupos[0].estadistica.promedio).toBe(5);
  });
});
