/**
 * Las filas tal como van a la planilla de cantera — pura conversión, sin red.
 *
 * Acá manda el sistema, no la planilla (igual que Producción y Despacho): lo
 * que arma esto es lo que `espejo.ts` escribe. Los encabezados reales de las
 * tres pestañas, relevados contra la planilla en vivo, son la fuente de este
 * orden de columnas — cambiar el orden acá sin tocar la planilla desalinea
 * todo lo que se escriba de acá en más.
 */

import { baseDeConsumosUsd, montoBochon, montoPerforacion, montoVoladura, cruce, type LecturaDeCruce } from "./costos";
import { toneladasEstimadas } from "./toneladas";
import { metrosYPozos } from "./tramos";
import type { Bochon, Voladura, Yacimiento } from "./types";
import { textoParaLaCelda } from "@/lib/core/sheets";
import { serialDelDia } from "@/lib/core/fechaDeSheets";

/** "8/9/2026": d/m, como escribe la planilla. Nunca m/d — eso dio vuelta 885 fechas en Compras. */
export function fechaComoSeEscribe(fecha: string | null): string {
  if (!fecha) return "";
  const m = fecha.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  return `${Number(m[3])}/${Number(m[2])}/${m[1]}`;
}

/**
 * La fecha como se manda a la planilla: el **serial**, no el texto.
 *
 * Un "8/9/2026" lo interpreta la planilla según su locale, y esta es es_AR/es_MX:
 * un número no se interpreta (`serialDelDia`, `lib/core/fechaDeSheets.ts`). Un año
 * de menos de 2000 es un error de tipeo —el SdG tiene "0026-10-16", un 26 mal
 * escrito— y daría un serial negativo: se deja la celda vacía antes que escribir
 * una fecha del año 26.
 */
export function fechaParaLaPlanilla(fecha: string | null): number | "" {
  if (!fecha) return "";
  const iso = fecha.slice(0, 10);
  if (Number(iso.slice(0, 4)) < 2000) return "";
  return serialDelDia(iso) ?? "";
}

/**
 * Un número para la planilla, **como número y no como texto**.
 *
 * Antes iba `String(v)` con punto decimal y la planilla, en español, lo
 * interpretaba a su manera: `"5.5"` quedaba como la fecha del 5 de mayo
 * (46147), `"415.8"` como 4158 con el punto de miles, y `"12.81"` como texto.
 * Medido el 13/11/2026 en la primera escritura real del espejo: las toneladas
 * de una voladura quedaron en 41.579.999.999.999.900. Un número no se
 * interpreta, y ésa es la regla de `escribirCeldas`.
 */
function numeroComoSeEscribe(v: number | null): number | "" {
  return v == null || !isFinite(v) ? "" : v;
}

/** Un número dentro de un texto, con coma decimal como lo escribe la planilla ("emulex: 62,5"). */
function numeroEnTexto(v: number): string {
  return String(v).replace(".", ",");
}

/**
 * "COINCIDE" / "NO COINCIDE", como ya escribía la columna "Coincide" —
 * confirmado contra filas reales de la planilla (V01D626: "NO COINCIDE").
 * Vacío si todavía no hay con qué comparar.
 */
export function coincideComoSeEscribe(lectura: LecturaDeCruce): string {
  if (lectura === "coincide") return "COINCIDE";
  if (lectura === "revisar") return "NO COINCIDE";
  return "";
}

/** Un renglón de consumo ya resuelto (con el nombre del insumo), lo mínimo que necesita este archivo. */
export interface RenglonPlano {
  insumo: string | null;
  cantidad: number | null;
  precio_usd: number | null;
  tipo: string | null;
}

/**
 * La columna "Explosivos" de VOLADURAS: antes se tipeaba a mano
 * ("emulex: 235 - anfo premium: 845"). Ahora que ese campo se sacó del
 * editor —el monto sale de la grilla de consumos, no de este texto—, se arma
 * solo a partir de los mismos renglones, para que quien sólo mira la
 * planilla siga viendo qué se cargó.
 *
 * Sólo entran los de tipo "detonador" —el nombre confunde, pero es la
 * categoría del explosivo a granel (emulex, anfo), no de los detonadores
 * como dispositivo—, que es lo que esa columna venía listando: los
 * accesorios (`otros_insumos`) y el servicio (`voladura`) quedan afuera,
 * verificado contra la fila real de V01D626.
 */
export function resumenExplosivos(consumos: RenglonPlano[]): string {
  return consumos
    .filter((c) => c.tipo === "detonador" && c.insumo && c.cantidad !== 0)
    .map((c) => `${c.insumo}${c.cantidad != null ? `: ${numeroEnTexto(c.cantidad)}` : ""}`)
    .join(" - ");
}

/**
 * Los renglones de la pestaña CONSUMOS de una voladura, de la A a la E:
 * código, tipo, insumo, cantidad y precio USD. **La F y la G no se escriben**:
 * son fórmulas de la planilla (Total USD y Total ARS) que ya vienen en cada
 * fila, y pisarlas con un valor las dejaría fijas.
 *
 * Esta pestaña es de donde el informe de la planilla saca los gramos de
 * explosivo (Σ cantidad de los "Detonador" × 1000), el costo de cada voladura
 * y el detalle de consumos. Mientras el sistema no la escribía, una voladura
 * cargada acá aparecía en el informe con 0 gramos y sin consumos.
 *
 * El tipo va con la etiqueta de la planilla —"Detonador", "Otros insumos",
 * "Voladura"—: las fórmulas y el informe lo comparan por texto. El servicio de
 * voladura se agrega como un renglón más (cantidad 1, precio "4%"), porque la
 * fórmula de Total USD lo calcula como el 4% de lo demás **del mismo código**
 * y el informe lo cuenta de ahí; en el sistema no se guarda, se recalcula.
 */
const ETIQUETA_DE_TIPO: Record<string, string> = {
  detonador: "Detonador",
  otros_insumos: "Otros insumos",
};

export function filasDeConsumos(codigo: string, consumos: RenglonPlano[]): (string | number)[][] {
  // Sin los renglones en cero: el editor trae la grilla entera con los insumos
  // del catálogo y los que no se usaron quedan en 0 (V18C326 tiene diez). En la
  // planilla serían diez filas de ruido que el informe después lista una a una.
  const reales = consumos.filter((c) => c.tipo !== "voladura" && c.cantidad != null && c.cantidad !== 0);
  const filas: (string | number)[][] = reales.map((c) => [
    codigo,
    ETIQUETA_DE_TIPO[c.tipo ?? ""] ?? "Otros insumos",
    c.insumo ?? "",
    c.cantidad as number,
    c.precio_usd ?? "",
  ]);
  // Sin insumos con precio no hay base de la que sacar el 4%: nada de servicio.
  if (baseDeConsumosUsd(reales) > 0) filas.push([codigo, "Voladura", "servicios de voladuras", 1, "4%"]);
  return filas;
}

/**
 * Las celdas a escribir para dejar los renglones de CONSUMOS de `codigo` como
 * `renglones`, dado lo que hoy hay en la columna A (desde la fila 2).
 *
 * - Los renglones nuevos van sobre las filas que el código ya tenía, en orden.
 * - Si ahora hay más, el resto se agrega **después de la última fila con algo**
 *   —no en la primera vacía: una fila vacía en el medio no es el final—.
 * - Si ahora hay menos, las filas que sobran se **vacían** de la A a la E. No se
 *   borran: borrar corre las de abajo y se lleva las fórmulas F y G de esas
 *   filas. Una fila vacía vale 0 en las sumas.
 * - Sólo se escribe de la A a la E; nunca la F ni la G.
 * - No toca las filas de otros códigos.
 */
/** CONSUMOS: de la A a la E se escribe; la F y la G son fórmulas de la planilla. */
export const COLUMNAS_CONSUMOS_ESCRITAS = 5;

export function celdasParaConsumos(
  pestana: string,
  columnaA: readonly (readonly unknown[])[],
  codigo: string,
  renglones: readonly (string | number)[][]
): { pestana: string; columna: number; fila: number; valor: string | number }[] {
  const delCodigo: number[] = [];
  let ultimaConDatos = 1; // el encabezado
  columnaA.forEach((fila, i) => {
    const valor = String(fila?.[0] ?? "").trim();
    if (!valor) return;
    ultimaConDatos = i + 2;
    if (valor === codigo) delCodigo.push(i + 2);
  });

  const celdas: { pestana: string; columna: number; fila: number; valor: string | number }[] = [];
  let siguienteLibre = ultimaConDatos + 1;
  renglones.forEach((valores, k) => {
    const fila = delCodigo[k] ?? siguienteLibre++;
    valores.forEach((valor, columna) => celdas.push({ pestana, columna, fila, valor }));
  });
  for (const fila of delCodigo.slice(renglones.length)) {
    for (let columna = 0; columna < COLUMNAS_CONSUMOS_ESCRITAS; columna++) {
      celdas.push({ pestana, columna, fila, valor: "" });
    }
  }
  return celdas;
}

/**
 * Qué columnas de una fila tienen una fórmula, dada la fila tal como se lee con
 * las fórmulas a la vista.
 */
export function columnasConFormula(fila: readonly unknown[] | undefined): Set<number> {
  const columnas = new Set<number>();
  (fila ?? []).forEach((celda, i) => {
    if (typeof celda === "string" && celda.startsWith("=")) columnas.add(i);
  });
  return columnas;
}

/**
 * Las celdas de una fila que el espejo puede escribir: **las que no tienen una
 * fórmula**. Un `null` tampoco se escribe. La planilla calcula varias columnas
 * por su cuenta (metros, totales, el texto de explosivos, la malla) y un valor
 * encima las convierte en un número fijo que ya no sigue a nada.
 */
export function celdasDeUnaFila(
  pestana: string,
  fila: number,
  valores: readonly (string | number | null)[],
  conFormula: ReadonlySet<number>
): { pestana: string; columna: number; fila: number; valor: string | number }[] {
  return valores.flatMap((valor, columna) =>
    valor === null || conFormula.has(columna) ? [] : [{ pestana, columna, fila, valor }]
  );
}

export const COLUMNAS_PERFORACION = 13;
export const COLUMNAS_VOLADURAS = 19;
export const COLUMNAS_BOCHONES = 13;

/** La fila de PERFORACIÓN para una voladura, A a M. */
export function filaPerforacion(v: Voladura, yac: Yacimiento | null): (string | number)[] {
  const perf = metrosYPozos(v.perf_tramos, v.pozos, v.metros_por_pozo);
  const montoPerf = montoPerforacion({
    metros: perf.metros,
    precioUsdM: v.perf_precio_usd_m,
    tc: v.perf_tc_usd,
    nochesSereno: v.perf_noches_sereno,
    montoNoche: v.perf_monto_noche,
  });
  const profundidadProm = perf.pozos && perf.metros != null ? perf.metros / perf.pozos : null;

  return [
    v.codigo,
    fechaParaLaPlanilla(v.perf_inicio),
    fechaParaLaPlanilla(v.perf_fin),
    yac?.codigo ?? "",
    numeroComoSeEscribe(profundidadProm),
    numeroComoSeEscribe(perf.pozos),
    numeroComoSeEscribe(perf.metros),
    numeroComoSeEscribe(v.perf_tc_usd),
    numeroComoSeEscribe(v.perf_precio_usd_m),
    numeroComoSeEscribe(montoPerf),
    v.perf_odoo_ref ?? "",
    coincideComoSeEscribe(cruce(montoPerf, v.perf_odoo_importe).lectura),
    textoParaLaCelda(v.observaciones),
  ];
}

/**
 * La columna J de VOLADURAS ("Pesos"), contando desde 0.
 *
 * **En la planilla es una fórmula, no un dato**: el total de la voladura es la
 * suma del Total ARS de los renglones de CONSUMOS con el mismo código. Si el
 * espejo escribe un número ahí, la fórmula se pierde y el total deja de seguir
 * a los consumos. Por eso el espejo no la escribe como valor sino que la deja
 * (o la vuelve a poner) con `formulaDeTotalDeVoladura`.
 */
export const COLUMNA_PESOS_DE_VOLADURA = 9;

/**
 * La fórmula de "Pesos" de la fila `fila` de VOLADURAS, la misma que ya tienen
 * las filas de la planilla: suma el Total ARS (columna G de CONSUMOS) de todos
 * los renglones cuyo código (columna A) es el de esa fila.
 *
 * Va con `;` porque la planilla está en es_AR y escribe como si se tipeara
 * (`USER_ENTERED`), igual que las fórmulas que ya tiene.
 */
export function formulaDeTotalDeVoladura(fila: number): string {
  return `=SUMIF(CONSUMOS!$A${fila}:$A;A${fila};CONSUMOS!$G${fila}:$G)`;
}

/** La fila de VOLADURAS para una voladura, A a S. */
export function filaVoladura(v: Voladura, yac: Yacimiento | null, consumos: RenglonPlano[]): (string | number)[] {
  const perf = metrosYPozos(v.perf_tramos, v.pozos, v.metros_por_pozo);
  const vol = metrosYPozos(v.vol_tramos, v.vol_pozos, v.vol_metros_por_pozo);
  const metrosVol = vol.metros ?? perf.metros;
  const pozosVol = vol.pozos ?? perf.pozos;

  const montoVol = montoVoladura(consumos, v.vol_tc_usd);
  const burdenEfectivo = v.vol_burden_m ?? v.burden_m ?? yac?.burden_m ?? null;
  const espaciamEfectivo = v.vol_espaciamiento_m ?? v.espaciamiento_m ?? yac?.espaciamiento_m ?? null;
  const densidadEfectiva = v.densidad_t_m3 ?? yac?.densidad_t_m3 ?? null;
  // La fórmula no reproduce la columna histórica —ya documentado en
  // `informe.ts`—, así que acá se prioriza `toneladas_planilla` igual que en
  // el informe: el objetivo del espejo es que la planilla se siga viendo
  // como siempre, no forzar el número calculado sobre un historial que no
  // cierra por el mismo motivo (malla real vs. malla de diseño). Sólo cae en
  // la fórmula para lo que se cargue de acá en más y todavía no la tenga.
  const toneladas =
    v.toneladas_planilla ??
    toneladasEstimadas({ metros: metrosVol, densidad: densidadEfectiva, burden: burdenEfectivo, espaciamiento: espaciamEfectivo });
  // "Factor t/m" es la constante de la malla —toneladas por metro perforado,
  // densidad × burden × espaciamiento— y no `toneladas/metros` de esta
  // voladura puntual: verificado contra la planilla real (V01D625 y V01D626
  // dan 18,55 los dos, con toneladas bien distintas entre sí). Dividir
  // habría escrito un número que cambia voladura a voladura encima de un
  // parámetro de diseño que no debería moverse.
  const factorTM =
    densidadEfectiva != null && burdenEfectivo != null && espaciamEfectivo != null
      ? densidadEfectiva * burdenEfectivo * espaciamEfectivo
      : null;

  return [
    v.codigo,
    fechaParaLaPlanilla(v.vol_fecha_carga),
    fechaParaLaPlanilla(v.vol_fecha),
    yac?.codigo ?? "",
    numeroComoSeEscribe(perf.pozos),
    numeroComoSeEscribe(perf.metros),
    numeroComoSeEscribe(toneladas),
    resumenExplosivos(consumos),
    numeroComoSeEscribe(v.vol_tc_usd),
    numeroComoSeEscribe(montoVol),
    v.vol_odoo_ref ?? "",
    coincideComoSeEscribe(cruce(montoVol, v.vol_odoo_importe).lectura),
    textoParaLaCelda(v.observaciones),
    numeroComoSeEscribe(pozosVol),
    numeroComoSeEscribe(metrosVol),
    numeroComoSeEscribe(burdenEfectivo),
    numeroComoSeEscribe(espaciamEfectivo),
    numeroComoSeEscribe(densidadEfectiva),
    numeroComoSeEscribe(factorTM),
  ];
}

/** La fila de BOCHONES para un bochón, A a M. */
export function filaBochon(b: Bochon, yac: Yacimiento | null): (string | number)[] {
  const monto = montoBochon({
    cantidad: b.cantidad,
    metrosPerforados: b.metros_perforados,
    precioUsdM: b.precio_usd_m,
    tc: b.tc_usd,
  });

  // El editor de bochones carga una sola fecha, la de la voladura, y deja
  // inicio y fin vacíos. Pero el informe de la planilla filtra los bochones por
  // "Fecha fin": una fila con esa celda vacía no entra en ningún mes. La fecha
  // del bochón es la misma que usa el informe del sistema (`fecha_voladura`, y
  // si no hay, `fin`); el inicio, si no se cargó, es ese mismo día — un bochón
  // se perfora y se vuela en el día.
  const fechaFin = b.fecha_voladura ?? b.fin;
  const fechaInicio = b.inicio ?? fechaFin;

  return [
    b.codigo,
    fechaParaLaPlanilla(fechaInicio),
    fechaParaLaPlanilla(fechaFin),
    numeroComoSeEscribe(b.precio_usd_m),
    yac?.codigo ?? "",
    b.voladura_codigo ?? "",
    // Los encabezados de la planilla vienen así de cruzados desde siempre
    // ("Metros perf." guarda ≤1m, "Perforaciones" la cantidad de bochones) —
    // confirmado con el usuario y ya documentado en `costos.ts`. Se escribe en
    // las mismas columnas de las que se leyó al importar, no en las que dice
    // el título.
    numeroComoSeEscribe(b.metros_perforados),
    numeroComoSeEscribe(b.cantidad),
    numeroComoSeEscribe(b.tc_usd),
    numeroComoSeEscribe(monto),
    b.odoo_ref ?? "",
    coincideComoSeEscribe(cruce(monto, b.odoo_importe).lectura),
    textoParaLaCelda(b.observaciones),
  ];
}
