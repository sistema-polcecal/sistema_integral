/**
 * La lógica de la importación de una sola vez de los ensayos de alimentación
 * (`scripts/importar-alimentacion.mts`). Vive acá y no en el script para poder
 * probarla: el script es lo único que toca la planilla y la base, y esas dos
 * puntas no se prueban.
 *
 * Tres cosas que no se deducen del código:
 *
 * - **Los rótulos de la columna A se comprueban y no se usan.** `ensayosDeLaGrilla`
 *   asigna los doce tamices por posición (la fila `n` del bloque es el tamiz
 *   `n` de `TAMICES`). Eso es correcto sólo si la columna A dice lo que se
 *   espera; si alguien reordena dos filas, cada abertura recibiría los gramos de
 *   otra, sin un solo error. En la planilla real cuatro rótulos (`7/8`, `5/8`,
 *   `1/2`, `3/8`) están guardados como fecha: con la lectura formateada llegan
 *   como el texto que se ve, y con la cruda como un serial de cinco cifras. Si
 *   llega un serial, **no se lo decodifica ni se adivina**: ese bloque no entra
 *   y se dice por qué. Un ensayo con las aperturas mal puestas es peor que uno
 *   salteado.
 * - **Una fecha repetida no entra ninguna de las dos veces.** `unique (molino,
 *   fecha)` admite una sola, y elegir cuál es decidir qué medición vale.
 * - **El control no es una tolerancia ajustable.** `compararLosSeis` usa 0,05 —
 *   lo que la planilla redondea— y no se toca para que pase.
 */
import { TAMICES } from "./tamices";
import { losSeis, promedioSimple } from "./promedios";
import { ensayosDeLaGrilla } from "./planilla/leer";
import type { BloqueLeido } from "./planilla/leer";
import type { Ensayo, Molino } from "./tipos";

/** Cómo dice la columna A de la planilla cada tamiz, en el orden de `TAMICES`. */
export const ROTULOS_DE_LA_COLUMNA_A: readonly string[] = [
  "1", "7/8", "5/8", "1/2", "3/8", "4", "12", "20", "50", "100", "200", "325",
];

/** Lo que la planilla redondea: más de eso entre las dos cuentas es una lectura mal hecha. */
export const TOLERANCIA_DE_LOS_SEIS = 0.05;

const celda = (grilla: unknown[][], fila: number, columna: number): unknown =>
  (grilla[fila - 1] as unknown[] | undefined)?.[columna];

/**
 * `null` si los doce rótulos de la columna A del bloque son los esperados, en
 * ese orden; si no, qué fila no coincide y qué dice.
 */
export function problemaDeRotulos(grilla: unknown[][], bloque: BloqueLeido): string | null {
  const malos: string[] = [];
  ROTULOS_DE_LA_COLUMNA_A.forEach((esperado, i) => {
    const fila = bloque.filaPrimerTamiz + i;
    const hay = String(celda(grilla, fila, 0) ?? "").trim();
    if (hay !== esperado) {
      malos.push(`fila ${fila}: dice «${hay}» y debería decir «${esperado}» (${TAMICES[i].rotulo})`);
    }
  });
  if (malos.length === 0) return null;
  return (
    `En el bloque de ${bloque.molino} los rótulos de tamiz de la columna A no son los esperados: ` +
    malos.join("; ") +
    `. Un número de cinco cifras es un rótulo que Google leyó como fecha; no se adivina.`
  );
}

export interface Omitido {
  molino: Molino;
  /** `null` cuando lo omitido es el bloque entero. */
  fecha: string | null;
  motivo: string;
}

export interface SumaRara {
  molino: Molino;
  fecha: string;
  inicial: number;
  suma: number;
  /** Lo que falta para la muestra inicial, en % de ella: el pasante del último tamiz. */
  pasantePorciento: number;
}

export interface Preparado {
  aInsertar: Ensayo[];
  omitidos: Omitido[];
  repetidas: { molino: Molino; fecha: string; veces: number }[];
  /** Entran igual: lo que pesa más que la muestra, o deja un pasante muy grande. Es para mirar. */
  sumaRara: SumaRara[];
  /** Entran igual: ningún tamiz pesado. */
  sinTamicesPesados: { molino: Molino; fecha: string }[];
}

/** Más pasante que esto, o menos que cero, se informa. Sólo informa: nada se saltea por esto. */
const PASANTE_MAXIMO_NORMAL = 10;

/**
 * Qué entraría a la base, y qué se deja afuera con su motivo. No decide nada que
 * no se pueda explicar: todo lo que sale del conjunto figura en `omitidos`.
 */
export function prepararLaImportacion(grilla: unknown[][], bloques: BloqueLeido[]): Preparado {
  const omitidos: Omitido[] = [];

  const sanos: BloqueLeido[] = [];
  for (const b of bloques) {
    const problema = problemaDeRotulos(grilla, b);
    if (problema) omitidos.push({ molino: b.molino, fecha: null, motivo: `Rótulo dudoso: ${problema}` });
    else sanos.push(b);
  }

  const leidos = ensayosDeLaGrilla(grilla, sanos);
  const leidasKey = new Set(leidos.map((e) => `${e.molino}|${e.fecha}`));

  // Las fechas con columna pero sin muestra inicial legible: `ensayosDeLaGrilla` las deja afuera sin decirlo.
  for (const b of sanos) {
    for (const { iso } of b.fechas) {
      if (!leidasKey.has(`${b.molino}|${iso}`)) {
        omitidos.push({
          molino: b.molino,
          fecha: iso,
          motivo: "Sin muestra inicial legible: sin ella no hay porcentaje que calcular.",
        });
      }
    }
  }

  const cuenta = new Map<string, number>();
  for (const e of leidos) cuenta.set(`${e.molino}|${e.fecha}`, (cuenta.get(`${e.molino}|${e.fecha}`) ?? 0) + 1);

  const repetidas: Preparado["repetidas"] = [];
  const sumaRara: SumaRara[] = [];
  const sinTamicesPesados: Preparado["sinTamicesPesados"] = [];
  const aInsertar: Ensayo[] = [];

  for (const [clave, veces] of cuenta) {
    if (veces > 1) {
      const [molino, fecha] = clave.split("|") as [Molino, string];
      repetidas.push({ molino, fecha, veces });
      omitidos.push({
        molino,
        fecha,
        motivo: `Fecha repetida ${veces} veces en el bloque: no entra ninguna, decide una persona cuál vale.`,
      });
    }
  }

  for (const e of leidos) {
    if ((cuenta.get(`${e.molino}|${e.fecha}`) ?? 0) > 1) continue;

    if (!(e.muestra_inicial_g > 0)) {
      omitidos.push({ molino: e.molino, fecha: e.fecha, motivo: "La muestra inicial no es mayor que cero." });
      continue;
    }
    if (e.retenidos.some((r) => r.retenido_g !== null && r.retenido_g < 0)) {
      omitidos.push({ molino: e.molino, fecha: e.fecha, motivo: "Tiene un retenido negativo: es un error de carga." });
      continue;
    }

    const pesados = e.retenidos.filter((r) => r.retenido_g !== null);
    if (pesados.length === 0) sinTamicesPesados.push({ molino: e.molino, fecha: e.fecha });

    const suma = pesados.reduce((a, r) => a + (r.retenido_g ?? 0), 0);
    const pasantePorciento = ((e.muestra_inicial_g - suma) / e.muestra_inicial_g) * 100;
    if (pasantePorciento < 0 || pasantePorciento > PASANTE_MAXIMO_NORMAL) {
      sumaRara.push({ molino: e.molino, fecha: e.fecha, inicial: e.muestra_inicial_g, suma, pasantePorciento });
    }

    aInsertar.push(e);
  }

  return { aInsertar, omitidos, repetidas, sumaRara, sinTamicesPesados };
}

/** Cuántos retenidos tiene que tener un ensayo entero: uno por tamiz. */
export const RETENIDOS_POR_ENSAYO = TAMICES.length;

/**
 * Los ensayos de la base que no tienen sus doce retenidos. Es lo que deja una
 * importación interrumpida entre sus dos inserts (o un rollback que falló): un
 * ensayo de cabecera sola que, en la corrida siguiente, figuraría como «ya
 * está» y nadie lo vería nunca. Un ensayo así se informa; no se repara solo.
 */
export function ensayosIncompletos(
  ensayos: { id: string; molino: Molino; fecha: string }[],
  retenidos: { ensayo_id: string }[]
): { id: string; molino: Molino; fecha: string; tiene: number }[] {
  const cuenta = new Map<string, number>();
  for (const r of retenidos) cuenta.set(r.ensayo_id, (cuenta.get(r.ensayo_id) ?? 0) + 1);
  return ensayos
    .map((e) => ({ ...e, tiene: cuenta.get(e.id) ?? 0 }))
    .filter((e) => e.tiene !== RETENIDOS_POR_ENSAYO);
}

/**
 * Cuántos ensayos tendría que traer la planilla, contados desde sus columnas de
 * fecha y no desde `aInsertar`: es la cuenta independiente contra la que se
 * controla el plan. Una columna de fecha es un ensayo salvo que figure en
 * `omitidos` (un bloque entero pierde todas las suyas; una fecha repetida, las
 * `veces` que aparece). Si el plan perdió un ensayo sin decirlo, esta cuenta y
 * `aInsertar.length` dejan de coincidir.
 */
export function ensayosQueLaPlanillaAporta(bloques: Pick<BloqueLeido, "molino" | "fechas">[], plan: Preparado): number {
  let columnas = 0;
  for (const b of bloques) columnas += b.fechas.length;
  const repetidas = new Map(plan.repetidas.map((r) => [`${r.molino}|${r.fecha}`, r.veces]));
  let perdidas = 0;
  for (const o of plan.omitidos) {
    if (o.fecha === null) perdidas += bloques.find((b) => b.molino === o.molino)?.fechas.length ?? 0;
    else perdidas += repetidas.get(`${o.molino}|${o.fecha}`) ?? 1;
  }
  return columnas - perdidas;
}

/**
 * Lo que `deshacer()` del script imprime. `dudoso` es el alta que se mandó y de
 * la que no volvió respuesta: si el servidor ya había confirmado cuando se cortó
 * la conexión, el ensayo existe y su id nunca llegó acá. Por eso «no tengo ids»
 * y «no se escribió nada» son dos frases distintas, y sólo la primera es siempre cierta.
 */
export function lineasParaDeshacer(
  creados: string[],
  dudoso: { molino: Molino; fecha: string; motivo: string } | null
): string[] {
  const lineas: string[] = [];
  if (creados.length > 0) {
    lineas.push("\nPara deshacer todo lo que cargó esta corrida (el cascade se lleva los retenidos):");
    lineas.push(`  delete from public.calidad_alimentacion_ensayos where id in (${creados.map((i) => `'${i}'`).join(", ")});`);
  }
  if (dudoso) {
    lineas.push(
      `\nOJO: el alta de ${dudoso.molino} ${dudoso.fecha} no devolvió respuesta (${dudoso.motivo}). ` +
        "Puede haber quedado creada en la base aunque no tenga su id para listarla, y sin sus retenidos."
    );
    lineas.push("Cómo encontrarla: volver a correr el script (en seco alcanza): el control de ensayos a medio cargar la nombra con su delete.");
    lineas.push(
      `  O mirarla ya: select id, cargado_en from public.calidad_alimentacion_ensayos where molino = '${dudoso.molino}' and fecha = '${dudoso.fecha}';`
    );
  }
  if (creados.length === 0 && !dudoso) {
    lineas.push("\nNinguna alta de esta corrida terminó creando un ensayo (todas devolvieron respuesta): no hay ids que listar ni nada que deshacer.");
  }
  return lineas;
}

export interface FilaDePromedio {
  molino: Molino;
  rotulo: string;
  /** Promedio simple nuestro, en %, sin contar los tamices sin pesar. */
  nuestro: number;
  /** El que la planilla trae en su columna de promedio, en %. */
  planilla: number;
  diferencia: number;
  /** En cuántos ensayos de este molino ese tamiz no se pesó. */
  sinPesar: number;
}

/**
 * Tamiz por tamiz, el promedio de la planilla contra el nuestro. **No es una
 * compuerta**: la planilla promedia con `AVERAGE` sobre las celdas de
 * porcentaje, y una celda de gramos vacía da `=g/muestra` = 0 y entra como cero,
 * mientras `promedioSimple` deja afuera lo que no se pesó. Las dos cuentas
 * difieren legítimamente en un tamiz con `sinPesar > 0`. Existe porque los
 * seis números sólo miran piedra y binder: la arena es el complemento a cien, y
 * por eso una diferencia entre los siete tamices finos no se ve en ellos.
 */
export function compararPromediosPorTamiz(
  ensayos: Ensayo[],
  grilla: unknown[][],
  bloques: BloqueLeido[]
): FilaDePromedio[] {
  const filas: FilaDePromedio[] = [];
  for (const b of bloques) {
    const delMolino = ensayos.filter((e) => e.molino === b.molino);
    const nuestros = promedioSimple(delMolino);
    TAMICES.forEach((t, i) => {
      const valor = celda(grilla, b.filaPrimerTamiz + i, b.columnaResumen + 1);
      const planilla = Number(valor) * 100;
      const nuestro = nuestros[i].porcentaje ?? NaN;
      filas.push({
        molino: b.molino,
        rotulo: t.rotulo,
        nuestro,
        planilla,
        diferencia: Math.abs(nuestro - planilla),
        sinPesar: delMolino.filter((e) => e.retenidos.find((r) => r.abertura_mm === t.abertura_mm)?.retenido_g == null).length,
      });
    });
  }
  return filas;
}

export type Seis = Record<Molino, { piedra: number; binder: number; arena: number }>;

interface EnsayoConRetenidos {
  molino: Molino;
  fecha: string;
  retenidos: { abertura_mm: number; retenido_g: number | null }[];
}

export interface RetenidoQueDifiere {
  molino: Molino;
  fecha: string;
  abertura_mm: number;
  enviado: number | null;
  leido: number | null | "falta";
}

/**
 * Cada `retenido_g` enviado contra el que la base devuelve, uno por uno y sin
 * tolerancia: es lo que esta misma corrida puso en memoria contra lo que la base
 * guardó, así que cualquier diferencia es un defecto y no un redondeo. Sólo mira
 * lo enviado (la base puede tener otros ensayos); un ensayo o una abertura que no
 * volvió cuenta como diferencia.
 */
export function compararRetenidos(
  enviados: EnsayoConRetenidos[],
  deLaBase: EnsayoConRetenidos[]
): { comparados: number; difieren: RetenidoQueDifiere[] } {
  const leidos = new Map<string, number | null>();
  for (const e of deLaBase) {
    for (const r of e.retenidos) leidos.set(`${e.molino}|${e.fecha}|${r.abertura_mm}`, r.retenido_g);
  }
  let comparados = 0;
  const difieren: RetenidoQueDifiere[] = [];
  for (const e of enviados) {
    for (const r of e.retenidos) {
      comparados++;
      const clave = `${e.molino}|${e.fecha}|${r.abertura_mm}`;
      if (!leidos.has(clave)) {
        difieren.push({ molino: e.molino, fecha: e.fecha, abertura_mm: r.abertura_mm, enviado: r.retenido_g, leido: "falta" });
        continue;
      }
      const leido = leidos.get(clave) as number | null;
      if (leido !== r.retenido_g) {
        difieren.push({ molino: e.molino, fecha: e.fecha, abertura_mm: r.abertura_mm, enviado: r.retenido_g, leido });
      }
    }
  }
  return { comparados, difieren };
}

export interface FilaDeLosSeis {
  molino: Molino;
  balde: "piedra" | "binder" | "arena";
  calculado: number;
  planilla: number;
  diferencia: number;
  ok: boolean;
}

/**
 * Los seis calculados con lo que se importaría, al lado de los seis que la
 * planilla muestra. La tolerancia no es un parámetro a propósito: el día que
 * alguien la quiera subir para que pase, tiene que editar esta constante.
 */
export function compararLosSeis(
  ensayos: Ensayo[],
  planilla: Seis
): { filas: FilaDeLosSeis[]; coincide: boolean; diferenciaMaxima: number } {
  const filas: FilaDeLosSeis[] = [];
  for (const molino of ["Filler 1", "Filler 2"] as Molino[]) {
    const dio = losSeis(ensayos.filter((e) => e.molino === molino));
    for (const balde of ["piedra", "binder", "arena"] as const) {
      const calculado = dio[balde];
      const esperado = planilla[molino][balde];
      const diferencia = Math.abs(calculado - esperado);
      filas.push({ molino, balde, calculado, planilla: esperado, diferencia, ok: diferencia <= TOLERANCIA_DE_LOS_SEIS });
    }
  }
  return {
    filas,
    coincide: filas.every((f) => f.ok),
    diferenciaMaxima: Math.max(...filas.map((f) => f.diferencia)),
  };
}
