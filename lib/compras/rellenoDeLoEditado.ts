/**
 * Qué puede traer la planilla de un RI que la app ya tocó.
 *
 * POR QUÉ EXISTE
 *
 * Desde la 027, tocar un RI en el SdG le pone `editado_en_app` y la
 * sincronización lo saltea entero. Eso se escribió por una razón medida: sin
 * la marca, una corrida revirtió quince compras de `PEDIDO` a `SIN_INICIAR`.
 *
 * Lo que no estaba previsto es el caso inverso, que desde noviembre de 2026 es
 * el que manda: alguien aprueba la comparativa acá y después Compras **cierra
 * el pedido escribiendo el costo en la planilla**, donde el sistema ya no lo
 * lee. Medido el 17/12/2026 sobre noviembre: 41 de los 154 RI del mes tienen
 * costo allá y nada acá —$33.024.213, el 51% del gasto— y los 41 de 41 tienen
 * la marca. El mes anterior habían sido 7, así que no es un goteo viejo sino
 * algo que se rompió de golpe.
 *
 * LA REGLA ES ASIMÉTRICA, Y ESO ES TODO EL DISEÑO
 *
 * Un valor viaja de la planilla al RI editado **sólo si acá está vacío y allá
 * tiene valor**. Por construcción no puede revertir nada: no hay valor que
 * perder. `editado_en_app` sigue protegiendo todo lo demás —prioridad,
 * empresa, equipo, solicitante, la comparativa enlazada—; lo único que deja de
 * hacer es tapar un hueco.
 *
 * El ensayo que lo mide sin escribir nada es
 * `scripts/ensayo-relleno-de-costos.mts`, que **llama a esta función** en vez
 * de repetir la regla. Al 17/12/2026 tocaría 113 RI de los 1.939 marcados:
 * 78 costos ($41.153.840), 13 envíos, 70 proveedores y 70 estados. De los 113,
 * 63 son de noviembre y llevan $33.024.213.
 *
 * LOS TRES TRIGGERS QUE ESTO DISPARA, Y POR QUÉ NINGUNO MOLESTA
 *
 * - `compras_requerimientos_updated_at`: la fila se toca, y se tocó de verdad.
 * - `compras_requerimientos_log_estado`: deja el cambio de estado en
 *   `compras_historial` con `usuario_nombre` en null, que es exactamente lo
 *   que corresponde —no lo movió una persona— y además es el único rastro de
 *   que el relleno pasó por ese RI.
 * - `compras_requerimientos_editado_app`: pone `editado_en_app` en true sobre
 *   filas que **ya** lo tienen en true, porque son las únicas que se rellenan.
 *   Inocuo por construcción, no por casualidad.
 */
import type { EstadoCompra } from "./types";

/**
 * En el orden en que avanza el trabajo, para decidir si un estado **avanza**.
 *
 * `estado_compra` nunca está vacío, así que «rellenar si está vacío» no sirve
 * acá: la regla tiene que ser otra, y es que el estado de la planilla esté más
 * adelante que el del sistema.
 *
 * ESTO NO ES UNA PRECAUCIÓN TEÓRICA. Medido el 17/12/2026: **la planilla está
 * atrás del sistema en 1.806 RI y adelante en 70**. Los 1.806 son casi todos
 * `PEDIDO` allá contra `RECIBIDO` acá, y el motivo es que **recibir es una
 * acción del SdG** —Despacho cierra la recepción y valida el remito en Odoo— y
 * la planilla nunca se entera. Sin el `>`, una sola corrida desharía 1.806
 * recepciones: el mismo accidente de los quince `PEDIDO → SIN_INICIAR` por el
 * que existe `editado_en_app`, multiplicado por cien.
 *
 * `EN_ESPERA` y `DENEGADO` van en negativo porque **no son etapas sino
 * desvíos** (ver `EstadoCompra` en `types.ts`). Quedar fuera del orden hace
 * dos cosas a la vez, y las dos hacen falta: la planilla no puede empujar un
 * RI a ninguno de los dos, y tampoco puede sacar de ahí a uno que alguien
 * frenó o denegó a propósito en el sistema.
 *
 * Los cinco números de las etapas **no se escriben dos veces**: salen del
 * orden de `COLUMNAS_TABLERO`, con un test que ata los dos. `RECIBIDO` es el
 * único que el tablero no muestra —no tiene columna porque no hay nada que
 * hacerle— y por eso se agrega al final acá.
 */
export const ORDEN_DE_COMPRA: Record<EstadoCompra, number> = {
  SIN_INICIAR: 0,
  EN_COMPARATIVA: 1,
  PARA_COMPRAR: 2,
  APROBADO: 3,
  PEDIDO: 4,
  RECIBIDO: 5,
  EN_ESPERA: -1,
  DENEGADO: -1,
};

/** Lo que la fila de la pestaña de área dice de la compra. */
export interface LoQueTraeLaPlanilla {
  costo_iva: number | null;
  costo_envio: number | null;
  proveedor_id: string | null;
  estado_compra: EstadoCompra | null;
}

/** Lo que el RI ya tiene guardado. */
export interface LoQueYaHay {
  costo_iva: number | null;
  costo_envio: number | null;
  proveedor_id: string | null;
  estado_compra: EstadoCompra;
}

/** Sólo las columnas que hay que escribir. Nunca una de más. */
export type ParcheDeRelleno = Partial<
  Pick<LoQueYaHay, "costo_iva" | "costo_envio" | "proveedor_id" | "estado_compra">
>;

/**
 * Un número de la planilla que cuenta como valor.
 *
 * Un costo de verdad en cero no existe, pero **una celda vacía leída como
 * número sí da 0**, y escribir ese cero taparía el hueco para siempre: la
 * próxima corrida ya no lo vería vacío y el costo de verdad no entraría nunca.
 */
const hayNumero = (n: number | null): n is number => n !== null && n !== 0;

/**
 * El parche a aplicarle a un RI editado en la app, o `null` si no hay nada que
 * rellenar.
 *
 * Devolver `null` en vez de un objeto vacío no es cosmético: es lo que evita
 * un `UPDATE` por cada uno de los 1.939 RI marcados en cada corrida.
 */
export function rellenoDeLoEditado(
  dePlanilla: LoQueTraeLaPlanilla,
  yaHay: LoQueYaHay
): ParcheDeRelleno | null {
  const parche: ParcheDeRelleno = {};

  if (hayNumero(dePlanilla.costo_iva) && !hayNumero(yaHay.costo_iva)) {
    parche.costo_iva = dePlanilla.costo_iva;
  }
  if (hayNumero(dePlanilla.costo_envio) && !hayNumero(yaHay.costo_envio)) {
    parche.costo_envio = dePlanilla.costo_envio;
  }
  if (dePlanilla.proveedor_id && !yaHay.proveedor_id) {
    parche.proveedor_id = dePlanilla.proveedor_id;
  }
  if (
    dePlanilla.estado_compra !== null &&
    ORDEN_DE_COMPRA[dePlanilla.estado_compra] > ORDEN_DE_COMPRA[yaHay.estado_compra] &&
    // Un desvío nunca "avanza": con el `-1` de los dos lados la comparación de
    // arriba ya da falso, pero el `>= 0` lo deja dicho en vez de depender de
    // que los dos desvíos compartan el mismo número.
    ORDEN_DE_COMPRA[dePlanilla.estado_compra] >= 0 &&
    ORDEN_DE_COMPRA[yaHay.estado_compra] >= 0
  ) {
    parche.estado_compra = dePlanilla.estado_compra;
  }

  return Object.keys(parche).length ? parche : null;
}
