/**
 * Lo que se encontró al hacer el trabajo, para mostrarlo en la ficha de la OT.
 *
 * ── POR QUÉ EXISTE ──────────────────────────────────────────────────────────
 *
 * El texto de «Qué se hizo y qué se encontró» —el del modal de registrar el
 * trabajo— se guardaba bien en los dos lados y **no se veía en ninguno de los
 * dos del sistema**: queda en `mantenimientos_ejecuciones.observations` y en la
 * columna W de la planilla, pero `/mantenimiento/ordenes` nunca leyó esa tabla.
 * Medido el 22/12/2026 sobre la planilla de producción: de las 52 filas con algo
 * escrito en OBSERVACIONES, **32 venían de acá** y la ficha de su orden no las
 * mostraba. La persona que las escribía las veía en la planilla y no en el
 * sistema, que fue justamente cómo se reportó.
 *
 * Es la gemela de `cierre_justificacion`, que comparte esa misma columna W y sí
 * se muestra: las dos son texto que alguien escribió sobre una orden y que
 * después nadie encuentra. La diferencia es que aquélla tiene columna en
 * `ordenes_trabajo` y ésta cuelga de otra tabla.
 *
 * ── POR QUÉ ES UNA FUNCIÓN Y NO UN `.map()` EN LA PANTALLA ──────────────────
 *
 * Porque **cuál se muestra primero es una decisión que se rompe sin ruido**. La
 * columna W lleva una sola observación —cada registro la reescribe entera—, así
 * que la primera de esta lista es la que alguien va a comparar contra la
 * planilla. Si el orden depende de cómo PostgREST devuelva las filas, a veces
 * coincide y a veces no, y nada falla: sólo queda una pantalla que a ratos
 * contradice a la planilla, que es la clase de divergencia que no se detecta
 * mirando.
 */

import { fechaEnArgentina } from "@/lib/core/fechas";

/** Lo que hace falta de una ejecución. El resto de sus columnas no importa acá. */
export interface EjecucionConObservacion {
  observations?: string | null;
  /** `timestamptz`, así que puede llegar con hora y zona, o en null. */
  executed_at?: string | null;
}

/** Una observación lista para dibujar. */
export interface LoEncontrado {
  texto: string;
  /**
   * El día en que se registró, como "YYYY-MM-DD" **en Argentina**. En null si
   * la ejecución no tiene fecha o si lo que trae no es una.
   */
  cuando: string | null;
}

/** Una fecha `date` pelada, sin hora: "2026-12-18". */
const PELADA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * El día que hay que mostrar, de un `executed_at`.
 *
 * Son dos casos y tratarlos igual da un día de menos, que es el error más
 * repetido de este repo:
 *
 *   · **Con hora** —lo normal: el modal guarda medianoche de Argentina, o sea
 *     `03:00Z`— se convierte al día de Argentina. Recortar los diez primeros
 *     caracteres acierta mientras la hora UTC sea mayor que 03:00 y se rompe en
 *     silencio con la primera que no lo sea.
 *   · **Pelada** no se toca. `new Date("2026-12-18")` es medianoche **UTC**,
 *     que acá son las 21:00 del 17: pasarla por `Date` la atrasaría un día,
 *     que es exactamente lo que `fechaDeLaOT` evita no usando `Date`.
 */
function elDia(valor: string | null | undefined): string | null {
  const v = String(valor ?? "").trim();
  if (!v) return null;
  if (PELADA.test(v)) return v;
  const t = Date.parse(v);
  // Lo que no es una fecha queda en null: un día inventado se lee igual que uno
  // medido, y acá al lado hay un texto que alguien escribió de verdad.
  return Number.isNaN(t) ? null : fechaEnArgentina(new Date(t));
}

/**
 * Cuándo se registró, como número, para poder ordenar.
 *
 * `Date.parse` y no comparar textos: `executed_at` es `timestamptz` y llega
 * «2026-12-18T03:00:00+00:00», mientras que una fecha suelta llega
 * «2026-12-14». Como texto el segundo queda menor que el primero del mismo día,
 * y dos registros del mismo día saldrían en cualquier orden.
 *
 * Sin fecha —o con una que no se puede leer— devuelve `-Infinity`, que la manda
 * al final: una ejecución sin `executed_at` no se puede ubicar entre las otras,
 * y perderla sería peor que mostrarla última.
 */
function cuandoFue(e: EjecucionConObservacion): number {
  const t = Date.parse(String(e.executed_at ?? ""));
  return Number.isNaN(t) ? -Infinity : t;
}

/**
 * Las observaciones de una orden, la más reciente primero.
 *
 * Sólo las que tienen texto: de las 171 ejecuciones de una OT medidas el
 * 22/12/2026, 134 no tienen ninguna —registrar el trabajo no obliga a
 * escribirla— y un bloque vacío en la ficha sería peor que no mostrarlo.
 *
 * Acepta `null` y `undefined` porque un embebido de PostgREST sobre una orden
 * sin ejecuciones puede llegar como cualquiera de los dos, y pedirle a la
 * pantalla que lo distinga es poner la misma guarda en cada lugar que llame.
 */
export function loQueSeEncontro(
  ejecuciones: readonly EjecucionConObservacion[] | null | undefined,
): LoEncontrado[] {
  if (!ejecuciones) return [];

  return ejecuciones
    .filter((e) => String(e.observations ?? "").trim())
    // Copia antes de ordenar: `filter` ya la devuelve, pero dejarlo dicho
    // evita que alguien saque el filtro y ordene el arreglo de quien llama.
    .slice()
    // El `sort` de JS es estable desde ES2019, así que dos del mismo día
    // conservan el orden en que vinieron en vez de alternarse entre cargas.
    .sort((a, b) => cuandoFue(b) - cuandoFue(a))
    .map((e) => ({
      texto: String(e.observations).trim(),
      cuando: elDia(e.executed_at),
    }));
}
