/**
 * Lo que hay que hacerle a un cálculo congelado antes de mostrarlo.
 *
 * Un informe emitido guarda su cálculo entero en `calculo` y no se vuelve a
 * tocar: ésa es la razón de ser de `compras_informes_mensuales` y lo que hace
 * que una revisión publicada diga siempre lo mismo. La consecuencia, que no se
 * ve hasta que muerde: **ese JSON tiene la forma del día en que se emitió**,
 * así que todo campo que se agregue después no está, y la pantalla de hoy lo
 * lee esperando la forma de hoy.
 *
 * Ya pasó, el 24/12/2026: diciembre se emitió a las 12:01 UTC y unas horas
 * más tarde el informe ganó los capítulos por área. Al abrirlo, `i.areas` era
 * `undefined` y la pantalla entera se caía con un `TypeError` — no la sección
 * nueva: la pantalla entera, porque un cálculo viejo no es un dato faltante
 * sino una forma distinta.
 *
 * Por eso **el relleno va acá y no disperso en la pantalla** con un `?.` por
 * campo: el que agrega un capítulo nuevo mira este archivo, y el `?.` que se
 * olvida no avisa hasta que alguien abre una revisión vieja.
 *
 * Lo que este módulo NO hace, a propósito: **no recalcula**. Volver a correr
 * las cuentas para completar lo que falta convertiría una revisión publicada
 * en un número que cambia, que es exactamente lo que la tabla existe para
 * impedir. Rellena con vacío, y `faltanLosCapitulosPorArea()` deja que la
 * pantalla diga que esa revisión es anterior en vez de mostrar un capítulo
 * vacío que se leería como «este mes no tuvo áreas».
 */

import type { InformeDelMes } from "@/lib/compras/informeDelMes";

/**
 * Si el cálculo es de antes de que el informe tuviera capítulos por área.
 *
 * Pregunta por la **presencia de la clave** y no por su contenido, porque las
 * dos listas vacías son un resultado posible y legítimo —ningún área llegó al
 * umbral, o sea un mes repartido—, y confundirlo con un cálculo viejo le diría
 * a quien mira que su informe está desactualizado cuando está bien.
 */
export function faltanLosCapitulosPorArea(calculo: unknown): boolean {
  if (!calculo || typeof calculo !== "object") return false;
  return !("areas" in calculo);
}

/**
 * Devuelve el cálculo con los campos que se agregaron después de que se
 * congeló, puestos en su valor vacío.
 *
 * Las facturas se completan con `null` y nunca con cero, porque los dos
 * significan cosas distintas: `null` es «no se sabe» y `0` es «ninguna». Un
 * cero acá haría que la pantalla reste y acuse de faltantes a facturas que
 * están.
 */
export function completarCongelado(calculo: unknown): InformeDelMes {
  const c = (calculo ?? {}) as Record<string, unknown>;
  const completo: Record<string, unknown> = { ...c };

  if (!("areas" in c)) {
    completo.areas = { analizadas: [], de_bajo_volumen: [] };
  }
  if (!("facturas" in c)) {
    completo.facturas = { odoo: null, drive: null, arrastre: null };
  }

  return completo as unknown as InformeDelMes;
}
