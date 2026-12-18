/**
 * Mover varios pedidos de una sola vez: qué entra y qué se queda afuera.
 *
 * Medido contra producción hay 197 pedidos aprobados sin ordenar, el más viejo
 * con 414 días, y moverlos de a diez cuesta diez viajes por un diálogo. Esto es
 * la decisión pura de esa acción; la ruta y la pantalla la usan las dos, para
 * que la casilla no aparezca sobre algo que el servidor va a rechazar.
 *
 * ── QUÉ PASOS ENTRAN, Y POR QUÉ ESE CORTE ───────────────────────────────────
 *
 * Entra el paso que **no necesita ningún dato que hoy se carga en el diálogo**.
 * Eso ya está escrito en `REQUISITOS` (lo que hace falta tener para pasar a
 * cada estado) y acá se lee de ahí en vez de copiarlo: pasar a `PARA_COMPRAR`
 * pide a quién le toca aprobar y pasar a `PEDIDO` pide proveedor y costos, así
 * que esos dos destinos quedan afuera. Una segunda lista de «qué pasos piden
 * datos» sería una máquina de estados duplicada, y la primera vez que alguien
 * agregue un estado a una de las dos, la otra miente.
 *
 * Tampoco hay copia de `SIGUIENTE_ESTADO`: se importa el mismo que usa la
 * pantalla.
 */

import { SIGUIENTE_ESTADO, REQUISITOS } from "./constants";
import { puedeAprobarLaCompra } from "./aprobarCompra";
import type { EstadoCompra } from "./types";

export type AccionDeLote = "avanzar" | "a_espera" | "sacar_de_espera";

export const ACCIONES_DE_LOTE: AccionDeLote[] = ["avanzar", "a_espera", "sacar_de_espera"];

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

/** ¿El paso siguiente desde este estado se puede dar sin abrir el diálogo? */
export function entraAlLote(estadoCompra: string): boolean {
  const destino = SIGUIENTE_ESTADO[estadoCompra as EstadoCompra];
  if (!destino) return false;
  return !REQUISITOS[destino];
}

/** A qué estado iría este pedido con esta acción. */
export function destinoDeLote(accion: AccionDeLote, fila: FilaDeLote): EstadoCompra | null {
  if (accion === "avanzar") return SIGUIENTE_ESTADO[fila.estado_compra as EstadoCompra] ?? null;
  if (accion === "a_espera") return "EN_ESPERA";
  // La etapa de la que venía la guarda el servidor al frenarlo; si no hay, el
  // principio, igual que la acción de uno solo.
  return (fila.etapa_previa as EstadoCompra | null) ?? "SIN_INICIAR";
}

/**
 * Por qué este pedido no entra a esta acción, o `null` si entra.
 *
 * Replica lo que ofrece la acción de una fila (`Accion` en la pantalla): un
 * pedido sin aprobar no tiene circuito, uno en espera sólo sale de ahí, y en
 * `PARA_COMPRAR` el paso es de quien lo tiene asignado y de nadie más. El
 * permiso de verdad lo vuelve a comprobar el servidor por cada fila; esto existe
 * para decirle a la persona **antes** cuántos van a quedar afuera.
 */
export function motivoQueNoEntra(
  accion: AccionDeLote,
  fila: FilaDeLote,
  usuarioId: string
): string | null {
  if (fila.estado_aprobacion !== "APROBADA") return "todavía no está aprobado";

  const enEspera = fila.estado_compra === "EN_ESPERA";

  if (accion === "sacar_de_espera") {
    return enEspera ? null : "no está en espera";
  }

  if (enEspera) return "está en espera: primero hay que sacarlo";

  // Sin paso siguiente (pedido, recibido, denegado) tampoco hay nada que frenar.
  if (!SIGUIENTE_ESTADO[fila.estado_compra as EstadoCompra]) {
    return "ya no tiene un paso que dar desde acá";
  }

  if (accion === "a_espera") return null;

  if (!entraAlLote(fila.estado_compra)) {
    return "ese paso pide cargar datos y se hace de a uno";
  }

  if (fila.estado_compra === "PARA_COMPRAR") {
    const veredicto = puedeAprobarLaCompra({
      asignadaA: fila.compra_asignada_a,
      usuarioId,
      // La lista de aprobadores la comprueba el servidor; acá sólo se descarta
      // lo que ya se sabe que no es de esta persona.
      estaEnLaLista: true,
    });
    if (!veredicto.ok) return "la compra la aprueba la persona a la que se le asignó";
  }

  return null;
}

/** Reparte los elegidos entre los que entran y los que quedan afuera, con motivo. */
export function repartirLote(
  accion: AccionDeLote,
  filas: FilaDeLote[],
  usuarioId: string
): { entran: FilaDeLote[]; afuera: QuedaAfuera[] } {
  const entran: FilaDeLote[] = [];
  const afuera: QuedaAfuera[] = [];

  for (const f of filas) {
    const motivo = motivoQueNoEntra(accion, f, usuarioId);
    if (motivo === null) entran.push(f);
    else afuera.push({ id: f.id, nro_ri: f.nro_ri, motivo });
  }

  return { entran, afuera };
}

/** ¿Alguna de las tres acciones sirve para esta fila? Es lo que decide su casilla. */
export function admiteAlgunaAccionDeLote(fila: FilaDeLote, usuarioId: string): boolean {
  return ACCIONES_DE_LOTE.some((a) => motivoQueNoEntra(a, fila, usuarioId) === null);
}
