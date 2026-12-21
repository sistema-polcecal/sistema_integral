/**
 * El reloj de un pedido que ya se hizo y todavía no llegó.
 *
 * Es **otro reloj** y no el de `semaforo.ts` con otros cortes, y la diferencia
 * es lo primero que hay que entender antes de tocar esto.
 *
 * Un pedido que espera a Compras y uno que espera al proveedor no se miden
 * igual. El primero lleva días esperando y eso es un degradé: a los 20 días
 * molesta un poco, a los 100 molesta mucho, y los cortes de 30 y 90 salen de
 * medir cuántos rojos puede atender una persona en una mañana. El segundo
 * tiene una fecha prometida, y lo único que importa de ella es si pasó.
 *
 * ## Por qué no hay ámbar
 *
 * Porque acá el límite es duro. Un ámbar querría decir «llega pronto» o «se
 * pasó hace poco», y las dos cosas piden un corte —¿siete días? ¿tres?— que
 * hoy no se puede medir: no hay histórico de fechas prometidas contra fechas
 * cumplidas, justamente porque esta fecha no se cargaba nunca. Inventarlo
 * sería lo mismo que el CRM ya tiene anotado como supuesto sin medir, y que
 * por eso muestra el monto sin ponderar al lado.
 *
 * Cuando haya un año de fechas cargadas se podrá mirar si hay un tramo que
 * valga la pena separar. Hoy no hay con qué.
 *
 * ## Por qué gris no es verde
 *
 * «No sabemos cuándo llega» es un estado propio, y es el más común: medido el
 * 17/12/2026, 407 de los 413 pedidos abiertos no tenían fecha estimada.
 * Pintarlos de verde diría que están en fecha, que es exactamente lo contrario
 * de lo que pasa — nadie prometió nada. Es la misma regla que gobierna todo
 * este sistema: enlazar al que se le parece es peor que dejar en null.
 *
 * ## La diferencia con `semaforo.ts` que conviene no copiar mal
 *
 * `fecha_estimada_recepcion` es un **`date`**, no un `timestamptz` como la
 * `fecha` del requerimiento. Así que acá no hace falta el truco de
 * `hastaExclusivo` que allá evita que un pedido de hoy a las 13:00 se caiga de
 * los tres colores: una comparación de fechas sin hora no tiene ese borde.
 * Lo que sí hace falta es truncar la hora de `hoy`, que viene de un
 * `new Date()` de la pantalla.
 */

import { fechaEnArgentina } from "@/lib/core/fechas";
import type { ColorDelPedido } from "./semaforo";

/**
 * En qué anda la entrega de un pedido.
 *
 * Tres y no cuatro, y el orden es el de la franja de la pantalla: primero lo
 * que no se sabe, que es el trabajo pendiente.
 */
export type EstadoDeLaEntrega = "sin_fecha" | "en_fecha" | "atrasado";

export const ESTADOS_DE_LA_ENTREGA: readonly EstadoDeLaEntrega[] = [
  "sin_fecha",
  "en_fecha",
  "atrasado",
];

export const ETIQUETA_DE_LA_ENTREGA: Record<EstadoDeLaEntrega, string> = {
  sin_fecha: "sin fecha",
  en_fecha: "en fecha",
  atrasado: "atrasado",
};

/**
 * El color de cada uno.
 *
 * `gris` no es un `ColorDelPedido`: es propio de este reloj, y existe porque
 * «no hay fecha» no puede compartir color con «está en fecha».
 */
export const COLOR_DE_LA_ENTREGA: Record<EstadoDeLaEntrega, "gris" | ColorDelPedido> = {
  sin_fecha: "gris",
  en_fecha: "verde",
  atrasado: "rojo",
};

/**
 * En qué anda la entrega de este pedido, mirado desde `hoy`.
 *
 * `fechaEstimada` es lo que dice la columna: `null` o cadena vacía quieren
 * decir lo mismo —nadie la cargó— y las dos caen en `sin_fecha`.
 */
export function estadoDeLaEntrega(
  fechaEstimada: string | null | undefined,
  hoy: Date
): EstadoDeLaEntrega {
  if (!fechaEstimada) return "sin_fecha";
  return fechaEstimada < diaDe(hoy) ? "atrasado" : "en_fecha";
}

/**
 * El día de `hoy` en `YYYY-MM-DD`, para comparar contra un `date` de Postgres.
 *
 * **En hora de Argentina y no en UTC**, que es lo contrario de lo que hace
 * `aMedianoche` en `semaforo.ts`, y la diferencia está buscada. Pasadas las
 * 21:00 de Argentina `toISOString()` ya dice el día siguiente: con UTC, un
 * pedido prometido para hoy se pintaba de rojo **el día mismo**, tres horas
 * por día, todos los días. Allá un día de corrimiento cae adentro de una
 * banda de 30 o 90 y no cambia ningún color; acá el límite es duro y el borde
 * es justo lo que se mira cuando alguien dice que el número está mal.
 *
 * Los conteos de la franja y el texto de cada fila salen los dos de acá, así
 * que no pueden discrepar entre sí.
 */
export function diaDe(hoy: Date): string {
  return fechaEnArgentina(hoy);
}
