import { comoSeLee } from "@/lib/core/fechas";

/**
 * Lo que hay que decir de la fecha de una muestra mientras se la tipea.
 *
 * Hoy es una sola cosa: **la fecha es posterior a hoy.** Una muestra no se
 * toma mañana, así que una fecha futura es siempre un error de tipeo —el año
 * o el mes equivocado—, y el 29/12/2026 se comprobó que entraba callada: una
 * muestra fechada el 15/01/2030 se guardó sin que nada lo señalara.
 *
 * **Avisa y no frena**, a propósito. El servidor no la rechaza y esto tampoco:
 * el reloj de quien carga puede estar mal, y una regla que bloquea por un
 * reloj mal puesto deja al laboratorio sin poder cargar. Lo que se busca es
 * que el error se vea en el momento, al lado del campo, que es lo mismo que
 * hace el formulario con los resultados que calcula mientras se tipea.
 *
 * No dice nada de las fechas viejas: el archivo histórico se cargó con
 * muestras de años atrás y son legítimas.
 *
 * Las dos fechas van en ISO (`AAAA-MM-DD`), que se compara bien como texto.
 */
export function avisoDeLaFechaDeLaMuestra(fecha: string, hoy: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{4}-\d{2}-\d{2}$/.test(hoy)) return null;
  if (fecha <= hoy) return null;
  return `El ${comoSeLee(fecha)} todavía no llegó: hoy es ${comoSeLee(hoy)}. Revisá el día, el mes y el año.`;
}
