import { comoSeLee } from "@/lib/core/fechas";

/**
 * Cuántos días se abren para cada lado al buscar los ensayos de una queja.
 *
 * **Tres, y no el día exacto.** Medido el 24/12/2026: los cuatro productos que
 * se ensayan seguido tienen muestra en el 55 % a 68 % de los días —Cal 66 %,
 * Filler 2 68 %, Filler 1 63 %, Calcio 0-2 55 %—, con huecos de hasta 7, 8 y
 * 11 días. Con el día exacto, **una de cada tres quejas no encontraría nada**,
 * y «no hay muestra ese día» se lee como «no se ensayó», que no es lo mismo
 * que «no se ensayó ese día pero sí el anterior».
 *
 * Con ±3 quedan unas tres muestras en promedio: una lista corta de leer que
 * tapa casi todos los huecos.
 */
export const DIAS_DE_LA_VENTANA = 3;

export interface VentanaDeMuestras {
  /** ISO `YYYY-MM-DD`, incluido. */
  desde: string;
  /** ISO `YYYY-MM-DD`, incluido. */
  hasta: string;
  dias: number;
}

/**
 * Las fechas se mueven en UTC y no con el `Date` local.
 *
 * `new Date("2026-11-10")` ya se parsea como medianoche UTC, pero
 * `setDate()`/`getDate()` leen y escriben en la zona de quien corre esto: en
 * Argentina (UTC-3) eso devuelve el día anterior y la ventana entera sale
 * corrida uno. Es la misma trampa que la de las fechas en d/m contra m/d, por
 * otro lado.
 */
function corrida(iso: string, dias: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(a, m - 1, d) + dias * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export function ventanaDe(fecha: string, dias: number = DIAS_DE_LA_VENTANA): VentanaDeMuestras {
  return { desde: corrida(fecha, -dias), hasta: corrida(fecha, dias), dias };
}

/**
 * El rango, para que la pantalla lo diga.
 *
 * Un listado que no nombra su ventana invita a leerlo como «todas las muestras
 * del producto», y entonces una lista de tres se confunde con el archivo
 * entero.
 */
export function textoDeLaVentana(v: VentanaDeMuestras): string {
  if (v.desde === v.hasta) return `del ${comoSeLee(v.desde)}`;
  return `del ${comoSeLee(v.desde)} al ${comoSeLee(v.hasta)}`;
}
