import type { EstadoAprobacion, EstadoCompra, Prioridad } from "./types";
import { fechaDePedidoDeLaFila } from "./ordenesDesdeLaPlanilla";

/**
 * Qué se guarda cuando la planilla vuelve a traer un requerimiento que ya
 * existe.
 *
 * La regla es una sola: **lo que la planilla no dice no se pisa.** Una celda
 * vacía casi nunca significa "vacialo"; significa que ese dato no vive ahí. El
 * valor por defecto queda sólo para un RI que no existía.
 *
 * Estaba repetida en cinco columnas del `upsert` de `importarDesdeSheets`, con
 * un `??` en cada una, y cuatro se habían quedado afuera:
 *
 *   * `origen` — un pedido cargado en el sistema pasaba a decir que entró por
 *     la planilla en la primera sincronización que releyera su fila. Es
 *     justamente lo que mide el indicador de `/compras/configuracion` para
 *     decidir cuándo apagar el formulario.
 *   * `prioridad` y quién paga (`empresa_id` y `paga_ambas`) — las elige quien
 *     pide, en el alta, y en la planilla son columnas a mano que recién se
 *     llenan al aprobar.
 *
 * Por qué cada una de las otras cinco se conserva está documentado junto al
 * campo que corresponde, más abajo.
 *
 * Vive acá y no dentro de `sheets.ts` para poder probarla: es una decisión, no
 * una llamada a Google.
 */

/** Lo que la planilla dice de un requerimiento. `null` es "no dice nada". */
export interface DeLaPlanilla {
  prioridad: Prioridad | null;
  estado_aprobacion: EstadoAprobacion | null;
  estado_compra: EstadoCompra | null;
  solicitante_nombre: string | null;
  compra_asignada_a: string | null;
  comparativa_drive_id: string | null;
  /**
   * Quién paga. `null` cuando la celda vino **vacía** o cuando nombró una
   * empresa que el catálogo no tiene: las dos son "la planilla no dijo nada
   * que se pueda usar", no una decisión. Antes `pagaDe("")` devolvía el mismo
   * objeto que una decisión real (`{empresa: null, ambas: false}`), y con eso
   * vacío y decisión se confundían.
   */
  paga: { empresa_id: string | null; ambas: boolean } | null;
  /**
   * El equipo que declaró quien pidió, leído de la hoja de respuestas.
   *
   * `null` es "esta corrida no lo trajo", y eso pasa **siempre** con un pedido
   * cargado en el sistema: no tiene fila en la hoja de respuestas, así que la
   * búsqueda por N° de RI no lo encuentra. Los dos campos salen de la misma
   * celda, así que se deciden juntos: o manda la planilla o manda lo que había.
   */
  equipo: { raw: string | null; id: string | null } | null;
}

/** Lo que el sistema ya sabía del requerimiento. */
export interface LoQueYaHabia {
  prioridad: Prioridad | null;
  estado_aprobacion: EstadoAprobacion;
  estado_compra: EstadoCompra;
  solicitante_nombre: string | null;
  compra_asignada_a: string | null;
  comparativa_drive_id: string | null;
  /** Quién puso ese enlace: `planilla`, `persona` o `sugerida`. */
  comparativa_origen: string | null;
  empresa_id: string | null;
  paga_ambas: boolean;
  origen: string;
  equipo_raw: string | null;
  equipo_id: string | null;
  /** De qué OT nació el pedido. La planilla no lo trae nunca. */
  ot_id: string | null;
  ot_repuesto_id: string | null;
  /**
   * El día en que el SdG se enteró de que el pedido se hizo.
   *
   * La planilla tampoco trae esta columna, pero a diferencia de las otras
   * **se puede estrenar acá**: cuando la fusión decide que el estado pasa a
   * PEDIDO, ése es el momento en que el sistema se entera.
   *
   * Está en este tipo —y no como una clave suelta del literal del upsert—
   * porque eso es lo que impide que se borre sola; el porqué está en el
   * encabezado de `fusionarConLoQueYaHabia`.
   */
  fecha_pedido: string | null;
}

/**
 * Lo que queda para escribir es exactamente lo que el sistema ya sabía: la
 * fusión no agrega ni saca columnas, sólo decide, campo por campo, si gana la
 * planilla o lo que había.
 */
export type Fusionado = LoQueYaHabia;

/**
 * Y por qué el juego de claves fijo no es cosmético: **si una fila del lote
 * lleva una clave que otra no, el upsert borra esa columna en todas las
 * demás.**
 *
 * `supabase-js` arma el parámetro `columns` del POST con la UNIÓN de las
 * claves de todas las filas del lote (`PostgrestQueryBuilder.upsert`, un
 * `reduce` sobre `Object.keys`), y no manda `Prefer: missing=default`, así que
 * PostgREST rellena con NULL toda clave que figure en `columns` y falte en una
 * fila. Con `resolution=merge-duplicates` ese NULL llega al `DO UPDATE SET`.
 *
 * Medido contra la base el 18/12/2026, sin escribir nada: dos filas reales,
 * `fecha` en `columns` porque la traía la primera, omitida en la segunda. La
 * respuesta fue `23502 null value`, y la fila que el error imprime es la
 * segunda, con `fecha` en null. O sea que una clave condicional en el literal
 * del upsert vacía esa columna en las otras 499 filas del lote, en silencio y
 * sin un solo error.
 *
 * Por eso lo que la planilla puede no traer se decide **acá y no allá**: este
 * tipo garantiza por construcción que todas las filas llevan las mismas
 * claves. Es de la misma familia que el `PGRST201` de los embeds ambiguos:
 * no lo ven `tsc` ni los tests, porque lo resuelve PostgREST del otro lado
 * del cable.
 */
export function fusionarConLoQueYaHabia(
  dePlanilla: DeLaPlanilla,
  previo: LoQueYaHabia | undefined,
  /** Hoy en Argentina, para estrenar `fecha_pedido`. */
  hoy: string
): Fusionado {
  return {
    prioridad: dePlanilla.prioridad ?? previo?.prioridad ?? null,
    // Que la planilla no diga nada no significa "sin aprobar" ni "sin
    // iniciar": significa que no se pudo leer. Pisar con el valor por defecto
    // revertía compras ya hechas —15 pasaron de PEDIDO a SIN_INICIAR en una
    // sola corrida—, así que se conserva lo que había y el default queda sólo
    // para un RI que no existía.
    estado_aprobacion: dePlanilla.estado_aprobacion ?? previo?.estado_aprobacion ?? "PENDIENTE",
    estado_compra: dePlanilla.estado_compra ?? previo?.estado_compra ?? "SIN_INICIAR",
    // Sin esto, un RI cargado en la app —que sí sabe quién lo pidió— perdía
    // el nombre en la primera sincronización que releyera su fila, y su autor
    // dejaba de verlo entre los suyos. `solicitante_id` no viaja en este
    // upsert, así que ese no se toca.
    solicitante_nombre: dePlanilla.solicitante_nombre ?? previo?.solicitante_nombre ?? null,
    // Sin esto, un RI que la planilla marca "PARA COMPRAR (NICO)" llegaba a
    // la app sin asignar, y como aprobar la compra es de quien la tiene
    // asignada, no lo podía aprobar nadie. Si el alias no está registrado en
    // /compras/configuracion no se puede resolver, y ahí se conserva lo que
    // hubiera: no saber quién es no es razón para dejar la compra sin nadie
    // que pueda aprobarla.
    compra_asignada_a: dePlanilla.compra_asignada_a ?? previo?.compra_asignada_a ?? null,
    // Se conserva la planilla enlazada si esta vez no se pudo leer el link de
    // la celda: perder el vínculo por una falla de Google dejaría la
    // comparativa sin manera de volver a encontrarla. `comparativa_url` no
    // viaja en este upsert a propósito —se exporta a la celda de la planilla—,
    // así que ésa no se toca.
    comparativa_drive_id: dePlanilla.comparativa_drive_id ?? previo?.comparativa_drive_id ?? null,
    // **El origen sigue siempre al `drive_id`.** Si la celda trae un link, ese
    // enlace lo puso la planilla, aunque antes hubiera una suposición: una
    // afirmación humana le gana a una conjetura.
    //
    // Que lo siga no es cosmético. Si no lo hiciera, un enlace que acaba de
    // poner la celda se quedaría marcado `sugerida`, y eso rompe tres cosas a
    // la vez: la ficha diría que lo eligió el sistema, las cuatro rutas que
    // escriben en el libro de Google se negarían a hacerlo sin motivo, y ese
    // par descripción→libro quedaría fuera del aprendizaje para siempre.
    comparativa_origen: dePlanilla.comparativa_drive_id
      ? "planilla"
      : previo?.comparativa_origen ?? null,
    // Los dos salen de la misma celda, así que se deciden juntos: o manda la
    // planilla o manda lo que había.
    empresa_id: dePlanilla.paga ? dePlanilla.paga.empresa_id : (previo?.empresa_id ?? null),
    paga_ambas: dePlanilla.paga ? dePlanilla.paga.ambas : (previo?.paga_ambas ?? false),
    // Haber entrado por el sistema no se deshace por aparecer después en la
    // planilla: aparecer allá es justamente lo que se quiere que pase.
    origen: previo?.origen === "app" ? "app" : "sheets",
    // El equipo declarado. Es la sexta columna que aprende esta lección, y la
    // aprendió antes de romperse: el equipo se lee de la **hoja de respuestas**
    // uniendo por N° de RI, y un pedido cargado en el sistema no tiene fila
    // ahí. O sea que para todo pedido del sistema la planilla dice `null`
    // **siempre**, no de casualidad: sin esto, el equipo que eligió quien lo
    // cargó se borraba en la primera sincronización y no volvía nunca.
    equipo_raw: dePlanilla.equipo ? dePlanilla.equipo.raw : (previo?.equipo_raw ?? null),
    equipo_id: dePlanilla.equipo ? dePlanilla.equipo.id : (previo?.equipo_id ?? null),
    // El origen en una OT: la planilla no lo trae nunca y por eso no hay
    // `dePlanilla`; lo único que puede decir es lo que ya había.
    ot_id: previo?.ot_id ?? null,
    ot_repuesto_id: previo?.ot_repuesto_id ?? null,
    /*
     * La única que esta función puede **estrenar** en vez de sólo conservar.
     *
     * Se decide con el estado ya fusionado —el de dos líneas más arriba— y no
     * con el que dijo la celda: quien decide qué estado queda guardado es esta
     * misma función, y mirar la celda cruda escribiría la fecha de una
     * transición que la fusión descartó. Es el motivo por el que vive acá
     * adentro y no al lado de la llamada.
     */
    fecha_pedido:
      fechaDePedidoDeLaFila(
        dePlanilla.estado_compra ?? previo?.estado_compra ?? "SIN_INICIAR",
        previo?.estado_compra,
        previo?.fecha_pedido,
        hoy
      ) ?? previo?.fecha_pedido ?? null,
  };
}
