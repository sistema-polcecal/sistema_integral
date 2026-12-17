/**
 * El veredicto de un enlace proveedor → partner de Odoo, para el control
 * `scripts/comprobar-enlaces-de-odoo.mts`.
 *
 * Vive acá y no en el script porque el script no se puede correr de punta a
 * punta desde local —la base es producción y el Odoo es staging, así que sus
 * veredictos no dicen nada— y lo único que demuestra que el cuarto estado
 * hace lo que dice son los tests de esta función.
 *
 * **Qué tiene que seguir significando `esOtro`: «esto se escribió contra otra
 * base».** Es el estado que hace salir al script con 1, y un id de Odoo no
 * significa nada fuera de la instancia donde se leyó. Un enlace que una
 * persona decidió a propósito —desde la pantalla de enlazar a mano, con
 * confirmación— es otra cosa y no un `esOtro` perdonado: si se lo contara ahí
 * el control quedaría rojo para siempre, y un control siempre rojo no lo mira
 * nadie. Por eso es un estado aparte.
 *
 * El orden de las preguntas es la decisión:
 *
 * 1. Que el partner no exista **gana sobre la marca**: un enlace hecho a mano
 *    a un partner que ya no está sigue estando roto, y la marca no lo arregla.
 * 2. Que el CUIT coincida es `coincide`, esté o no marcado: la prueba objetiva
 *    pesa más que la intención.
 * 3. Recién entonces la marca: lo que no coincide por CUIT y lo puso una
 *    persona es `hechaAMano`. Va **antes** de «ficha sin CUIT», porque ese
 *    caso se explica con «el cruce sólo enlaza por CUIT, así que es un resto»,
 *    y eso es falso para un enlace que no pasó por el cruce.
 * 4. Sin marca no hay nada que perdone: CUIT de más o de menos es `esOtro`,
 *    igual que antes de existir el cuarto estado.
 */

export type VeredictoDelEnlace =
  | "coincide"
  | "noExiste"
  | "esOtro"
  | "hechaAMano"
  | "sinCuitDeNuestroLado";

export interface DatosDelEnlace {
  /** ¿El partner con ese id está en la instancia conectada? */
  existeEnOdoo: boolean;
  /** `proveedores_odoo.enlazado_a_mano`: lo escribe sólo la pantalla de enlazar. */
  enlazadoAMano: boolean;
  /** Ya pasado por `normalizarCuit`: `null` si no hay o no es un CUIT. */
  cuitNuestro: string | null;
  cuitDeOdoo: string | null;
}

export function veredictoDelEnlace(d: DatosDelEnlace): VeredictoDelEnlace {
  if (!d.existeEnOdoo) return "noExiste";
  if (d.cuitNuestro && d.cuitDeOdoo && d.cuitNuestro === d.cuitDeOdoo) return "coincide";
  if (d.enlazadoAMano) return "hechaAMano";
  if (!d.cuitNuestro) return "sinCuitDeNuestroLado";
  return "esOtro";
}
