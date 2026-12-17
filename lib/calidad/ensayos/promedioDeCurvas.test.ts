import { describe, expect, it } from "vitest";
import { curvaDeLaMuestra } from "./curva";
import { promediarCurvas } from "./promedioDeCurvas";

/** Una muestra de 100 g, con los gramos que quedaron en cada tamiz. */
function curva(retenidos: [number, number][]) {
  return curvaDeLaMuestra(
    { pesoMuestraG: 100, retenidos: retenidos.map(([malla, g]) => ({ malla, retenido_g: g })) },
    []
  );
}

describe("promediarCurvas", () => {
  it("promedia el acumulado malla por malla", () => {
    const p = promediarCurvas(
      [
        curva([
          [50, 10],
          [100, 20],
        ]),
        curva([
          [50, 20],
          [100, 20],
        ]),
      ],
      []
    );
    expect(p.puntos.map((x) => [x.malla, x.acumulado])).toEqual([
      [50, 15],
      [100, 35],
    ]);
    expect(p.puntos.map((x) => x.pasante)).toEqual([85, 65]);
  });

  /**
   * La propiedad que hace que esto no cambie nada en el caso normal: cuando
   * todas midieron lo mismo, promediar el acumulado y acumular el retenido
   * promedio dan idéntico, porque el promedio de sumas es la suma de promedios.
   */
  it("con todas midiendo lo mismo, el retenido es el promedio de los retenidos", () => {
    const p = promediarCurvas(
      [
        curva([
          [20, 4],
          [50, 10],
          [100, 30],
        ]),
        curva([
          [20, 8],
          [50, 20],
          [100, 10],
        ]),
      ],
      []
    );
    expect(p.puntos.map((x) => x.retenido)).toEqual([6, 15, 20]);
    expect(p.disparejas).toEqual([]);
  });

  /**
   * El caso medido: una muestra de 34 agrega una malla intermedia. Acumulando
   * el retenido promedio, su aporte se le suma a todas las demás y la curva
   * entera se corre —17,66 puntos en el Calcio 0-2 real—. Promediando el
   * acumulado, la malla rara sale de esa sola muestra y las otras no se tocan.
   */
  it("una malla que midió una sola no desplaza las que midieron todas", () => {
    const todas = curva([
      [20, 30],
      [50, 20],
    ]);
    const conExtra = curva([
      [18, 10],
      [20, 20],
      [50, 20],
    ]);

    const p = promediarCurvas([todas, todas, conExtra], []);
    const en = (malla: number) => p.puntos.find((x) => x.malla === malla);

    // #20: las tres miden 30 de acumulado, así que el promedio es 30.
    expect(en(20)?.acumulado).toBe(30);
    // #18: la única que la midió. Acumular el retenido promedio habría dado
    // 30 + 3,33 = 33,33 en la #20.
    expect(en(18)?.acumulado).toBe(10);
    expect(p.disparejas).toEqual([{ malla: 18, n: 1 }]);
  });

  it("dice sobre cuántas muestras se promedió cada malla", () => {
    const p = promediarCurvas(
      [
        curva([
          [50, 10],
          [100, 10],
        ]),
        curva([
          [50, 10],
          [100, 10],
          [325, 10],
        ]),
      ],
      []
    );
    expect(p.aporte).toEqual([
      { malla: 50, n: 2 },
      { malla: 100, n: 2 },
      { malla: 325, n: 1 },
    ]);
    expect(p.muestras).toBe(2);
  });

  /**
   * La misma regla que con una muestra sola: apagar un tamiz saca el punto y
   * **no** rehace los acumulados que siguen. El retenido de la #100 sigue
   * siendo lo que subió desde la #50, haya o no un punto dibujado ahí.
   */
  it("apagar un tamiz filtra el punto y no recalcula nada", () => {
    const dos = [
      curva([
        [20, 10],
        [50, 10],
        [100, 10],
      ]),
      curva([
        [20, 20],
        [50, 20],
        [100, 20],
      ]),
    ];
    const entera = promediarCurvas(dos, []);
    const sinLa50 = promediarCurvas(dos, [50]);

    expect(sinLa50.puntos.map((x) => x.malla)).toEqual([20, 100]);
    expect(sinLa50.puntos.map((x) => x.acumulado)).toEqual([15, 45]);
    // El retenido de la #100 no absorbió el de la #50 apagada.
    expect(sinLa50.puntos.at(-1)?.retenido).toBe(entera.puntos.at(-1)?.retenido);
    // Y las mallas siguen siendo las medidas: los chips no cambian.
    expect(sinLa50.mallas).toEqual([20, 50, 100]);
  });

  it("una sola curva se promedia a sí misma", () => {
    const sola = curva([
      [50, 10],
      [100, 30],
    ]);
    const p = promediarCurvas([sola], []);
    expect(p.puntos).toEqual(sola.puntos);
    expect(p.disparejas).toEqual([]);
  });

  it("sin curvas no inventa nada", () => {
    expect(promediarCurvas([], [])).toEqual({
      mallas: [],
      puntos: [],
      aporte: [],
      muestras: 0,
      disparejas: [],
    });
  });

  /**
   * Una muestra sin granulometría llega con cero puntos. No aporta a ninguna
   * malla, pero sí cuenta en `muestras`: si no, el promedio diría que se
   * calculó sobre menos de las que se eligieron.
   */
  it("una curva vacía no aporta mallas pero se cuenta", () => {
    const p = promediarCurvas([curva([[50, 10]]), curva([])], []);
    expect(p.puntos.map((x) => x.acumulado)).toEqual([10]);
    expect(p.muestras).toBe(2);
    expect(p.disparejas).toEqual([{ malla: 50, n: 1 }]);
  });
});
