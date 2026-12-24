/**
 * Lo que se le saca a un permiso de Mantenimiento limitado a secciones.
 *
 * Con él se lee por el cliente admin (`lecturaDeMantenimiento`), así que RLS no
 * recorta nada: lo que no debe ver se saca acá, **en el servidor**, antes de
 * contestar.
 */

/**
 * Un monto con su signo adelante: `$240,000.00`, `$1.142.000`, `$ 240.000`,
 * `$680000`, `$1 142 000`, `U$S 500`. Sin el signo no se toca nada: `200` en
 * «parches de 200» es una medida.
 */
const MONTO = /(?:U\$S|US\$|\$)\s*(?:\d{1,3}(?: \d{3}\b)+|\d+)(?:[.,]\d+)*/gi;

/**
 * Un texto sin los montos que tenga escritos, o `null` si no decía otra cosa.
 *
 * No usa `repuestoSinElCosto`, que sólo reconoce el formato que escribe el
 * sistema y necesita saber el costo: medido el 24/12/2026, 62 órdenes tienen
 * un monto en `repuesto`, casi todas tipeadas a mano y con `costo` en null.
 */
export function sinMontos(texto: string): string | null {
  const recortado = texto.replace(MONTO, "");
  if (recortado === texto) return texto;
  return recortado
    .replace(/\(\s*\)/g, "")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/[ \t]{2,}/g, " ")
    .trim() || null;
}

/**
 * Lo mismo, sin lo que costó cada orden: ni la columna `costo` ni los montos
 * escritos en `repuesto`. Entra en lo embebido, porque los ítems de un plan
 * diario llevan su propia copia de `repuesto`.
 *
 * No va en Órdenes de servicio ni en Partes de contratista: ahí la plata es el
 * contenido de la pantalla.
 */
export function sinCostos<T>(valor: T): T {
  if (Array.isArray(valor)) return valor.map(sinCostos) as T;
  if (valor === null || typeof valor !== "object") return valor;
  return Object.fromEntries(
    Object.entries(valor)
      .filter(([k]) => k !== "costo")
      .map(([k, v]) => [k, k === "repuesto" && typeof v === "string" ? sinMontos(v) : sinCostos(v)])
  ) as T;
}

/** Con qué nombre embeben `usuarios` las consultas de Mantenimiento. */
const PERSONAS = new Set(["changed_by_user", "created_by_user", "assigned_user", "executor"]);

/**
 * Lo mismo, con las personas embebidas en `null`, también adentro de los ítems.
 *
 * `usuarios` es del núcleo y cada uno lee sólo su fila, así que a quien tiene el
 * módulo entero en lectura esos embebidos ya le llegan en `null`. Con el cliente
 * admin llegarían con nombre, y el permiso limitado vería más que el entero.
 */
export function sinPersonas<T>(valor: T): T {
  if (Array.isArray(valor)) return valor.map(sinPersonas) as T;
  if (valor === null || typeof valor !== "object") return valor;
  return Object.fromEntries(
    Object.entries(valor).map(([k, v]) => [k, PERSONAS.has(k) ? null : sinPersonas(v)])
  ) as T;
}
