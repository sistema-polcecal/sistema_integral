import type { Curva, PuntoDeLaCurva } from "./curva";

/**
 * La curva promedio de varias muestras del mismo producto.
 *
 * **Se promedia el acumulado, y el retenido sale de restar acumulados.** No al
 * revés, y esto no es una sutileza: es el único punto del archivo donde elegir
 * mal da un número bien distinto y sin ninguna marca.
 *
 * El acumulado de una malla es «cuánto quedó arriba de este tamiz», y eso
 * significa lo mismo haya tamizado la muestra cinco mallas o tres. El retenido
 * de una malla, en cambio, **depende de qué tamiz tenía encima**: si una
 * muestra no pasó por la #20, lo que esa #20 habría retenido se le suma a su
 * #50. Promediar retenidos entre muestras con juegos distintos suma dos veces
 * el mismo material.
 *
 * Medido contra la base el 17/12/2026, con el libro entero:
 *
 * - **Calcio 0-2**: 33 de sus 34 muestras tamizan `#6,7,10,12,20,50,100,200` y
 *   **una sola** agrega la `#18`. Promediando el acumulado, la #20 da
 *   **30,73 %**; acumulando el retenido promedio da **48,40 %**, y esos
 *   **17,66 puntos** de más se arrastran hasta la #200 (94,01 contra 76,35).
 *   Una muestra entre 34 corre la curva entera.
 * - **Filler 1**: 4 de 40 miden la `#325`, y ahí la diferencia es de 3,18
 *   puntos. **Filler 2**: 6 de 41, 3,83 puntos.
 *
 * Y cuando todas midieron lo mismo las dos cuentas **dan exactamente igual**
 * —el promedio de sumas es la suma de promedios—, que es el caso normal y está
 * fijado con un test. O sea: esto no cambia nada en el caso común y evita el
 * disparate en el raro.
 *
 * **Apagar un tamiz sigue sin recalcular nada.** Los retenidos del promedio se
 * calculan sobre el eje completo y recién después se filtran las apagadas,
 * igual que `curvaDeLaMuestra` hace con una muestra sola.
 *
 * **Cada malla dice sobre cuántas muestras se promedió.** En un grupo
 * disparejo la #325 puede salir de 4 muestras y la #200 de 40, y los dos
 * números quedarían dibujados en la misma línea con el mismo aspecto. El
 * `n` por malla es lo que deja ver eso; la pantalla lo nombra.
 */

export interface MallaDelPromedio {
  malla: number;
  /** Cuántas de las muestras del grupo midieron esta malla. */
  n: number;
}

export interface PromedioDeCurvas {
  /** La unión de las mallas que midió alguna, ascendente. */
  mallas: number[];
  /** El promedio, sin las apagadas. Es lo que se dibuja. */
  puntos: PuntoDeLaCurva[];
  /** Cuántas muestras aportaron a cada malla de la unión. */
  aporte: MallaDelPromedio[];
  /** Cuántas curvas entraron al promedio. */
  muestras: number;
  /**
   * Las mallas que no midieron todas, con su `n`. Vacío si el grupo es parejo.
   *
   * Es lo que la pantalla tiene que decir: un promedio disparejo es legítimo
   * —se calcula con lo que hay— pero sus puntos no pesan lo mismo, y en un
   * caso extremo el retenido de una malla puede salir negativo, porque entre
   * dos mallas cambió el conjunto de muestras que lo sostiene. No se recorta,
   * por lo mismo que el pasante negativo tampoco: verlo es lo que permite
   * corregirlo.
   */
  disparejas: MallaDelPromedio[];
}

function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}

export function promediarCurvas(curvas: Curva[], apagadas: number[]): PromedioDeCurvas {
  // Se promedia sobre las curvas completas: lo que una muestra midió no
  // depende de qué tamiz esté apagado en la pantalla.
  const medidas = curvas.map((c) => new Map(c.puntos.map((p) => [p.malla, p])));

  const union = new Set<number>();
  for (const m of medidas) for (const malla of m.keys()) union.add(malla);
  const mallas = [...union].sort((a, b) => a - b);

  const aporte: MallaDelPromedio[] = [];
  const acumuladoDe = new Map<number, number>();

  for (const malla of mallas) {
    const valores = medidas
      .map((m) => m.get(malla)?.acumulado)
      .filter((v): v is number => v !== undefined);
    aporte.push({ malla, n: valores.length });
    if (valores.length > 0) {
      acumuladoDe.set(malla, valores.reduce((a, b) => a + b, 0) / valores.length);
    }
  }

  const puntos: PuntoDeLaCurva[] = [];
  let anterior = 0;
  for (const malla of mallas) {
    const acumulado = acumuladoDe.get(malla);
    if (acumulado === undefined) continue;

    // El retenido es lo que el acumulado subió desde la malla de arriba. En un
    // grupo parejo esto da exactamente el promedio de los retenidos medidos.
    const retenido = acumulado - anterior;
    anterior = acumulado;

    if (apagadas.includes(malla)) continue;
    puntos.push({
      malla,
      retenido: redondear(retenido),
      acumulado: redondear(acumulado),
      pasante: redondear(100 - acumulado),
    });
  }

  return {
    mallas,
    puntos,
    aporte,
    muestras: curvas.length,
    disparejas: aporte.filter((a) => a.n < curvas.length),
  };
}
