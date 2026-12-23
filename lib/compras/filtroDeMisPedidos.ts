/**
 * El filtro de `/mis-pedidos`, en un solo lugar.
 *
 * ## Por qué vive acá y no adentro del componente
 *
 * Nació adentro de `MisPedidosClient.tsx` con esta advertencia escrita al lado,
 * que sigue valiendo: «son cuatro consultas sobre el mismo conjunto —una lista
 * y tres conteos— y si el filtro se escribe cuatro veces, tarde o temprano una
 * se queda vieja y la franja empieza a contar algo que la lista no muestra».
 *
 * Ahora son **ocho**: la lista, siete conteos y la ruta que baja el reporte. Y
 * la octava corre en el servidor, así que ni siquiera puede compartir una
 * función local. De ahí la mudanza.
 *
 * ## El tipo es estructural a propósito
 *
 * `Filtrable` pide los métodos que se usan y nada más, así que el constructor
 * de consultas de Supabase lo cumple sin tener que importar
 * `PostgrestFilterBuilder`, que es un interno de la librería y cambia de firma
 * entre versiones.
 *
 * ## Las dos mitades, y por qué están separadas
 *
 * Antes una sola función ponía el conjunto —los cuatro estados y el descarte de
 * las denegadas— **junto con** el rango de fechas del color. Están partidas
 * porque los chips cuentan cruzado: los de color cuentan dentro del estado
 * elegido y los de estado dentro del color, así que cada mitad tiene que poder
 * aplicarse sin la otra.
 */

import {
  ESPERAN_A_COMPRAS,
  rangoDeColor,
  type ColorDelPedido,
} from "@/lib/compras/semaforo";
import { diaDe, type EstadoDeLaEntrega } from "@/lib/compras/relojDelPedido";

/** Lo que una consulta de Supabase tiene que saber hacer para encadenar esto. */
export interface Filtrable {
  in(columna: string, valores: readonly (string | number)[]): Filtrable;
  eq(columna: string, valor: string | number): Filtrable;
  neq(columna: string, valor: string | number): Filtrable;
  or(filtro: string): Filtrable;
  gte(columna: string, valor: string): Filtrable;
  lt(columna: string, valor: string): Filtrable;
  is(columna: string, valor: null): Filtrable;
  /**
   * `nullsFirst` es opcional porque sólo lo necesita el orden por fecha
   * prometida: ahí los sin fecha son mayoría y sin mandarlos al fondo se
   * adueñan de la página 1.
   */
  order(columna: string, o: { ascending: boolean; nullsFirst?: boolean }): Filtrable;
  range(desde: number, hasta: number): PromiseLike<{ data: unknown; count: number | null; error: { message: string } | null }>;
  then: PromiseLike<{ count: number | null }>["then"];
}

/**
 * Los cuatro estados en los que el pedido todavía depende de Compras.
 *
 * Se deriva de `ESPERAN_A_COMPRAS` y no se copia: con dos listas, agregar un
 * quinto estado hace que el punto aparezca en renglones que los chips no
 * cuentan y que el filtro no devuelve, sin que nada lo note.
 */
export type EstadoQueEspera = "SIN_INICIAR" | "EN_COMPARATIVA" | "PARA_COMPRAR" | "APROBADO";

export const ESTADOS_QUE_ESPERAN = ESPERAN_A_COMPRAS as readonly EstadoQueEspera[];

/** El recorte que la persona está mirando. */
export interface RecorteDeMisPedidos {
  alcance: "mios" | "todos";
  /** Las áreas de quien mira. Sólo se usan con alcance «mios». */
  misAreas: string[];
  busqueda: string;
  color: ColorDelPedido | null;
  estado: EstadoQueEspera | null;
  /**
   * El tramo del reloj de la entrega, para los que ya se pidieron.
   *
   * Es **otra población** y no otro filtro sobre la misma: `color` y `estado`
   * recortan lo que espera a Compras, y esto recorta lo que espera al
   * proveedor. Los dos conjuntos no se cruzan, y por eso la pantalla suelta
   * uno al elegir el otro.
   */
  entrega: EstadoDeLaEntrega | null;
}

/**
 * Si eso que llegó es uno de los cuatro.
 *
 * Existe por la querystring de la ruta del reporte: ahí el estado lo escribe
 * quien quiera, y un valor cualquiera metido en un `.in()` devolvería un
 * reporte vacío que parece un reporte sin nada trabado. Lo que no pasa por acá
 * es `null`, y `null` quiere decir «los cuatro».
 */
export function esEstadoQueEspera(v: string | null | undefined): v is EstadoQueEspera {
  return ESTADOS_QUE_ESPERAN.includes(v as EstadoQueEspera);
}

/** De quién son los pedidos y qué se buscó. */
export function conAlcanceYBusqueda(q: Filtrable, r: RecorteDeMisPedidos): Filtrable {
  let f = q;
  // Un `.in()` de nueve áreas como mucho: no es el `.in()` de mil ids que
  // arma una URL que PostgREST rechaza.
  if (r.alcance === "mios") f = f.in("area_id", r.misAreas);

  if (r.busqueda) {
    // Un número suelto se busca como N° de RI, que es como lo pide la gente.
    const comoNumero = Number(r.busqueda);
    if (Number.isInteger(comoNumero) && comoNumero > 0) {
      f = f.eq("nro_ri", comoNumero);
    } else {
      // Los cuatro caracteres que cortan la expresión del `or` y hacen que
      // PostgREST conteste 400 sin decir por qué.
      const t = `%${r.busqueda.replace(/[%,()]/g, " ")}%`;
      f = f.or(`descripcion.ilike.${t},codigo.ilike.${t},solicitante_nombre.ilike.${t}`);
    }
  }
  return f;
}

/**
 * El conjunto: lo que espera a Compras, con o sin un estado elegido.
 *
 * El `neq` va **siempre**, también cuando se eligió un estado. Un pedido que
 * gerencia denegó no espera a Compras aunque su `estado_compra` siga diciendo
 * `SIN_INICIAR`, y sin este descarte ese estado cuenta 41 donde la franja
 * cuenta 14.
 */
export function conLoQueEspera(q: Filtrable, estado: EstadoQueEspera | null): Filtrable {
  return q
    .in("estado_compra", estado ? [estado] : ESTADOS_QUE_ESPERAN)
    .neq("estado_aprobacion", "DENEGADA");
}

/**
 * El rango de fechas de un color, y nada más.
 *
 * El borde de arriba va con `.lt()` y no con `.lte()`. `fecha` es un
 * `timestamptz` —los RI cargados en la app llevan hora— y un `.lte` contra una
 * fecha sin hora compara contra las 00:00 de ese día: un pedido de ese mismo
 * día a las 13:00 se caía de los tres colores a la vez.
 */
export function conColor(q: Filtrable, color: ColorDelPedido, hoy: Date): Filtrable {
  const { desde, hastaExclusivo } = rangoDeColor(color, hoy);
  let f = q;
  if (desde) f = f.gte("fecha", desde);
  if (hastaExclusivo) f = f.lt("fecha", hastaExclusivo);
  return f;
}

/**
 * Lo trabado: el conjunto acotado siempre, más lo que la persona eligió.
 *
 * Es lo que usa la ruta del reporte, que es de trabados aunque la pantalla no
 * tenga ningún filtro puesto.
 */
export function conLoTrabado(q: Filtrable, r: RecorteDeMisPedidos, hoy: Date): Filtrable {
  const base = conLoQueEspera(conAlcanceYBusqueda(q, r), r.estado);
  return r.color ? conColor(base, r.color, hoy) : base;
}

/**
 * Lo que ya se pidió y todavía no llegó, en el tramo que se pide.
 *
 * Es el gemelo de `conLoQueEspera` + `conColor` para la otra mitad del
 * circuito. Tres diferencias con aquél, y ninguna es cosmética:
 *
 * - El estado es **uno solo** (`PEDIDO`) y va con `.eq()` y no con `.in()`.
 * - `fecha_estimada_recepcion` es un `date`, así que el corte es una
 *   comparación de fechas sin hora y no hace falta el `hastaExclusivo` que
 *   `rangoDeColor` necesita para la `fecha` del requerimiento.
 * - `sin_fecha` se filtra por el nulo y no por un rango: es el caso más
 *   común —407 de 413 el día que esto se escribió— y es el único que esta
 *   pantalla puede ayudar a resolver.
 *
 * El `.neq()` de las denegadas está acá por lo mismo que en `conLoQueEspera`:
 * las dos columnas de estado son independientes, y un pedido que gerencia
 * denegó no está esperando llegar aunque su `estado_compra` diga PEDIDO.
 */
export function conLoPedido(q: Filtrable, entrega: EstadoDeLaEntrega, hoy: Date): Filtrable {
  const base = q.eq("estado_compra", "PEDIDO").neq("estado_aprobacion", "DENEGADA");
  if (entrega === "sin_fecha") return base.is("fecha_estimada_recepcion", null);
  const dia = diaDe(hoy);
  return entrega === "atrasado"
    ? base.lt("fecha_estimada_recepcion", dia)
    : base.gte("fecha_estimada_recepcion", dia);
}

/**
 * Lo que muestra la lista de la pantalla.
 *
 * Sin color ni estado **no acota el conjunto**: esta pantalla también sirve
 * para buscar si alguien ya pidió lo mismo, y eso necesita ver los `RECIBIDO`.
 * En cuanto hay un filtro del semáforo, es lo mismo que `conLoTrabado`.
 *
 * **La entrega gana sobre el color y el estado**, y no se suma: son dos
 * poblaciones excluyentes —lo que espera a Compras y lo que espera al
 * proveedor—, así que aplicar las dos devolvería siempre una lista vacía. La
 * pantalla ya suelta una al elegir la otra; esto es la red por si alguna vez
 * llegaran las dos puestas, y elige mostrar algo antes que nada.
 */
export function conElRecorte(q: Filtrable, r: RecorteDeMisPedidos, hoy: Date): Filtrable {
  if (r.entrega) return conLoPedido(conAlcanceYBusqueda(q, r), r.entrega, hoy);
  if (!r.color && !r.estado) return conAlcanceYBusqueda(q, r);
  return conLoTrabado(q, r, hoy);
}
