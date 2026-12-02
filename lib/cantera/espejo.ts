import { escribirCeldas, filaSiguienteSegunLaColumna, leerFormulas, leerValores, letraDeColumna } from "@/lib/core/sheets";
import { hayCredencialesGoogle } from "@/lib/core/google";
import {
  celdasDeUnaFila, celdasParaConsumos, columnasConFormula, COLUMNA_PESOS_DE_VOLADURA, filaBochon, formulaDeTotalDeVoladura, filaPerforacion, filasDeConsumos, filaVoladura, type RenglonPlano,
} from "./planilla";
import type { Bochon, Voladura, Yacimiento } from "./types";

/**
 * Escribir en la planilla la voladura o el bochón que se acaba de cargar.
 *
 * Acá manda el sistema, no la planilla — misma dirección que Producción y
 * Despacho, y la que el usuario pidió explícitamente para Cantera: cargar acá
 * y dejar de cargar allá, pero que la planilla se siga viendo actualizada
 * para quien no entra al sistema.
 *
 * **No lanza: devuelve qué pasó.** Quien lo llama anota `sheets_pendiente` con
 * lo que dijo Google sin traducir, y se lo dice a quien guardó — un fallo de
 * escritura no es un `console.warn`, eso ya costó una tarde entera en Compras.
 *
 * Cada voladura escribe TRES pestañas: PERFORACIÓN y VOLADURAS (son dos etapas,
 * dos filas) y CONSUMOS (una fila por insumo). **CONSUMOS es la que más
 * importa**: de ahí saca el informe de la planilla los gramos de explosivo y el
 * costo de cada voladura. Hasta el 02/12/2026 no se escribía, y una voladura
 * cargada en el sistema salía en el informe con 0 gramos y sin consumos.
 */

const PLANILLA = () => process.env.GOOGLE_SHEETS_CANTERA_ID ?? "";
const TAB_PERFORACION = () => process.env.GOOGLE_SHEETS_CANTERA_TAB_PERF || "PERFORACIÓN";
const TAB_VOLADURAS = () => process.env.GOOGLE_SHEETS_CANTERA_TAB_VOL || "VOLADURAS";
const TAB_BOCHONES = () => process.env.GOOGLE_SHEETS_CANTERA_TAB_BOCH || "BOCHONES";
const TAB_CONSUMOS = () => process.env.GOOGLE_SHEETS_CANTERA_TAB_CONS || "CONSUMOS";

export interface ResultadoEspejo {
  ok: boolean;
  /** Qué dijo Google, sin traducir. Un diagnóstico que no se distingue de otro no sirve. */
  error?: string;
}

/** Si el espejo puede intentar escribir. Sin esto la voladura queda pendiente, no falla. */
export function hayEspejoDeCantera(): boolean {
  return hayCredencialesGoogle() && Boolean(PLANILLA());
}

/**
 * La fila (1-based) cuya columna A es exactamente `codigo`, o `null` si no
 * está. Hasta la 5000: la planilla hoy tiene un par de cientos de voladuras
 * por pestaña, y a ese ritmo faltan años para llegar.
 */
async function buscarFilaPorCodigo(planilla: string, pestana: string, codigo: string): Promise<number | null> {
  const columnaA = await leerValores(planilla, `${pestana}!A2:A5000`);
  for (let i = 0; i < columnaA.length; i++) {
    if (String(columnaA[i]?.[0] ?? "").trim() === codigo) return i + 2;
  }
  return null;
}

/**
 * Las columnas con fórmula de la fila `fila`. **Hay que mirarlo cada vez**: es lo
 * que decide qué celdas se pueden escribir.
 */
async function formulasDeLaFila(planilla: string, pestana: string, fila: number, ancho: number): Promise<Set<number>> {
  const leida = await leerFormulas(planilla, `${pestana}!A${fila}:${letraDeColumna(ancho - 1)}${fila}`);
  return columnasConFormula(leida[0]);
}

/**
 * Agrega la fila si el código es nuevo, o reescribe la que ya tiene.
 *
 * **Nunca escribe sobre una celda con fórmula.** La planilla calcula por su
 * cuenta varias columnas —metros y total de PERFORACIÓN, pozos, metros, toneladas
 * y explosivos de VOLADURAS, el total de BOCHONES—, y un valor encima la borra:
 * esa celda deja de seguir a las demás sin que nada avise. Antes de escribir se
 * lee la fila con las fórmulas a la vista y esas columnas se saltean. Las filas
 * de abajo de lo cargado ya traen sus fórmulas puestas; las que no tienen
 * fórmula se escriben.
 *
 * Reescribir es lo que hace que corregir una voladura en el sistema no deje la
 * planilla diciendo lo de antes. Se busca por columna A en vez de guardar el
 * número de fila (como sí hace Despacho): el código YA es la clave, así que
 * buscarlo de nuevo en cada guardado sale una lectura de más y ningún riesgo de
 * escribir en la fila de otro código.
 *
 * Devuelve la fila y qué columnas tenían fórmula.
 */
async function upsertFila(
  planilla: string,
  pestana: string,
  codigo: string,
  /** Un `null` es "esta celda no se toca". */
  valores: (string | number | null)[]
): Promise<{ fila: number; conFormula: Set<number> }> {
  const fila =
    (await buscarFilaPorCodigo(planilla, pestana, codigo)) ??
    // Una fila nueva va después de la última con algo en la columna A: no en la
    // primera vacía, que puede estar en el medio.
    filaSiguienteSegunLaColumna(await leerValores(planilla, `${pestana}!A:A`));
  const conFormula = await formulasDeLaFila(planilla, pestana, fila, valores.length);
  await escribirCeldas(planilla, celdasDeUnaFila(pestana, fila, valores, conFormula));
  return { fila, conFormula };
}

/**
 * Reemplaza los renglones de una voladura en CONSUMOS por los de ahora.
 *
 * Es la misma idea que `upsertFila` pero con varias filas por código, y con una
 * restricción: **sólo se escribe de la A a la E**. La F y la G (Total USD y
 * Total ARS) son fórmulas ya cargadas en cada fila de la pestaña, incluso en
 * las vacías de abajo, y un valor encima las congelaría.
 *
 * - Los renglones nuevos van sobre las filas que el código ya tenía, en orden.
 * - Si ahora hay más, el resto se agrega al final de lo cargado.
 * - Si ahora hay menos, las filas que sobran se **vacían** (no se borran: borrar
 *   corre las de abajo y se llevaría las fórmulas de esas filas, igual que en
 *   `desespejarVoladura`). Una fila vacía vale 0 en las sumas y el informe la
 *   saltea, como las de abajo del todo.
 *
 * Es idempotente: guardar dos veces lo mismo deja la pestaña igual.
 */
async function espejarConsumos(planilla: string, codigo: string, renglones: (string | number)[][]): Promise<void> {
  const pestana = TAB_CONSUMOS();
  const columnaA = await leerValores(planilla, `${pestana}!A2:A5000`);
  await escribirCeldas(planilla, celdasParaConsumos(pestana, columnaA, codigo, renglones));
}

export async function espejarVoladura(
  voladura: Voladura,
  yacimiento: Yacimiento | null,
  consumos: RenglonPlano[]
): Promise<ResultadoEspejo> {
  if (!hayEspejoDeCantera()) {
    return {
      ok: false,
      error: "Falta GOOGLE_SHEETS_CANTERA_ID o la credencial de Google: la voladura quedó sin escribir en la planilla.",
    };
  }

  const planilla = PLANILLA();
  try {
    await upsertFila(planilla, TAB_PERFORACION(), voladura.codigo, filaPerforacion(voladura, yacimiento));
    // El "Pesos" de VOLADURAS no se escribe como número: es la fórmula que suma
    // los consumos del mismo código, y el espejo la deja puesta.
    const valoresVoladura: (string | number | null)[] = filaVoladura(voladura, yacimiento, consumos).map((v, i) =>
      i === COLUMNA_PESOS_DE_VOLADURA ? null : v
    );
    const { fila: filaVol, conFormula } = await upsertFila(planilla, TAB_VOLADURAS(), voladura.codigo, valoresVoladura);
    // Si la celda ya tiene su fórmula se la deja; si quedó un número (de cuando
    // el espejo lo escribía), se vuelve a poner la fórmula.
    if (!conFormula.has(COLUMNA_PESOS_DE_VOLADURA)) {
      await escribirCeldas(planilla, [
        { pestana: TAB_VOLADURAS(), columna: COLUMNA_PESOS_DE_VOLADURA, fila: filaVol, valor: formulaDeTotalDeVoladura(filaVol) },
      ]);
    }
    await espejarConsumos(planilla, voladura.codigo, filasDeConsumos(voladura.codigo, consumos));
    return { ok: true };
  } catch (e) {
    // El mensaje ya viene de `mensajeDeGoogle`: dice el código de Google, la
    // cuenta de servicio y qué se estaba haciendo. No se lo vuelve a envolver.
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Escribe sólo los renglones de CONSUMOS de una voladura, sin tocar PERFORACIÓN
 * ni VOLADURAS. Es lo que usa el script de reparación para ponerse al día con
 * las voladuras que se cargaron cuando CONSUMOS todavía no se espejaba.
 */
export async function espejarSoloConsumos(codigo: string, consumos: RenglonPlano[]): Promise<ResultadoEspejo> {
  if (!hayEspejoDeCantera()) {
    return { ok: false, error: "Falta GOOGLE_SHEETS_CANTERA_ID o la credencial de Google." };
  }
  try {
    await espejarConsumos(PLANILLA(), codigo, filasDeConsumos(codigo, consumos));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function espejarBochon(bochon: Bochon, yacimiento: Yacimiento | null): Promise<ResultadoEspejo> {
  if (!hayEspejoDeCantera()) {
    return {
      ok: false,
      error: "Falta GOOGLE_SHEETS_CANTERA_ID o la credencial de Google: el bochón quedó sin escribir en la planilla.",
    };
  }

  try {
    await upsertFila(PLANILLA(), TAB_BOCHONES(), bochon.codigo, filaBochon(bochon, yacimiento));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Vacía (no borra la fila, no corre las de abajo) la fila de una pestaña
 * cuya columna A es `codigo`, si existe. `ancho` es la cantidad de columnas
 * que escribe `filaPerforacion`/`filaVoladura` para ese código (13 y 19: "A a
 * M" y "A a S", ver sus comentarios) — hay que limpiar las mismas que se
 * llegaron a escribir alguna vez, no más ni menos.
 */
async function limpiarFilaSiExiste(planilla: string, pestana: string, codigo: string, ancho: number): Promise<void> {
  const fila = await buscarFilaPorCodigo(planilla, pestana, codigo);
  if (fila === null) return;
  // Se vacían sólo las celdas sin fórmula: las que calcula la planilla se quedan.
  const conFormula = await formulasDeLaFila(planilla, pestana, fila, ancho);
  await escribirCeldas(planilla, celdasDeUnaFila(pestana, fila, Array.from({ length: ancho }, () => ""), conFormula));
}

/**
 * Al borrar una voladura del sistema, vaciar su fila en PERFORACIÓN y en
 * VOLADURAS, y sus renglones de CONSUMOS — a pedido, para que la planilla no siga mostrando algo que ya no
 * existe. Se vacía en vez de borrar la fila entera: borrar una fila corre
 * todas las de abajo, y eso puede romper una fórmula de otra fila que sume un
 * rango fijo — vaciar dentro es más chico pero seguro.
 *
 * Si no hay espejo configurado no hay nada que vaciar: a diferencia de
 * `espejarVoladura`, acá no es un fallo — nunca se llegó a escribir nada.
 */
export async function desespejarVoladura(codigo: string): Promise<ResultadoEspejo> {
  if (!hayEspejoDeCantera()) return { ok: true };

  const planilla = PLANILLA();
  try {
    await limpiarFilaSiExiste(planilla, TAB_PERFORACION(), codigo, 13);
    await limpiarFilaSiExiste(planilla, TAB_VOLADURAS(), codigo, 19);
    await espejarConsumos(planilla, codigo, []); // sin renglones: vacía los que tenía
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Al borrar un bochón, vaciar su fila de BOCHONES (13 columnas, A a M). Mismo
 * criterio que `desespejarVoladura`: se vacía y no se borra la fila, para no
 * correr las de abajo.
 */
export async function desespejarBochon(codigo: string): Promise<ResultadoEspejo> {
  if (!hayEspejoDeCantera()) return { ok: true };
  try {
    await limpiarFilaSiExiste(PLANILLA(), TAB_BOCHONES(), codigo, 13);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Un bochón cambió de código (se reacomodaron después de borrar otro): su fila
 * se busca por el código **viejo** y se reescribe entera con el nuevo. Buscar
 * por el nuevo, como hace `espejarBochon`, agregaría una fila duplicada y
 * dejaría la vieja con un código que ya no es suyo.
 */
export async function espejarBochonRenombrado(
  codigoViejo: string,
  bochon: Bochon,
  yacimiento: Yacimiento | null
): Promise<ResultadoEspejo> {
  if (!hayEspejoDeCantera()) {
    return { ok: false, error: "Falta GOOGLE_SHEETS_CANTERA_ID o la credencial de Google: el bochón quedó sin escribir en la planilla." };
  }
  try {
    await upsertFila(PLANILLA(), TAB_BOCHONES(), codigoViejo, filaBochon(bochon, yacimiento));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
