import { MALLAS_DEL_LISTADO } from "./granulometria";
import type { MuestraEvaluada } from "./limites";
import type { Muestra, ValorEvaluado } from "./types";

/**
 * El reporte del día: la planilla que calidad reparte.
 *
 * Una columna por muestra y una fila por determinación, que es la forma en la
 * que se viene leyendo.
 *
 * **Una columna por muestra, no un promedio.** El caso real son los despachos
 * —puede entrar uno al mediodía y otro a la tarde—; los demás productos se
 * ensayan una vez por día. Promediar dos muestras de 0,5% y 3% da 1,75% y
 * esconde que una se fue: la dispersión es justo el dato. Para distinguirlas se
 * usa la observación de cada muestra (*despacho mañana*, *despacho tarde*), que
 * es donde ya se escribe eso.
 *
 * **Y una tabla por juego de tamices.** Un Calcio tamiza desde #6 y un Filler
 * desde #50: meterlos en la misma tabla obliga a elegir entre perder las mallas
 * de uno o llenar de guiones las del otro. Cada juego distinto va en su propia
 * tabla, con sus propias filas, así que no se pierde ni una medición.
 */

export type TipoDeFila =
  | "retenido"
  | "acumulado"
  | "peso_volumetrico"
  | "humedad"
  | "cal_util_vial";

export interface FilaDelReporte {
  etiqueta: string;
  tipo: TipoDeFila;
  malla?: number;
  /** Los acumulados van resaltados, como en la planilla de hoy. */
  destacada: boolean;
}

/** Las dos que cierran cualquier tabla, sea cual sea el juego de tamices. */
const FILAS_FINALES: FilaDelReporte[] = [
  { etiqueta: "Peso volumétrico (g/l)", tipo: "peso_volumetrico", destacada: false },
  { etiqueta: "Humedad bh (%)", tipo: "humedad", destacada: false },
];

/**
 * La cal útil vial, que **no es una fila fija**: entra sólo en la tabla donde
 * alguna muestra la tituló.
 *
 * Medido el 19/11/2026 contra producción: la tiene **3 de 115 muestras**, las
 * tres del producto `Cal`, y en cada uno de esos días las otras 5 o 6 muestras
 * del día no. Contra eso, el peso volumétrico está en 68 de 115 y la humedad en
 * 104, y por eso ésas sí son fijas: su guión dice «hoy no se midió», que es
 * información sobre algo que se mide casi siempre.
 *
 * Una fila fija acá diría otra cosa. El reporte lleva Filler, Calcio y los
 * despachos, donde la cal útil **no se mide nunca**, así que un guión suyo no
 * sería «faltó» sino «no corresponde» — y las dos cosas se escriben igual. Una
 * fila entera de guiones todos los días, en productos donde la determinación no
 * va, es la clase de renglón que enseña a no mirar ninguno.
 *
 * Va al final porque es la última del formulario y la más rara de las tres.
 */
const FILA_CAL_UTIL: FilaDelReporte = {
  etiqueta: "Cal útil vial (%)",
  tipo: "cal_util_vial",
  destacada: false,
};

/** Las finales de una tabla, con la cal útil si alguna de sus muestras tituló. */
function filasFinales(conCalUtil: boolean): FilaDelReporte[] {
  return conCalUtil ? [...FILAS_FINALES, FILA_CAL_UTIL] : [...FILAS_FINALES];
}

/**
 * Las ocho filas del formato de siempre, en el orden de la planilla: cada
 * acumulado **pegado debajo de su retenido**, no los cuatro retenidos juntos y
 * después los acumulados. Es el orden en que se lee una granulometría.
 *
 * Las mallas son las cuatro de `MALLAS_DEL_LISTADO`, importadas y no copiadas:
 * si algún día el juego fino cambia, cambia en un solo lugar.
 */
export const FILAS_DEL_REPORTE: FilaDelReporte[] = [
  { etiqueta: `Ret #${MALLAS_DEL_LISTADO[0]} (%)`, tipo: "retenido", malla: MALLAS_DEL_LISTADO[0], destacada: false },
  { etiqueta: `Ret #${MALLAS_DEL_LISTADO[1]} (%)`, tipo: "retenido", malla: MALLAS_DEL_LISTADO[1], destacada: false },
  { etiqueta: `Ret #${MALLAS_DEL_LISTADO[2]} (%)`, tipo: "retenido", malla: MALLAS_DEL_LISTADO[2], destacada: false },
  { etiqueta: `Acumulado en #${MALLAS_DEL_LISTADO[2]} (%)`, tipo: "acumulado", malla: MALLAS_DEL_LISTADO[2], destacada: true },
  { etiqueta: `Ret #${MALLAS_DEL_LISTADO[3]} (%)`, tipo: "retenido", malla: MALLAS_DEL_LISTADO[3], destacada: false },
  { etiqueta: `Acumulado en #${MALLAS_DEL_LISTADO[3]} (%)`, tipo: "acumulado", malla: MALLAS_DEL_LISTADO[3], destacada: true },
  ...FILAS_FINALES,
];

/**
 * Las filas del formato de siempre, con la cal útil al final si alguna de sus
 * muestras tituló. Sin cal útil son exactamente las de `FILAS_DEL_REPORTE`.
 */
export function filasDelFormato(conCalUtil: boolean): FilaDelReporte[] {
  return conCalUtil ? [...FILAS_DEL_REPORTE, FILA_CAL_UTIL] : FILAS_DEL_REPORTE;
}

/**
 * Las filas de una tabla para un juego de tamices que no es el de siempre.
 *
 * **Un retenido por malla y un solo acumulado, al final.** No es una invención:
 * es lo que calidad ya escribe cuando el juego es otro — los once bloques de la
 * hoja `Calcio` y la tabla de la hoja `Otros` del 02/10 anotan el retenido de
 * cada tamiz y cierran con un `Ac #200`. Un acumulado debajo de cada malla
 * duplicaría el alto de la tabla para repetir una suma corrida que nadie pide.
 */
export function filasParaMallas(mallas: number[], conCalUtil = false): FilaDelReporte[] {
  const finales = filasFinales(conCalUtil);
  if (mallas.length === 0) return finales;

  const ordenadas = [...mallas].sort((a, b) => a - b);
  const ultima = ordenadas[ordenadas.length - 1];

  return [
    ...ordenadas.map((m) => ({
      etiqueta: `Ret #${m} (%)`,
      tipo: "retenido" as const,
      malla: m,
      destacada: false,
    })),
    {
      etiqueta: `Acumulado en #${ultima} (%)`,
      tipo: "acumulado" as const,
      malla: ultima,
      destacada: true,
    },
    ...finales,
  ];
}

export interface ColumnaDelReporte {
  muestra_id: string;
  producto: string;
  /** La observación, que es lo que distingue dos muestras del mismo día. */
  detalle: string | null;
  /** Alineada con las `filas` de su tabla. `null` es "no se midió". */
  celdas: (ValorEvaluado | null)[];
  /**
   * Si su producto tiene algún límite cargado.
   *
   * **No es lo mismo que no estar en rojo.** Una columna sin límites se ve
   * exactamente igual que una que pasó el control, y eso es lo que el pie del
   * reporte existe para deshacer.
   */
  tieneLimites: boolean;
}

export interface TablaDelReporte {
  /**
   * Las mallas que tamizaron estas muestras. Vacío en la tabla del formato de
   * siempre, que tiene sus cuatro fijas aunque alguna no se haya medido.
   */
  mallas: number[];
  /** La del formato de siempre, que es la que se imprime igual que la planilla. */
  esElFormato: boolean;
  filas: FilaDelReporte[];
  columnas: ColumnaDelReporte[];
}

export interface Reporte {
  fecha: string;
  tablas: TablaDelReporte[];
}

export interface MuestraDelDia {
  muestra: Muestra;
  evaluada: MuestraEvaluada;
  producto: { id: string; nombre: string; orden: number };
  /**
   * Si ese producto tiene algún límite cargado. Lo decide quien arma la lista,
   * que es el único que tiene la tabla de límites a mano.
   *
   * **Es obligatorio y no tiene valor por omisión a propósito.** Un `?: boolean`
   * que se lea como `false` marcaría «sin comparar» a un producto que sí tiene
   * límites, y uno que se lea como `true` afirmaría un control que no pasó: las
   * dos formas de equivocarse son peores que obligar a contestar.
   */
  tieneLimites: boolean;
}

function celdaDe(fila: FilaDelReporte, evaluada: MuestraEvaluada): ValorEvaluado | null {
  if (fila.tipo === "peso_volumetrico") {
    return evaluada.pesoVolumetrico.valor === null ? null : evaluada.pesoVolumetrico;
  }
  if (fila.tipo === "humedad") {
    return evaluada.humedad.valor === null ? null : evaluada.humedad;
  }
  if (fila.tipo === "cal_util_vial") {
    return evaluada.calUtilVial.valor === null ? null : evaluada.calUtilVial;
  }

  const g = evaluada.granulometria.filas.find((f) => f.malla === fila.malla);
  if (!g) return null;

  const valor = fila.tipo === "retenido" ? g.retenido : g.acumulado;
  return valor.valor === null ? null : valor;
}

/** Las mallas que esa muestra tamizó, ordenadas. */
function mallasDe(d: MuestraDelDia): number[] {
  return d.evaluada.granulometria.filas.map((f) => f.malla).sort((a, b) => a - b);
}

/**
 * Si esa muestra entra en el formato de siempre.
 *
 * **Se decide por lo que la muestra midió y no por lo que el producto declara.**
 * Es a propósito y es la diferencia con `acumuladosDelListado`: el listado
 * muestra un producto por fila y le corresponde la forma del producto, pero el
 * reporte muestra mediciones, y una medición con tamices que la tabla no tiene
 * perdería números. Una muestra a la que le falte la #325 sigue entrando —su
 * juego cabe en el formato— y esa fila queda con el guión a la vista.
 */
function entraEnElFormato(mallas: number[]): boolean {
  return mallas.every((m) => (MALLAS_DEL_LISTADO as readonly number[]).includes(m));
}

/**
 * Si esa muestra tiene un valor de cal útil que mostrar.
 *
 * Se mira el **valor calculado** y no el `ml de ácido` cargado: una titulación
 * a la que le falta el peso de la muestra no da número —`calUtilVial` devuelve
 * null con su problema—, y agregar la fila por ella dejaría un renglón de
 * guiones en todas las columnas, que es justo lo que no tener la fila fija
 * evita.
 */
function titulo(d: MuestraDelDia): boolean {
  return d.evaluada.calUtilVial.valor !== null;
}

function columnaDe(d: MuestraDelDia, filas: FilaDelReporte[]): ColumnaDelReporte {
  return {
    muestra_id: d.muestra.id,
    producto: d.producto.nombre,
    detalle: d.muestra.observaciones?.trim() || null,
    celdas: filas.map((f) => celdaDe(f, d.evaluada)),
    tieneLimites: d.tieneLimites,
  };
}

/**
 * El reporte de un día, repartido en tablas.
 *
 * La primera es la del formato de siempre, con todas las muestras cuyo juego de
 * tamices cabe adentro. Después, **una tabla por cada juego distinto**, en el
 * orden del catálogo de su primera muestra — así el reporte se lee en el mismo
 * orden que el listado.
 *
 * Dentro de cada tabla las columnas van por orden de catálogo y, dentro de un
 * producto, por el orden en que se cargaron: las dos muestras de un despacho
 * salen en el orden en que entraron los camiones.
 */
export function armarReporte(fecha: string, delDia: MuestraDelDia[]): Reporte {
  const ordenadas = [...delDia].sort(
    (a, b) =>
      a.producto.orden - b.producto.orden ||
      a.muestra.cargado_en.localeCompare(b.muestra.cargado_en)
  );

  const delFormato = ordenadas.filter((d) => entraEnElFormato(mallasDe(d)));

  // Las demás se agrupan por su juego de tamices exacto: dos Calcios del mismo
  // día comparten tabla, un Calcio y una dolomita tamizada distinto no.
  const porJuego = new Map<string, MuestraDelDia[]>();
  for (const d of ordenadas) {
    const mallas = mallasDe(d);
    if (entraEnElFormato(mallas)) continue;
    const clave = mallas.join("-");
    porJuego.set(clave, [...(porJuego.get(clave) ?? []), d]);
  }

  const tablas: TablaDelReporte[] = [];

  if (delFormato.length > 0) {
    const filas = filasDelFormato(delFormato.some(titulo));
    tablas.push({
      mallas: [],
      esElFormato: true,
      filas,
      columnas: delFormato.map((d) => columnaDe(d, filas)),
    });
  }

  for (const muestras of porJuego.values()) {
    const mallas = mallasDe(muestras[0]);
    const filas = filasParaMallas(mallas, muestras.some(titulo));
    tablas.push({
      mallas,
      esElFormato: false,
      filas,
      columnas: muestras.map((d) => columnaDe(d, filas)),
    });
  }

  return { fecha, tablas };
}

/**
 * Cómo se escribe una celda.
 *
 * El guión es el "no se midió" de la planilla de hoy, y es un dato: un cero ahí
 * se leería como que esa determinación dio cero. La humedad va con el signo de
 * porcentaje y dos decimales porque son valores de menos de 1 —`0,57%`—, y sin
 * decimales se verían todas iguales.
 */
export function comoSeEscribe(fila: FilaDelReporte, celda: ValorEvaluado | null): string {
  if (celda?.valor === null || celda === null) return "-";

  // La cal útil va con la misma forma que la humedad —signo y dos decimales—
  // aunque sus valores ronden el 57 %: es el redondeo con el que la calcula
  // `calUtilVial`, y recortarlo acá haría que la planilla diga un número que el
  // resto del sistema no dice.
  if (fila.tipo === "humedad" || fila.tipo === "cal_util_vial") {
    return `${celda.valor.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  }
  if (fila.tipo === "peso_volumetrico") {
    return celda.valor.toLocaleString("es-AR", { maximumFractionDigits: 0 });
  }
  return celda.valor.toLocaleString("es-AR", { maximumFractionDigits: 1 });
}

export interface PieDelReporte {
  /** Los productos cuyas columnas no se compararon contra nada, sin repetir. */
  sinLimites: string[];
  /** Si al menos una columna sí se comparó, y entonces el rojo significa algo. */
  hayComparacion: boolean;
}

/**
 * Contra qué se comparó cada columna, para poder decirlo al pie.
 *
 * **Por qué hace falta.** La tabla pinta en rojo lo que quedó fuera de
 * especificación, y eso ya andaba. Lo que no decía en ningún lado es cuándo esa
 * comprobación no pudo ocurrir: una columna de un producto sin límites se ve
 * **exactamente igual** que una que pasó el control. Quien recibe el PDF ve
 * números en negro y concluye que está todo bien.
 *
 * Y no es un caso de borde. Medido el 03/12/2026 sobre los 22 productos
 * activos: **dos tienen límites** —Filler 1 con dos y Cal con uno— y veinte no
 * tienen ninguno. En el reporte del 17/11, de cinco columnas, **tres no se
 * compararon contra nada**.
 *
 * Es la misma regla que el guión de una determinación que no se midió: la
 * ausencia de un dato se dice, no se deja parecer un cero. Y la misma que la
 * pantalla de límites, que ya avisa cuando un producto no tiene ninguno — sólo
 * que a esa pantalla no entra quien recibe el reporte.
 *
 * `hayComparacion` existe para no afirmar un control que no pasó: si **ninguna**
 * columna tiene límites, el pie no puede decir «en rojo lo que se fue», porque
 * nada se midió contra nada.
 */
export function pieDelReporte(reporte: Reporte): PieDelReporte {
  const sinLimites: string[] = [];
  let hayComparacion = false;

  for (const tabla of reporte.tablas) {
    for (const columna of tabla.columnas) {
      if (columna.tieneLimites) {
        hayComparacion = true;
      } else if (!sinLimites.includes(columna.producto)) {
        // Un producto con dos muestras el mismo día —el caso real son los
        // despachos— se nombra una sola vez.
        sinLimites.push(columna.producto);
      }
    }
  }

  return { sinLimites, hayComparacion };
}

/** La fecha como se lee en el encabezado: `06/10/2026`. */
export function fechaDelReporte(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

/** Cómo se titula una tabla que no es la del formato: `#6 a #200`. */
export function tituloDelJuego(mallas: number[]): string {
  if (mallas.length === 0) return "Sin granulometría";
  if (mallas.length === 1) return `#${mallas[0]}`;
  return `#${mallas[0]} a #${mallas[mallas.length - 1]}`;
}
