/**
 * Cuántas facturas de proveedor se procesaron en el mes.
 *
 * El informe lo muestra **contra** lo que hay en la carpeta de Drive donde se
 * descargan las facturas, y ése es el punto: son dos mediciones de la misma
 * cosa por caminos que no se tocan, así que cuando no coinciden hay algo que
 * mirar — una factura que llegó y no se cargó, o una que se cargó sin que su
 * PDF quedara archivado.
 *
 * **No se concilian ni se cruzan uno a uno**, y no es una etapa pendiente: el
 * archivo de Drive no tiene el número de la factura en ninguna parte que se
 * pueda leer con certeza —los nombres los pone quien descarga—, así que
 * emparejarlos sería «enlazar al que se le parece», que es justo lo que este
 * sistema no hace.
 *
 * Lo que sí hay que cruzar es **el calendario**, y eso costó el primer día de
 * uso: las dos cuentas no miden el mismo conjunto. Drive dice **cuándo llegó
 * el papel** y Odoo **a qué mes se imputó**, así que una factura de octubre
 * cargada en noviembre está de un lado y no del otro, y la resta pelada la
 * llamaba «cargada de más» — una acusación de error donde no hay ninguno. Por
 * eso se lee también el arrastre, que es esa diferencia medida en vez de
 * supuesta.
 */

import { contar } from "@/lib/odoo/client";
import { bordesDelMes } from "@/lib/compras/mes";

/** Una condición de un dominio de Odoo, con el valor ya resuelto. */
export type CondicionDeOdoo = [string, string, string | string[] | false];

/**
 * Lo que se le pregunta a Odoo para contar las facturas de un mes.
 *
 * Está separado de la llamada porque es donde está el error que no se ve: el
 * conteo sale igual de prolijo con el campo equivocado y nadie lo nota.
 *
 * - **`date` y no `invoice_date`.** `date` es la fecha contable, que es por la
 *   que busca el usuario en «Proveedores → Facturas»; `invoice_date` es la que
 *   trae impresa el papel del proveedor. Medido en noviembre de 2026: 245
 *   contra 239. Las dos son ciertas y contestan preguntas distintas.
 * - **Sólo `in_invoice`.** Las notas de crédito son otra vista en Odoo —5 ese
 *   mes— y el usuario no las cuenta.
 * - **Todos los estados menos `cancel`.** Los borradores entran porque la
 *   pantalla que él mira los muestra: son facturas cargadas que contabilidad
 *   todavía no cerró, y sacarlas daría menos de lo que él ve. Una cancelada,
 *   en cambio, no es trabajo hecho.
 *
 * No lleva filtro de empresa a propósito: medido el 22/12/2026, la consulta ya
 * trae Polcecal y Polysan juntas (155 y 95 de 250), que es lo que el informe
 * del grupo necesita.
 */
export function dominioDeFacturasDeOdoo(mes: string): CondicionDeOdoo[] {
  const { desde, hasta } = bordesDelMes(mes);
  return [
    ["move_type", "=", "in_invoice"],
    ["state", "!=", "cancel"],
    ["date", ">=", desde],
    ["date", "<", hasta],
  ];
}

/**
 * Las del mes contable cuyo papel es de antes: el arrastre.
 *
 * Es el mismo conjunto de arriba mirado por la otra fecha, y por eso **no
 * agrega ninguna condición más que la del papel**: tiene que ser un
 * subconjunto exacto del total para que `total - arrastre` signifique «las que
 * son de este mes». Hay un test que lo fija contando las condiciones.
 *
 * Lo que queda afuera a propósito: una factura **sin `invoice_date`** no entra
 * acá. Odoo traduce el `<` a SQL y un nulo no es menor que nada, así que no
 * cuenta como arrastre — y está bien, porque no se sabe de cuándo es el papel.
 * No son un caso de laboratorio: medido el 23/12/2026, noviembre tenía 4. El
 * efecto es que se las trata como del mes, que es la lectura conservadora: el
 * arrastre nunca queda inflado por una fecha que nadie cargó.
 */
export function dominioDeArrastre(mes: string): CondicionDeOdoo[] {
  const { desde } = bordesDelMes(mes);
  return [...dominioDeFacturasDeOdoo(mes), ["invoice_date", "<", desde]];
}

/**
 * Las dos cuentas de Odoo, o las dos en `null` si no se pudo preguntar.
 *
 * **El `null` no es pereza: es la mitad del valor de este indicador.** Va
 * impreso al lado del conteo de la carpeta de Drive, así que un cero inventado
 * por una caída de Odoo se leería como «llegaron 240 facturas y no se cargó
 * ninguna» — una emergencia que no pasó. Es la misma decisión que el costo por
 * equipo de Mantenimiento: cuando Odoo no contesta, la pantalla dice que no se
 * pudo leer, que no es lo mismo que cero.
 *
 * **Las dos van juntas o no va ninguna**, y eso es deliberado: con el total
 * leído y el arrastre caído, el pie restaría sin saber cuánto arrastra el mes,
 * que es exactamente el error que se vino a sacar. Un total sin su arrastre no
 * sirve para comparar, así que no se publica a medias.
 *
 * `contarEn` se inyecta sólo para poder probar ese camino sin red; en
 * producción siempre es el `contar()` del cliente.
 */
export async function contarFacturasDeOdoo(
  mes: string,
  contarEn: (modelo: string, dominio: CondicionDeOdoo[]) => Promise<number> = (m, d) =>
    contar(m, d as never)
): Promise<{ total: number | null; arrastre: number | null }> {
  try {
    const total = await contarEn("account.move", dominioDeFacturasDeOdoo(mes));
    const arrastre = await contarEn("account.move", dominioDeArrastre(mes));
    return { total, arrastre };
  } catch {
    return { total: null, arrastre: null };
  }
}

/**
 * Las tres cuentas, como van al informe.
 *
 * `null` en cualquiera es **«no se pudo leer»**, y la pantalla lo dice con esas
 * palabras en vez de imprimir un cero.
 */
export interface FacturasDelMes {
  /** Las que Odoo tiene con fecha contable en el mes. */
  odoo: number | null;
  /** Los archivos de la carpeta de Drive donde se descargan las facturas. */
  drive: number | null;
  /** De las de Odoo, cuántas traen el papel de un mes anterior. */
  arrastre: number | null;
}

/** Lo que el informe dice debajo de las dos cuentas. */
export type ContrasteDeFacturas =
  | { tipo: "no_comparable" }
  | { tipo: "coinciden" }
  | { tipo: "sin_cargar"; cantidad: number }
  | { tipo: "sin_archivo"; cantidad: number };

/**
 * Qué dicen las dos cuentas juntas, una vez descontado el arrastre.
 *
 * La comparación honesta no es `drive - odoo` sino `drive - (odoo - arrastre)`:
 * de lo que Odoo imputó al mes, lo que corresponde al mes es lo que no arrastra,
 * y **eso** es lo comparable con los papeles que llegaron. Con los números de
 * noviembre de 2026 —341 cargadas, 332 recibidas, 9 de arrastre— da cero, que
 * es lo que el usuario sabía y la pantalla negaba.
 *
 * Que `arrastre` falte es tan descalificante como que falte un total: sin él no
 * se puede restar bien, y restar mal es lo que se vino a arreglar. Por eso la
 * comprobación es laxa (`== null`): un informe emitido guarda el JSON del día
 * que se publicó, así que uno anterior a este cambio trae el campo `undefined`
 * y no `null`, y con `=== null` volvería a restar mal justo en los meses ya
 * cerrados.
 */
export function contrasteDeFacturas(facturas: FacturasDelMes): ContrasteDeFacturas {
  const { odoo, drive, arrastre } = facturas;
  if (odoo == null || drive == null || arrastre == null) return { tipo: "no_comparable" };

  const faltan = drive - (odoo - arrastre);
  if (faltan === 0) return { tipo: "coinciden" };
  return faltan > 0
    ? { tipo: "sin_cargar", cantidad: faltan }
    : { tipo: "sin_archivo", cantidad: -faltan };
}
