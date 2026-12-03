/**
 * De los ensayos a las celdas: lo que el sistema escribe en la planilla de
 * alimentación. Puro: no toca la red, y por eso se prueba entero.
 *
 * **Todo va como valores, nunca como fórmulas.** La fórmula del promedio
 * ponderado de la planilla enumera las fechas a mano y ya le falta una en cada
 * bloque: una fórmula que hay que editar cada vez que entra una columna es
 * justo el defecto que este trabajo existe para sacar. El sistema recalcula y
 * redibuja los dos bloques enteros.
 *
 * **Los porcentajes se escriben como fracción** (`0,2291`, no `22,91`). Se midió
 * el 03/12/2026 leyendo con `UNFORMATTED_VALUE` las celdas que una fórmula de la
 * planilla ya había llenado: guardan `0.4508146…` y muestran «45,08%», porque
 * traen formato de porcentaje. Escribir `22,91` las mostraría como `2291%`. Lo
 * que devuelven `repartoDe` y `promedios` es un porcentaje de 0 a 100, así que
 * acá se divide por cien, en un solo lugar (`fraccion`).
 *
 * **Filas en base 1 y columnas en base 0**, como `escribirBloque()` y
 * `letraDeColumna()`. Nada va como texto que la planilla pueda reinterpretar
 * (`USER_ENTERED`): las fechas son serial y los números, números. Los rótulos
 * son constantes nuestras y no prosa de una persona, así que no necesitan
 * `textoParaLaCelda`.
 *
 * La columna A (rótulos y tamices) **no se toca**: ahí la planilla ya tiene
 * `Fecha:`, `Muestra inicial (g)` y los tamices, y los rectángulos arrancan en
 * la B.
 */
import { serialDelDia } from "@/lib/core/fechaDeSheets";
import { TAMICES } from "../tamices";
import { losSeis, promedioPonderado, promedioSimple } from "../promedios";
import { repartoDe } from "../reparto";
import type { Ensayo, Molino } from "../tipos";
import type { BloqueLeido, TablitaLeida } from "./leer";

export interface Rectangulo {
  /** En base 0. */
  columnaInicial: number;
  /** En base 1. */
  filaInicial: number;
  filas: (string | number)[][];
}

/** Los molinos, en el orden en que están apilados y en que van las columnas de la tablita. */
const MOLINOS: Molino[] = ["Filler 1", "Filler 2"];

/**
 * Los rótulos de la tablita, tal como los trae la planilla. Los rangos se leen
 * raro —«Arena (0 a 6mm)» contra «Binder (6 a 10mm)» y «Piedra (mayor a 12)»—
 * pero son las palabras que gerencia ya reconoce, decididas por el usuario el
 * 02/12/2026: no se emprolijan.
 */
const ROTULOS = {
  arena: "Arena (0 a 6mm)",
  binder: "Binder (6 a 10mm)",
  piedra: "Piedra (mayor a 12)",
} as const;

/** El par en blanco que separa el cuerpo de un bloque de su resumen. */
const COLUMNAS_DE_SEPARACION = 2;

/** Cuánto después del resumen arranca la tablita, que es donde ya está en la planilla. */
const COLUMNAS_HASTA_LA_TABLITA = 6;

/** La única conversión de escala: un porcentaje de 0 a 100 a la fracción que guarda la celda. */
const fraccion = (porcentaje: number): number => porcentaje / 100;

const enBlanco = (n: number): string[] => Array.from({ length: n }, () => "");

/**
 * Los bloques de la planilla —cuerpo y resumen de cada molino— y la tablita.
 *
 * Un molino sin ensayos **no se dibuja**: no hay nada que escribir y pisarlo con
 * vacíos borraría lo que la planilla tiene. Si ninguno tiene, no devuelve nada.
 *
 * Los dos resúmenes arrancan en la **misma columna**, `1 + 2 × (fechas del más
 * largo) + 2`, con un par de columnas en blanco antes: así crecer un molino no
 * desacomoda al otro, y el cuerpo del más corto se rellena hasta ahí.
 *
 * `bloques` es la planilla **tal como estaba**. Sirve para una sola cosa: si un
 * bloque se achicó (un ensayo borrado), el resumen viejo quedaba a la derecha de
 * donde cae el nuevo y sus celdas sobrevivirían junto a las nuevas sin que nada
 * dijera cuáles son de cuándo. Por eso el resumen se rellena con vacíos hasta el
 * borde que tenía —el ancho viejo lo trae `bloques` (`anchoResumen`, leído del
 * encabezado)—. `tablitaVieja` es lo mismo para la tablita de los seis números:
 * donde estaba y no queda cubierta, se blanquea.
 */
export function dibujarLaPlanilla(
  ensayos: Ensayo[],
  bloques: BloqueLeido[],
  tablitaVieja: TablitaLeida | null = null
): Rectangulo[] {
  const porMolino = MOLINOS.map((molino) => ({
    molino,
    bloque: bloques.find((b) => b.molino === molino),
    // Cronológico: la planilla los muestra de izquierda a derecha por fecha.
    ensayos: ensayos.filter((e) => e.molino === molino).sort((a, b) => a.fecha.localeCompare(b.fecha)),
  }));

  const aDibujar = porMolino.filter((m) => m.ensayos.length > 0 && m.bloque !== undefined);
  if (aDibujar.length === 0) return [];

  const columnaResumen = 1 + 2 * Math.max(...aDibujar.map((m) => m.ensayos.length)) + COLUMNAS_DE_SEPARACION;
  const rectangulos: Rectangulo[] = [];

  for (const { bloque, ensayos: delMolino } of aDibujar) {
    const { filaFecha } = bloque!;
    const repartos = delMolino.map(repartoDe);

    // Cuerpo: de la columna B hasta la anterior al resumen.
    const cuerpo: (string | number)[][] = [[], [], []];
    for (const e of delMolino) {
      // `serialDelDia` sólo devuelve null con una fecha mal formada, y un ensayo
      // con una así no debería haber llegado hasta acá: mejor un hueco visible
      // que un texto que la planilla reinterprete.
      cuerpo[0].push(serialDelDia(e.fecha) ?? "", "");
      cuerpo[1].push(e.muestra_inicial_g, "");
      cuerpo[2].push("Retenido (g)", "Retenido (%)");
    }
    TAMICES.forEach((t, k) => {
      const fila: (string | number)[] = [];
      delMolino.forEach((e, i) => {
        // «No se pesó» llega vacío y «pesó cero» llega 0: confundirlos
        // corrompe todos los promedios.
        const gramos = e.retenidos.find((r) => r.abertura_mm === t.abertura_mm)?.retenido_g ?? null;
        const porcentaje = repartos[i].porTamiz[k].porcentaje;
        fila.push(gramos === null ? "" : gramos, porcentaje === null ? "" : fraccion(porcentaje));
      });
      cuerpo.push(fila);
    });
    const anchoDelCuerpo = columnaResumen - 1;
    for (const fila of cuerpo) fila.push(...enBlanco(anchoDelCuerpo - fila.length));
    rectangulos.push({ columnaInicial: 1, filaInicial: filaFecha, filas: cuerpo });

    // Resumen, rellenado hasta el borde del que había si el bloque se achicó.
    const simple = promedioSimple(delMolino);
    const ponderado = promedioPonderado(delMolino);
    const resumen: (string | number)[][] = [
      ["", "Promedio", "Promedio"],
      ["", "Simple", "Ponderado"],
      ["Malla (mm)", "Retenido (%)", "Retenido (%)"],
      // Un tamiz que ningún ensayo pesó va vacío y no cero: el cero afirmaría una medición.
      ...TAMICES.map((t, k): (string | number)[] => [
        t.abertura_mm,
        simple[k].porcentaje === null ? "" : fraccion(simple[k].porcentaje),
        ponderado[k].porcentaje === null ? "" : fraccion(ponderado[k].porcentaje),
      ]),
    ];
    // El ancho nuevo es el de lo que se escribe; el viejo, el que se leyó. Nada
    // de la geometría de la planilla está escrito acá.
    const anchoNuevo = resumen[0].length;
    const bordeViejo = bloque!.columnaResumen + bloque!.anchoResumen - 1;
    const relleno = Math.max(0, bordeViejo - (columnaResumen + anchoNuevo - 1));
    rectangulos.push({
      columnaInicial: columnaResumen,
      filaInicial: filaFecha,
      filas: resumen.map((fila) => [...fila, ...enBlanco(relleno)]),
    });
  }

  // La tablita con los seis números, a la altura del primer bloque. Un molino
  // sin ensayos deja su columna en blanco y no en cero: seis ceros se leerían
  // como una planilla vacía.
  const seis = new Map(aDibujar.map((m) => [m.molino, losSeis(m.ensayos)]));
  const celdaDe = (molino: Molino, balde: keyof typeof ROTULOS): string | number => {
    const s = seis.get(molino);
    return s === undefined ? "" : fraccion(s[balde]);
  };
  rectangulos.push({
    columnaInicial: columnaResumen + COLUMNAS_HASTA_LA_TABLITA,
    filaInicial: aDibujar[0].bloque!.filaFecha,
    filas: [
      ["Tamaño aproximado", ...MOLINOS],
      ...(Object.keys(ROTULOS) as (keyof typeof ROTULOS)[]).map((balde) => [
        ROTULOS[balde],
        ...MOLINOS.map((m) => celdaDe(m, balde)),
      ]),
    ],
  });

  // La tablita de antes, si quedó en otro lado, se blanquea. Cada ensayo nuevo
  // la empuja dos columnas a la derecha y la copia vieja sobreviviría a la
  // izquierda: `leerLosSeisDeLaPlanilla` la encuentra por su rótulo en la columna
  // que sea, así que podría leer los seis números de antes y no los nuevos. Sólo
  // se blanquea lo que ningún otro rectángulo cubre: pisar con vacíos una celda
  // que otro escribe depende del orden en que se escriban, y eso no se declara.
  if (tablitaVieja !== null) {
    const cubierta = (fila: number, columna: number) =>
      rectangulos.some(
        (r) =>
          fila >= r.filaInicial &&
          fila < r.filaInicial + r.filas.length &&
          columna >= r.columnaInicial &&
          columna < r.columnaInicial + r.filas[0].length
      );
    for (let fila = tablitaVieja.fila; fila < tablitaVieja.fila + tablitaVieja.alto; fila++) {
      let tramo: number | null = null;
      for (let columna = tablitaVieja.columna; columna <= tablitaVieja.columna + tablitaVieja.ancho; columna++) {
        const libre = columna < tablitaVieja.columna + tablitaVieja.ancho && !cubierta(fila, columna);
        if (libre && tramo === null) tramo = columna;
        if (!libre && tramo !== null) {
          rectangulos.push({ columnaInicial: tramo, filaInicial: fila, filas: [enBlanco(columna - tramo)] });
          tramo = null;
        }
      }
    }
  }

  return rectangulos;
}
