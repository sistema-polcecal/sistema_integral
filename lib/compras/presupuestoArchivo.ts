/**
 * Lo que la ruta que lee un presupuesto necesita saber del archivo y de sus
 * fallos, en funciones puras para poder probarlo: la ruta no tiene tests.
 */

/**
 * Los tipos que acepta la ruta. **Tiene que ser el mismo conjunto que
 * `allowed_mime_types` del bucket `compras-presupuestos`**
 * (`20261217185207_compras_presupuestos_archivos.sql`): un tipo que la ruta
 * acepta y el bucket no se ve como un 502 de Storage que no explica nada. Un
 * test lee la migración y compara; si se suma uno, va en los dos lados.
 */
export const TIPOS_ACEPTADOS = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "text/plain",
] as const;

/** `image/jpg` no existe como tipo de medio: los modelos esperan `image/jpeg`. */
export const tipoParaElModelo = (tipo: string) => (tipo === "image/jpg" ? "image/jpeg" : tipo);

/** El tope de espera al modelo, en milisegundos. */
export const ESPERA_MAXIMA_MS = 240_000;

/** Lo que se le dice a quien subió un archivo que tardó más que el tope. */
export const MENSAJE_DE_TIEMPO =
  `El archivo tardó más de ${ESPERA_MAXIMA_MS / 1000} segundos; probá subiendo menos páginas.`;

/** ¿El fallo es el corte por tiempo de `AbortSignal.timeout`? */
export function esCorteDeTiempo(e: unknown): boolean {
  if (typeof e !== "object" || e === null) return false;
  const { name, cause } = e as { name?: unknown; cause?: unknown };
  if (name === "TimeoutError" || name === "AbortError") return true;
  // El SDK a veces envuelve el corte en otro error: el original queda en `cause`.
  return cause !== undefined && cause !== e && esCorteDeTiempo(cause);
}

/**
 * Lo que dijo el fallo, sin traducir: el mensaje y, si lo hay, el de la causa
 * (en un `NoObjectGeneratedError` la causa es lo que dijo zod; en un rechazo del
 * AI Gateway, lo que dijo el proveedor). Un diagnóstico que no se distingue de
 * otro no es un diagnóstico. La única excepción es el corte por tiempo, que no
 * trae nada del modelo y se explica con lo que la persona puede hacer.
 */
export function mensajeDelFallo(e: unknown): string {
  if (esCorteDeTiempo(e)) return MENSAJE_DE_TIEMPO;
  if (!(e instanceof Error)) return String(e);
  const causa =
    e.cause instanceof Error ? e.cause.message : e.cause != null ? String(e.cause) : null;
  return causa && causa !== e.message ? `${e.name}: ${e.message} (${causa})` : `${e.name}: ${e.message}`;
}
