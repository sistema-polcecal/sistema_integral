/**
 * Las dos tablas del informe mensual que una persona completa a mano.
 *
 * El informe que se armaba a mano tiene una tabla de carbonilla por proveedor
 * con su precio por tonelada, y una de envases con su $/u ponderado. **Ninguna
 * de las dos sale del sistema**, medido el 24/12/2026 contra producción:
 * `calidad_movimientos` no guarda precio y su `proveedor_id` está en null en
 * los 44 camiones de noviembre, y `calidad_envases_movimientos` tampoco guarda
 * precio. Así que las carga una persona, y las columnas para eso existían
 * desde la migración original (`20261218094605`), que las nombró «las tres
 * tablas sin fuente todavía» — lo que faltaba era dónde escribirlas.
 *
 * Lo que este módulo agrega sobre «un campo de texto donde copiar la tabla» es
 * lo único que justifica cargarla acá en vez de en un Word: **el sistema sabe
 * el total**. Las toneladas del mes salen de los movimientos aunque el precio
 * no, así que lo cargado se puede contrastar con lo medido y avisar que falta
 * un camión. Y las unidades por envase las sabe entero, así que ahí la persona
 * pone sólo el precio.
 *
 * Por qué las dos tablas se tratan distinto:
 *
 * - **Carbonilla**: la persona carga proveedor, toneladas y precio. El sistema
 *   no puede precargar las filas porque no sabe quién trajo cada camión —si
 *   pudiera, no habría tabla a mano—, pero sí controla la suma.
 * - **Envases**: el sistema precarga código y unidades, y la persona pone el
 *   precio. Pedirle la cantidad sería pedirle un número que el sistema ya
 *   tiene, y dos lugares diciendo lo mismo se separan.
 */

export interface FilaDeCarbonilla {
  proveedor: string;
  toneladas: number;
  precio_por_tonelada: number;
}

export interface FilaDeEnvase {
  codigo: string;
  unidades: number;
  precio_unitario: number;
}

/**
 * Cuánto puede diferir lo cargado de lo medido sin que se avise.
 *
 * Medio tonelada: los movimientos traen dos decimales y quien copia de un
 * remito redondea, así que un corte más fino sonaría por nada. Y es mucho
 * menos que un camión —los 44 de noviembre promedian 18,7 t—, que es el error
 * que este control existe para encontrar.
 */
export const TOLERANCIA_EN_TONELADAS = 0.5;

/** Un número que puede venir de un jsonb editado a mano, o cero. */
function numero(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/**
 * Lee la columna `carbonilla_por_proveedor`.
 *
 * Una fila sin proveedor se descarta porque no hay forma de mostrarla; un
 * número que no es un número pasa a cero en vez de tirar la fila, porque
 * perder el nombre del proveedor es peor que mostrar un cero que se ve y se
 * corrige.
 */
export function normalizarCarbonilla(valor: unknown): FilaDeCarbonilla[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
    .map((f) => ({
      proveedor: texto(f.proveedor),
      toneladas: numero(f.toneladas),
      precio_por_tonelada: numero(f.precio_por_tonelada),
    }))
    .filter((f) => f.proveedor !== "");
}

/** Lee la columna `envases_precios`, con el mismo criterio. */
export function normalizarEnvases(valor: unknown): FilaDeEnvase[] {
  if (!Array.isArray(valor)) return [];
  return valor
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
    .map((f) => ({
      codigo: texto(f.codigo),
      unidades: numero(f.unidades),
      precio_unitario: numero(f.precio_unitario),
    }))
    .filter((f) => f.codigo !== "");
}

export function totalDeCarbonilla(filas: FilaDeCarbonilla[]): number {
  return filas.reduce((s, f) => s + f.toneladas * f.precio_por_tonelada, 0);
}

export function totalDeEnvases(filas: FilaDeEnvase[]): number {
  return filas.reduce((s, f) => s + f.unidades * f.precio_unitario, 0);
}

export type ControlDeToneladas =
  | { tipo: "sin_cargar" }
  | { tipo: "coinciden"; cargadas: number; medidas: number }
  | { tipo: "faltan"; cargadas: number; medidas: number; diferencia: number }
  | { tipo: "sobran"; cargadas: number; medidas: number; diferencia: number };

/**
 * Contrasta las toneladas cargadas a mano con las que el sistema midió.
 *
 * La tabla vacía no es un error: es que todavía no se empezó. Decirlo aparte
 * importa, porque «faltan 822,24 t» arriba de una tabla en blanco es ruido en
 * el momento en que la pantalla se abre por primera vez.
 */
export function controlDeToneladas(
  filas: FilaDeCarbonilla[],
  medidas: number
): ControlDeToneladas {
  if (filas.length === 0) return { tipo: "sin_cargar" };
  const cargadas = filas.reduce((s, f) => s + f.toneladas, 0);
  const diferencia = medidas - cargadas;
  if (Math.abs(diferencia) <= TOLERANCIA_EN_TONELADAS) {
    return { tipo: "coinciden", cargadas, medidas };
  }
  return diferencia > 0
    ? { tipo: "faltan", cargadas, medidas, diferencia }
    : { tipo: "sobran", cargadas, medidas, diferencia: -diferencia };
}

/**
 * Las filas de envases que se le muestran a la persona para editar.
 *
 * Los códigos y las cantidades los manda el sistema —son movimientos, y es lo
 * que la pantalla ya sabe—; de lo guardado se conserva sólo el precio. Un
 * envase cargado a mano que el sistema no vio **no se borra**: puede ser uno
 * que entró sin movimiento, y hacer desaparecer lo que alguien escribió es la
 * peor forma de corregirlo.
 */
export function envasesParaEditar(
  guardadas: FilaDeEnvase[],
  medidos: { codigo: string; unidades: number }[]
): FilaDeEnvase[] {
  const precios = new Map(guardadas.map((f) => [f.codigo, f.precio_unitario]));
  const delSistema = medidos.map((m) => ({
    codigo: m.codigo,
    unidades: m.unidades,
    precio_unitario: precios.get(m.codigo) ?? 0,
  }));
  const vistos = new Set(medidos.map((m) => m.codigo));
  const aMano = guardadas.filter((f) => !vistos.has(f.codigo));
  return [...delSistema, ...aMano];
}
