/**
 * Mover varios pedidos de una sola vez: qué entra y qué se queda afuera.
 *
 * Medido contra producción hay 197 pedidos aprobados sin ordenar, el más viejo
 * con 414 días, y moverlos de a diez cuesta diez viajes por un diálogo. Esto es
 * la decisión pura de esa acción; la ruta y la pantalla la usan las dos, para
 * que la casilla no aparezca sobre algo que el servidor va a rechazar.
 *
 * ── EL LOTE NO AVANZA DE ETAPA, Y ESO ES A PROPÓSITO ────────────────────────
 *
 * Las acciones de lote son dos —frenar y destrabar— y ninguna mueve el pedido
 * al paso siguiente. `entraAlLote` sigue acá porque es la que dice **qué pasos
 * podrían moverse en lote el día que haya uno**, y el porqué está en su
 * comentario.
 *
 * Tampoco hay copia de `SIGUIENTE_ESTADO`: se importa el mismo que usa la
 * pantalla.
 */

import { SIGUIENTE_ESTADO, REQUISITOS } from "./constants";
import type { EstadoCompra } from "./types";

export type AccionDeLote = "a_espera" | "sacar_de_espera";

export const ACCIONES_DE_LOTE: AccionDeLote[] = ["a_espera", "sacar_de_espera"];

/** Lo que hace falta saber de un pedido para decidir si entra. */
export interface FilaDeLote {
  id: string;
  nro_ri: number | null;
  estado_compra: string;
  estado_aprobacion: string;
  etapa_previa: string | null;
  compra_asignada_a: string | null;
}

export interface QuedaAfuera {
  id: string;
  nro_ri: number | null;
  motivo: string;
}

/**
 * Los destinos que **no se mueven en lote aunque no pidan ningún dato**.
 *
 * Aprobar la compra (`APROBADO`) se hace de a una, por dos razones. El
 * diálogo de ese paso existe para mostrar una advertencia —se aprueba sin
 * comparativa— y no para pedir un campo, y un camino en lote que la saltea
 * deja a la persona sin lo que necesitaba tener delante: por eso la regla de
 * arriba es «lo que el diálogo aporta», y una advertencia cuenta igual que un
 * campo. Y `compra_aprobada_por` y `compra_aprobada_en` no vuelven una vez
 * pisados: aprobar dos veces borra quién decidió y cuándo.
 * Si alguien quiere «arreglar» esto y sumarlo al lote, que antes lea eso.
 *
 * Denegar no está en el recorrido: `DENEGADO` no es el destino de ninguna
 * acción de lote (se decide por `estado_aprobacion`, en la ficha).
 */
const DESTINOS_DE_A_UNO: EstadoCompra[] = ["APROBADO"];

/**
 * ¿El paso siguiente desde este estado se puede dar sin abrir el diálogo?
 *
 * Entra el paso que **no necesita ningún dato que hoy se carga en el diálogo**.
 * Eso ya está escrito en `REQUISITOS` (lo que hace falta tener para pasar a
 * cada estado) y acá se lee de ahí en vez de copiarlo: pasar a `PARA_COMPRAR`
 * pide a quién le toca aprobar y pasar a `PEDIDO` pide proveedor y costos, así
 * que esos dos destinos quedan afuera. Una segunda lista de «qué pasos piden
 * datos» sería una máquina de estados duplicada, y la primera vez que alguien
 * agregue un estado a una de las dos, la otra miente.
 *
 * ── HOY NO LA LLAMA NINGUNA ACCIÓN DE LOTE, Y NO ES UN OLVIDO ───────────────
 *
 * **El lote no ofrece «avanzar».** Pasado por este filtro y por
 * `DESTINOS_DE_A_UNO`, de los cuatro pasos de `SIGUIENTE_ESTADO` sobrevive uno
 * solo: `SIN_INICIAR → EN_COMPARATIVA`. Y ése ya lo hace el botón «Pasar a
 * comparativa», que es el que tiene **la cadencia medida**: su ruta
 * (`compras/requerimientos/pasar-a-comparativa`) anota el pendiente de todos
 * antes de tocar Google, exporta sólo diez por vez, espera un segundo entre
 * una y otra y comparte un solo caché de Sheets para la tanda, porque ubicar
 * la fila de un pedido lee la columna de números del master —1.885 filas— y
 * son unas seis escrituras por pedido: ocho seguidas agotan la cuota de golpe.
 * Un segundo camino a la planilla sin esa cadencia es riesgo nuevo, y el
 * objetivo era ahorrar clics **sin** riesgo nuevo.
 *
 * Esto se queda escrito porque el día que `SIGUIENTE_ESTADO` crezca un paso
 * que no pida datos, acá está la regla de qué puede moverse de a muchos. Lo
 * que no se puede hacer es volver a enchufarlo al lote **sin** traerse esa
 * cadencia.
 */
export function entraAlLote(estadoCompra: string): boolean {
  const destino = SIGUIENTE_ESTADO[estadoCompra as EstadoCompra];
  if (!destino) return false;
  if (DESTINOS_DE_A_UNO.includes(destino)) return false;
  return !REQUISITOS[destino];
}

/** A qué estado iría este pedido con esta acción. */
export function destinoDeLote(accion: AccionDeLote, fila: FilaDeLote): EstadoCompra | null {
  if (accion === "a_espera") return "EN_ESPERA";
  // La etapa de la que venía la guarda el servidor al frenarlo; si no hay, el
  // principio, igual que la acción de uno solo.
  return (fila.etapa_previa as EstadoCompra | null) ?? "SIN_INICIAR";
}

/**
 * Por qué este pedido no entra a esta acción, o `null` si entra.
 *
 * Replica lo que ofrece la acción de una fila (`Accion` en la pantalla): un
 * pedido sin aprobar no tiene circuito y uno en espera sólo sale de ahí.
 *
 * **No comprueba permisos de persona**, y no hace falta: ninguna de las dos
 * acciones avanza de etapa, así que el único paso que es de quien lo tiene
 * asignado —aprobar desde `PARA_COMPRAR`— no está en el recorrido. Esa regla
 * vive en la pantalla, que ofrece el botón sólo a quien corresponde, y en
 * `puedeAprobarLaCompra` del lado del servidor; además el `PATCH` que llama la
 * ruta vuelve a decidir por fila. Esto existe para decirle a la persona
 * **antes** cuántos van a quedar afuera.
 */
export function motivoQueNoEntra(accion: AccionDeLote, fila: FilaDeLote): string | null {
  if (fila.estado_aprobacion !== "APROBADA") return "todavía no está aprobado";

  const enEspera = fila.estado_compra === "EN_ESPERA";

  if (accion === "sacar_de_espera") {
    if (!enEspera) return "no está en espera";
    // Volver a APROBADO el PATCH lo toma por una aprobación nueva.
    if (DESTINOS_DE_A_UNO.includes(destinoDeLote(accion, fila)!)) {
      return "volvería a aprobar la compra y eso se hace de a uno";
    }
    return null;
  }

  if (enEspera) return "está en espera: primero hay que sacarlo";

  // Sin paso siguiente (pedido, recibido, denegado) no hay etapa abierta y no
  // tiene sentido frenarlo.
  if (!SIGUIENTE_ESTADO[fila.estado_compra as EstadoCompra]) {
    return "ya no tiene una etapa abierta que frenar";
  }

  return null;
}

/**
 * Cuántos pedidos entran en una tanda.
 *
 * Primera estimación sin medir: cada id escribe en la planilla y eso tarda.
 * Lo que lo cambiaría es medir cuánto tarda un id real. Vive acá y no en la
 * ruta para que la pantalla no prometa un número que la ruta rechaza.
 */
export const MAXIMO_POR_TANDA = 25;

/**
 * Reparte los elegidos entre los que entran y los que quedan afuera, con motivo.
 *
 * Lo que pasa del tope de la tanda queda afuera **con su motivo** y no se
 * pierde: es el mismo tipo de «afuera» que el resto, y la barra lo cuenta igual.
 */
export function repartirLote(
  accion: AccionDeLote,
  filas: FilaDeLote[]
): { entran: FilaDeLote[]; afuera: QuedaAfuera[] } {
  const entran: FilaDeLote[] = [];
  const afuera: QuedaAfuera[] = [];

  for (const f of filas) {
    const motivo = motivoQueNoEntra(accion, f);
    if (motivo !== null) afuera.push({ id: f.id, nro_ri: f.nro_ri, motivo });
    else if (entran.length >= MAXIMO_POR_TANDA) {
      afuera.push({ id: f.id, nro_ri: f.nro_ri, motivo: "pasa del tope de la tanda: va en otra" });
    } else entran.push(f);
  }

  return { entran, afuera };
}

/**
 * ¿Alguna acción de lote sirve para esta fila? Es lo que decide su casilla.
 *
 * Sin número a propósito: la cuenta sale de `ACCIONES_DE_LOTE`, que es lo que
 * esta función recorre. Decía «las tres» y quedó en dos el día que salió
 * `avanzar`.
 */
export function admiteAlgunaAccionDeLote(fila: FilaDeLote): boolean {
  return ACCIONES_DE_LOTE.some((a) => motivoQueNoEntra(a, fila) === null);
}
