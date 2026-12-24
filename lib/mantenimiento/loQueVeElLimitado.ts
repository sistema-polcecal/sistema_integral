import { repuestoSinElCosto } from "./costoEnRepuesto";

/**
 * Lo que se le saca a un permiso de Mantenimiento limitado a secciones.
 *
 * Con él se lee por el cliente admin (`lecturaDeMantenimiento`), así que RLS no
 * recorta nada: lo que no debe ver se saca acá, **en el servidor**, antes de
 * contestar.
 */

/**
 * Una orden sin lo que costó. El monto está en dos lugares: la columna `costo`
 * y el texto de `repuesto`, donde lo escribe el cuaderno del contratista.
 *
 * Un monto tipeado a mano en `repuesto` no se saca: no se distingue con certeza
 * de un repuesto, y recortar de más borraría lo que alguien escribió.
 */
export function otSinCosto<T extends Record<string, unknown>>(orden: T): Omit<T, "costo"> {
  const { costo, ...resto } = orden;
  if (typeof resto.repuesto !== "string" || costo === null || costo === undefined) return resto;
  return { ...resto, repuesto: repuestoSinElCosto(Number(costo), resto.repuesto) };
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
