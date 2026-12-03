/**
 * Dónde está cada cosa en la planilla de alimentación, derivado de lo que la
 * planilla trae y no de lo que alguien recuerda de ella.
 *
 * **Ninguna posición se escribe en código**: ni el ancho de un bloque, ni la
 * columna del resumen, ni cuántas fechas hay. Lo único escrito son los doce
 * tamices, que son objetos físicos (`TAMICES`). No es una preferencia estética
 * sino el defecto que dio origen a este trabajo: un script de medición tenía
 * los anchos a mano (`hasta: 28` y `hasta: 26`), correctos el día que se
 * escribió. Cuando alguien cargó un ensayo por molino la planilla creció dos
 * columnas y el script siguió informando los anchos viejos **sin decir nada**,
 * salteándose justo el ensayo más nuevo.
 *
 * La planilla son dos bloques apilados, uno por molino. Cada uno es una grilla
 * de tamices hacia abajo y fechas hacia la derecha, con dos columnas por fecha
 * (gramos, después porcentaje) y un resumen a la derecha de la última.
 *
 * **Las filas van en base 1 y las columnas en base 0**, que es lo que esperan
 * `escribirBloque()` y `letraDeColumna()`. No es un detalle: `letraDeColumna`
 * es 0-based y el 21/10/2026 un script le pasó un `6` creyendo que era la F,
 * escribió en la G y dejó seis OT diciendo «EQUIPO: Planta filler 1». La grilla
 * en sí es un arreglo común, así que la fila `n` está en `grilla[n - 1]`.
 *
 * Una grilla que no se puede leer **es un problema y no un bloque vacío**: una
 * planilla que está recalculando devuelve celdas vacías, y eso es
 * indistinguible de una sin datos. Tomarlo por buena es leer cero ensayos y,
 * peor, dejar que el sistema piense que la planilla no tiene nada que importar.
 */
import { fechaDeSheets } from "@/lib/core/fechaDeSheets";
import { letraDeColumna } from "@/lib/core/columnaDeSheets";
import { TAMICES } from "../tamices";
import type { Ensayo, Molino } from "../tipos";

export interface BloqueLeido {
  molino: Molino;
  /** La fila del renglón `Fecha:`, en base 1. */
  filaFecha: number;
  /** La fila del primer tamiz, en base 1. */
  filaPrimerTamiz: number;
  /** Cada fecha con la columna de sus gramos (base 0); el porcentaje va en la siguiente. */
  fechas: { iso: string; columna: number }[];
  /**
   * La columna donde arranca el resumen, en base 0: la del encabezado `Malla`.
   * Puede haber columnas en blanco entre la última fecha y ella.
   */
  columnaResumen: number;
  /**
   * Cuántas columnas tiene el resumen, contadas desde `columnaResumen` mientras
   * el renglón de encabezados (el de `Malla (mm)`) siga trayendo algo. Se lee y
   * no se escribe: es lo que dice hasta dónde llegan las celdas viejas que una
   * redibujada tiene que cubrir.
   */
  anchoResumen: number;
}

/**
 * Dónde está la tablita `Tamaño aproximado` hoy: fila en base 1, columna en base
 * 0. Hace falta para borrarla cuando se corre de lugar —cada ensayo nuevo la
 * empuja dos columnas a la derecha—, porque este mismo lector la encuentra **por
 * su rótulo, en la columna que esté**: una copia vieja a la izquierda es una
 * coincidencia perfecta y se leerían los seis números de antes.
 */
export interface TablitaLeida {
  fila: number;
  columna: number;
  ancho: number;
  alto: number;
}

/** Los molinos, en el orden en que están apilados. Son los dos de `Molino`. */
const MOLINOS: Molino[] = ["Filler 1", "Filler 2"];

/** De `Fecha:` al primer tamiz: la muestra inicial y el rótulo de las columnas. */
const FILAS_ENTRE_FECHA_Y_TAMIZ = 3;

const celda = (grilla: unknown[][], fila: number, columna: number): unknown =>
  (grilla[fila - 1] as unknown[] | undefined)?.[columna];

/**
 * Un número de la planilla. Un texto con coma es es-AR (`1.234,5`); sin coma
 * se lee tal cual, porque `200.41` es doscientos y no veinte mil.
 */
function numeroDeCelda(valor: unknown): number | null {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  const t = String(valor ?? "").trim();
  if (t === "") return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

const hayAlgo = (valor: unknown): boolean => String(valor ?? "").trim() !== "";

/**
 * La tablita por su rótulo, con el ancho de su renglón de encabezados y el alto
 * de los renglones con rótulo debajo. La fila de suma que la planilla trae al
 * final no lleva rótulo, así que no entra: no es nuestra para borrarla.
 */
function leerLaTablita(grilla: unknown[][]): TablitaLeida | null {
  for (let f = 1; f <= grilla.length; f++) {
    const renglon = (grilla[f - 1] as unknown[] | undefined) ?? [];
    const c = renglon.findIndex((v) => String(v ?? "").trim().toLowerCase() === "tamaño aproximado");
    if (c === -1) continue;

    let ancho = 0;
    while (hayAlgo(renglon[c + ancho])) ancho++;
    let alto = 1;
    while (hayAlgo(celda(grilla, f + alto, c))) alto++;
    return { fila: f, columna: c, ancho, alto };
  }
  return null;
}

export function leerElLayout(
  grilla: unknown[][]
): { bloques: BloqueLeido[]; tablita: TablitaLeida | null } | { problema: string } {
  const bloques: BloqueLeido[] = [];

  for (const molino of MOLINOS) {
    const indice = grilla.findIndex((fila) => String(fila?.[0] ?? "").trim() === molino);
    if (indice === -1) {
      return {
        problema:
          `No encontré el bloque de ${molino} en la planilla. Si se está recalculando, ` +
          `volvé a intentar en unos minutos; si no, alguien le cambió el nombre al molino.`,
      };
    }

    const filaFecha = indice + 2; // la siguiente a la del nombre, en base 1
    const fechas: BloqueLeido["fechas"] = [];
    // De a dos columnas, mientras el renglón siga trayendo una fecha. La
    // primera que no lo sea —`Promedio`, un vacío o basura— cierra el bloque.
    let columna = 1;
    for (;;) {
      const iso = fechaDeSheets(celda(grilla, filaFecha, columna));
      if (iso === null) break;
      fechas.push({ iso, columna });
      columna += 2;
    }

    // Cortar en la primera celda que no es fecha encuentra dónde terminan las
    // fechas, pero no distingue «terminaron» de «hay un hueco en el medio y
    // siguen más a la derecha». Lo segundo truncaría el bloque en silencio, y
    // una redibujada pisaría columnas con ensayos de verdad sin que el freno
    // los viera. Por eso se mira el resto del renglón: si todavía hay una
    // fecha, es la planilla la que está mal y lo tiene que ver una persona.
    const renglon = (grilla[filaFecha - 1] as unknown[] | undefined) ?? [];
    for (let c = columna + 1; c < renglon.length; c++) {
      const suelta = fechaDeSheets(renglon[c]);
      if (suelta !== null) {
        return {
          problema:
            `En el bloque de ${molino}, la fila de fechas se corta en la columna ${letraDeColumna(columna)} ` +
            `pero hay otra fecha (${suelta}) más a la derecha, en la ${letraDeColumna(c)}. ` +
            `Alguien tiene que revisar la planilla —una columna insertada o una fecha borrada—; ` +
            `volver a intentar no lo arregla. No se importa ni se escribe nada hasta entonces.`,
        };
      }
    }

    if (fechas.length === 0) {
      return {
        problema:
          `El bloque de ${molino} no trajo ninguna fecha: la planilla está recalculando ` +
          `o cambió de forma. No se importa nada hasta que vuelva a traerlas.`,
      };
    }

    const filaPrimerTamiz = filaFecha + FILAS_ENTRE_FECHA_Y_TAMIZ;

    // El resumen no arranca necesariamente pegado a la última fecha: lo que el
    // sistema dibuja deja un par de columnas en blanco antes. Se lo busca por su
    // rótulo —`Malla (mm)`, en el renglón de encabezados que está justo encima
    // del primer tamiz— a partir de donde terminan las fechas, y ahí arranca.
    // Es el mismo criterio de todo este archivo (encontrar por rótulo y no por
    // posición) y obliga a que lo que dibujar escribe se pueda leer: ver
    // `ida-y-vuelta.test.ts`.
    const encabezados = (grilla[filaPrimerTamiz - 2] as unknown[] | undefined) ?? [];
    let columnaResumen = -1;
    for (let c = columna; c < encabezados.length; c++) {
      if (String(encabezados[c] ?? "").trim().toLowerCase().startsWith("malla")) {
        columnaResumen = c;
        break;
      }
    }
    if (columnaResumen === -1) {
      return {
        problema:
          `En el bloque de ${molino} no encontré el encabezado del resumen (Malla) a la derecha de las fechas, ` +
          `desde la columna ${letraDeColumna(columna)}. Sin él no se sabe hasta dónde llegan las celdas viejas, ` +
          `y redibujar dejaría restos. Si la planilla se está recalculando, volvé a intentar; ` +
          `si no, alguien tiene que revisarla.`,
      };
    }
    let anchoResumen = 0;
    while (hayAlgo(encabezados[columnaResumen + anchoResumen])) anchoResumen++;

    bloques.push({
      molino,
      filaFecha,
      filaPrimerTamiz,
      fechas,
      columnaResumen,
      anchoResumen,
    });
  }

  return { bloques, tablita: leerLaTablita(grilla) };
}

/**
 * Los ensayos que trae la planilla, con los doce gramos de cada fecha y `null`
 * donde la celda está vacía (que es «no se pesó», no cero).
 *
 * Una fecha sin muestra inicial legible **no entra**: sin ella no hay
 * porcentaje que calcular y inventarla (un cero) sería afirmar un dato que
 * nadie midió. Sigue figurando en `bloques`, así que `loQueLaPlanillaTieneDeMas`
 * no la pierde de vista.
 */
export function ensayosDeLaGrilla(grilla: unknown[][], bloques: BloqueLeido[]): Ensayo[] {
  const ensayos: Ensayo[] = [];

  for (const bloque of bloques) {
    for (const { iso, columna } of bloque.fechas) {
      const inicial = numeroDeCelda(celda(grilla, bloque.filaFecha + 1, columna));
      if (inicial === null) continue;

      ensayos.push({
        id: `planilla-${bloque.molino}-${iso}`,
        molino: bloque.molino,
        fecha: iso,
        muestra_inicial_g: inicial,
        observaciones: null,
        retenidos: TAMICES.map((tamiz, i) => ({
          abertura_mm: tamiz.abertura_mm,
          retenido_g: numeroDeCelda(celda(grilla, bloque.filaPrimerTamiz + i, columna)),
        })),
      });
    }
  }

  return ensayos;
}

/**
 * Los seis números que la planilla mostraba en su tablita `Tamaño aproximado`:
 * piedra, binder y arena de cada molino. Es lo único que gerencia lee, y por eso
 * es contra lo que se ata la cuenta del sistema: el esperado sale de las celdas
 * y no de una cuenta nuestra, que sería circular.
 *
 * La tablita se encuentra **por su rótulo y en la columna que esté**, igual que
 * todo lo demás de este archivo: se corre cada vez que la planilla crece, y una
 * letra escrita acá sería el mismo defecto de siempre. Los renglones se
 * reconocen por la primera palabra (`Piedra`, `Binder`, `Arena`) y no por el
 * paréntesis que trae el rango, que alguien puede retocar.
 *
 * Que falte algo es un problema y no un cero: seis ceros se leerían como una
 * planilla vacía.
 */
export function leerLosSeisDeLaPlanilla(
  grilla: unknown[][]
): Record<Molino, { piedra: number; binder: number; arena: number }> | { problema: string } {
  const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

  let filaRotulo = -1;
  let columnaRotulo = -1;
  grilla.some((fila, f) => {
    const c = (fila ?? []).findIndex((v) => norm(v) === "tamaño aproximado");
    if (c === -1) return false;
    filaRotulo = f + 1;
    columnaRotulo = c;
    return true;
  });
  if (filaRotulo === -1) {
    return { problema: "No encontré la tablita «Tamaño aproximado» en la planilla." };
  }

  const renglonDeMolinos = (grilla[filaRotulo - 1] as unknown[]) ?? [];
  const resultado = {} as Record<Molino, { piedra: number; binder: number; arena: number }>;

  for (const molino of MOLINOS) {
    const columna = renglonDeMolinos.findIndex((v, c) => c > columnaRotulo && norm(v) === norm(molino));
    if (columna === -1) {
      return { problema: `La tablita «Tamaño aproximado» no trae la columna de ${molino}.` };
    }

    const valores: Partial<Record<"piedra" | "binder" | "arena", number>> = {};
    // Unos pocos renglones debajo del rótulo: lo que hay más abajo ya no es la tablita.
    for (let f = filaRotulo + 1; f <= filaRotulo + 6; f++) {
      const palabra = norm(celda(grilla, f, columnaRotulo)).split(/[\s(]/)[0];
      if (palabra !== "piedra" && palabra !== "binder" && palabra !== "arena") continue;
      const n = numeroDeCelda(String(celda(grilla, f, columna) ?? "").replace("%", ""));
      if (n === null) {
        return { problema: `En la tablita, ${palabra} de ${molino} no es un número legible.` };
      }
      valores[palabra] = n;
    }

    if (valores.piedra === undefined || valores.binder === undefined || valores.arena === undefined) {
      return { problema: `A la tablita le falta algún renglón de piedra, binder o arena (${molino}).` };
    }
    resultado[molino] = { piedra: valores.piedra, binder: valores.binder, arena: valores.arena };
  }

  return resultado;
}

/**
 * Las fechas que la planilla tiene y el sistema no, que son las que una
 * redibujada **borraría**. Es el freno: antes de pisar la planilla hay que
 * poder decir qué se perdería.
 *
 * Lo contrario no sobra: que el sistema tenga una fecha que la planilla no es
 * un ensayo nuevo, y lo que se va a escribir.
 */
export function loQueLaPlanillaTieneDeMas(
  bloques: BloqueLeido[],
  ensayos: Ensayo[]
): { molino: Molino; fecha: string }[] {
  const delSistema = new Set(ensayos.map((e) => `${e.molino}|${e.fecha}`));
  const sobran: { molino: Molino; fecha: string }[] = [];

  for (const bloque of bloques) {
    for (const { iso } of bloque.fechas) {
      if (!delSistema.has(`${bloque.molino}|${iso}`)) sobran.push({ molino: bloque.molino, fecha: iso });
    }
  }

  return sobran;
}
