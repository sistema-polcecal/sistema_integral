/**
 * Qué requerimientos pasaron a PEDIDO en esta sincronización y hay que mandar a
 * Odoo.
 *
 * ## Por qué existe: el disparador estaba donde el flujo no pasa
 *
 * La orden de compra en Odoo se creaba desde la ruta `PATCH` del requerimiento,
 * al pasar el estado a PEDIDO desde el sistema. En la práctica **eso no pasa
 * nunca**. Medido el 02/10/2026 sobre el historial completo:
 *
 * - Desde que el push existe (11/09) hubo **66 transiciones a PEDIDO** y
 *   **ninguna** generó orden.
 * - Las 66 tienen `usuario_nombre` en null: las registró el trigger
 *   `compras_requerimientos_log_estado`, que anota **todo** cambio de estado,
 *   venga de la app o de la planilla.
 * - 65 de las 66 **no tienen `costo_iva`**, y la ruta de la app rechaza esa
 *   transición con un 409 antes de tocar nada.
 * - Ninguna tiene `fecha_pedido`, que esa ruta escribe desde el 19/08.
 *
 * O sea que el estado llega a PEDIDO **por la sincronización con la planilla**,
 * que escribe `estado_compra` directo y no sabe nada de Odoo. Las únicas dos
 * órdenes que existen son de la prueba del 11/09.
 *
 * ## Qué hace esto, y qué no
 *
 * Decide a cuáles se les crea la orden. **Es pura a propósito**: la regla de
 * "esto se manda a la contabilidad real del grupo" no puede vivir dentro de un
 * bucle de 2.000 filas sin poder probarla.
 *
 * Lo que **no** hace es tocar el pasado. Mira transiciones, no estados, así que
 * los 119 requerimientos que hoy están en PEDIDO con todos los datos y sin
 * orden **no se mandan solos**: aparecieron antes de que esto existiera y
 * mandarlos es una decisión de alguien, no de un cron.
 */

import type { EstadoCompra } from "./types";
import type { ItemQueEspera } from "@/lib/core/avisoAlInstante";

/** Lo que hace falta saber de un requerimiento para decidir. */
export interface RequerimientoParaLaOrden {
  nro_ri: number;
  estado_compra: EstadoCompra | null;
  proveedor_id: string | null;
  costo_iva: number | null;
  empresa_id: string | null;
  paga_ambas: boolean;
}

export interface Reparto {
  /** Las que se mandan a Odoo en esta corrida. */
  aCrear: number[];
  /**
   * Pasaron a PEDIDO pero les falta algo para armar la orden. No es un fallo:
   * la planilla suele marcar PEDIDO antes de que se cargue el costo.
   */
  sinDatos: { nro_ri: number; falta: string }[];
  /**
   * Pasaron el tope de la corrida. **No se pierden**: quien llama les deja el
   * pendiente anotado, que es lo que las hace visibles y reintentables desde la
   * ficha.
   */
  postergadas: number[];
}

/**
 * Cuántas órdenes como mucho por corrida.
 *
 * Crear una orden **escribe en la contabilidad real del grupo**, así que una
 * edición masiva en la planilla no puede convertirse en doscientas órdenes sin
 * que nadie lo decida. El ritmo real son ~3 transiciones a PEDIDO por día —66
 * en tres semanas—, así que diez por corrida es muy holgado para lo normal y
 * corta lo anormal.
 *
 * El otro motivo es el reloj: cada push son varios segundos contra Odoo Online
 * y la sincronización corre dentro de una función con tiempo límite.
 */
export const TOPE_POR_CORRIDA = 10;

/** Qué le falta a un requerimiento para poder armarle la orden, o `null`. */
export function loQueFaltaParaLaOrden(r: RequerimientoParaLaOrden): string | null {
  const falta: string[] = [];

  if (!r.proveedor_id) falta.push("el proveedor");
  // Sin costo la orden saldría en cero, que es peor que no tenerla: queda una
  // orden en la contabilidad que parece real y no lo es.
  if (r.costo_iva === null || r.costo_iva <= 0) falta.push("el costo");
  // Sin empresa no se sabe a cuál de las dos contabilidades va.
  if (!r.empresa_id && !r.paga_ambas) falta.push("la empresa que paga");

  return falta.length ? falta.join(", ") : null;
}

/**
 * Las que **pasaron** a PEDIDO en esta corrida.
 *
 * Transición y no estado: comparar contra lo que había es lo que hace que esto
 * no mande el pasado. Un requerimiento que ya estaba en PEDIDO antes de la
 * sincronización no entra, aunque no tenga orden.
 */
export function lasQuePasaronAPedido(
  escritas: { nro_ri: number; estado_compra?: unknown }[],
  previas: Map<number, { estado_compra: EstadoCompra }>
): number[] {
  return escritas
    .filter(
      (f) =>
        f.estado_compra === "PEDIDO" && previas.get(f.nro_ri)?.estado_compra !== "PEDIDO"
    )
    .map((f) => f.nro_ri);
}

/**
 * La fecha de pedido que le toca a esta fila, o `null` si no hay que escribir.
 *
 * Vive pegada a `lasQuePasaronAPedido` porque es la misma pregunta —«¿pasó a
 * PEDIDO en esta corrida?»— con una condición más. La diferencia es que
 * aquélla contesta por lote, para armar las órdenes de Odoo, y ésta por fila,
 * porque la fecha viaja adentro del mismo `upsert` que escribe el estado.
 *
 * ## Es el día en que el SdG se enteró, no el día del pedido
 *
 * No hay forma de saber el segundo. La planilla no tiene columna de fecha de
 * pedido —su mapa sólo trae `FECHA`, la del requerimiento, y `FECHA DE
 * REQUERIMIENTO`, la de necesidad— y el `date_order` de la orden de Odoo lo
 * escribe el propio SdG con la hora de creación. Cualquier cuenta de «cuánto
 * tardó el proveedor» que arranque de acá está midiendo desde que la planilla
 * lo dijo, y conviene saberlo antes de publicar el número.
 *
 * Esto existe porque la columna estaba vacía en los 2.386 requerimientos del
 * sistema: la ruta que la escribe existe desde el 19/08/2026 y nunca disparó,
 * porque los 413 que están en PEDIDO entraron por la planilla —413 de 413— y
 * ahí el estado lo escribe la sincronización. Es el mismo agujero que el
 * 02/10/2026 dejó sin crear ninguna orden de Odoo, tapado en el mismo lugar.
 *
 * ## No pisa la que ya había
 *
 * Misma regla que la ruta, que sólo escribe con `!actual.fecha_pedido`. Un RI
 * puede entrar a PEDIDO dos veces —se compró, volvió a comparativa y se pidió
 * de nuevo—, y ahí pisar la fecha diría que se pidió hoy algo que se pidió en
 * septiembre. Para que esta guarda sirva, `fecha_pedido` tiene que venir en el
 * `select` con el que la sincronización arma su mapa de lo previo.
 *
 * Devolver `null` quiere decir **no escribir nada**, que no es lo mismo que
 * escribir `null`: quien la llama arma un spread condicional, porque
 * `fecha_pedido` no está en el payload del `upsert` y mandarla vacía borraría
 * la fecha de los RI que ya la tengan.
 */
export function fechaDePedidoDeLaFila(
  estadoNuevo: unknown,
  estadoPrevio: EstadoCompra | null | undefined,
  fechaPedidoGuardada: string | null | undefined,
  hoy: string
): string | null {
  if (estadoNuevo !== "PEDIDO") return null;
  if (estadoPrevio === "PEDIDO") return null;
  if (fechaPedidoGuardada) return null;
  return hoy;
}

/**
 * La fecha de pedido que dicen las órdenes de Odoo de un requerimiento.
 *
 * Para los que ya estaban en PEDIDO antes de que `fechaDePedidoDeLaFila`
 * existiera: los que tienen orden de compra tienen con qué contestar sin
 * preguntarle a nadie, y los demás quedan sin fecha a propósito.
 *
 * ## Por qué `created_at` y no una lectura de Odoo
 *
 * El SdG crea la orden con `date_order: fechaParaOdoo(contexto.ahora)` —ver
 * `lib/odoo/ordenDeCompra.ts`— y escribe la fila de `compras_odoo_ordenes` en
 * el mismo request. Son el mismo instante, así que ir a buscar el `date_order`
 * a Odoo sería una llamada de red para traer un número que ya está en la base.
 *
 * Medido el 17/12/2026 sobre los 23 requerimientos en PEDIDO con orden: las
 * órdenes se crearon entre 0 y 43 días después del requerimiento, mediana 7, y
 * todas después del 06/10 — o sea todas las creó la sincronización en el
 * momento de la transición, ya con el disparador arreglado. Es un proxy sano
 * de «el día que la planilla dijo PEDIDO».
 *
 * ## La trampa que no se puede distinguir desde acá
 *
 * Si alguien apretó la puesta al día masiva de `/compras/odoo/pendientes`, esa
 * orden lleva la fecha del botón y no la del pedido — la ruta manda pedidos
 * viejos y Odoo les pone `date_order` de hoy, que es por qué esa pantalla tiene
 * un corte por fecha. Desde los datos no hay forma de separar una cosa de la
 * otra. Esta función devuelve el día en que se creó la orden y no pretende
 * otra cosa.
 *
 * **La primera y no la última**: un RI que pagan las dos empresas genera una
 * orden en cada contabilidad, creadas en el mismo request con segundos de
 * diferencia. La que marca cuándo se pidió es la primera.
 */
export function fechaDePedidoDeLasOrdenes(ordenes: { created_at: string }[]): string | null {
  if (ordenes.length === 0) return null;
  const primera = ordenes.reduce((a, b) => (a.created_at <= b.created_at ? a : b));
  return primera.created_at.slice(0, 10);
}

/**
 * Reparte los candidatos entre las que se mandan, las que no tienen con qué, y
 * las que quedan para la próxima.
 *
 * El orden importa: primero se descarta lo que no se puede armar y recién
 * después se aplica el tope. Al revés, diez requerimientos sin costo gastarían
 * el cupo de la corrida y dejarían afuera a los que sí se podían mandar.
 */
export function repartirLasOrdenes(
  candidatos: RequerimientoParaLaOrden[],
  tope: number = TOPE_POR_CORRIDA
): Reparto {
  const sinDatos: Reparto["sinDatos"] = [];
  const listos: number[] = [];

  for (const r of candidatos) {
    const falta = loQueFaltaParaLaOrden(r);
    if (falta) sinDatos.push({ nro_ri: r.nro_ri, falta });
    else listos.push(r.nro_ri);
  }

  // Los más viejos primero, que es como llegan de la planilla: si hay que
  // postergar a alguien, que sea al que recién entra y no al que espera hace
  // más tiempo.
  listos.sort((a, b) => a - b);

  return { aCrear: listos.slice(0, tope), sinDatos, postergadas: listos.slice(tope) };
}

/**
 * Las que **nacen** esperando la aprobación de alguien, en esta corrida.
 *
 * Gemela de `lasQuePasaronAPedido` y sobre los mismos dos argumentos: lo que
 * esta corrida escribió, contra lo que ya había. Lo que importa es "nace" —un
 * requerimiento que ya estaba pendiente ayer no interrumpe a nadie hoy, para
 * eso está el resumen de las 8:30—, y de ahí sale gratis que no haga falta
 * recordar a quién se le avisó qué: la corrida siguiente ve estas filas como
 * existentes.
 *
 * Los dos estados que esperan son los mismos dos que cuenta la campana en
 * `lib/home/avisosDeUsuario.ts`. No se eligen de nuevo acá a propósito: lo que
 * interrumpe y lo que la pantalla muestra no pueden decir cosas distintas.
 */
export function lasQueNacenEsperando(
  escritas: { nro_ri: number; descripcion?: unknown; estado_aprobacion?: unknown }[],
  previas: Map<number, unknown>
): ItemQueEspera[] {
  return escritas
    .filter(
      (f) =>
        !previas.has(f.nro_ri) &&
        (f.estado_aprobacion === "PENDIENTE" || f.estado_aprobacion === "EN_REVISION")
    )
    .map((f) => {
      const texto = String(f.descripcion ?? "").trim();
      return {
        etiqueta: `RI ${f.nro_ri}`,
        // `(sin descripción)` es el relleno que pone el importador cuando la
        // celda vino vacía. Escribirlo en una notificación sería ocupar el
        // renglón útil con un cartel que no dice nada.
        descripcion: texto && texto !== "(sin descripción)" ? texto : null,
      };
    });
}
