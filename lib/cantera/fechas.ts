/**
 * Una fecha que entra por una ruta de Cantera.
 *
 * El `<input type="date">` acepta el año como se lo tipea: quien escribe
 * "16/10/26" deja `0026-10-16`, y la ruta lo guardaba tal cual porque sólo
 * miraba que tuviera forma de fecha. Pasó dos veces (V05C126 y V19C326, en la
 * "fecha de carga"): en la base quedó el año 26 y en la planilla, por el
 * espejo, `16/10/0026`.
 *
 * Una fecha vacía es válida (es "sin fecha"); una con forma de fecha pero con un
 * año imposible o un día que no existe es un error que se le dice a quien la
 * tipeó, no algo que se descarta en silencio.
 */

const ANIO_MINIMO = 2000;
const ANIO_MAXIMO = 2100;

export type LecturaDeFecha = { valor: string | null; error?: undefined } | { valor?: undefined; error: string };

export function leerFecha(v: unknown, nombre: string): LecturaDeFecha {
  if (v === null || v === undefined || v === "") return { valor: null };
  if (typeof v !== "string") return { error: `La fecha de ${nombre} no es válida.` };

  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { error: `La fecha de ${nombre} no es válida.` };

  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const existe = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDate() === dia && mes >= 1 && mes <= 12;
  if (!existe) return { error: `La fecha de ${nombre} no existe (${m[3]}/${m[2]}/${m[1]}).` };
  if (anio < ANIO_MINIMO || anio > ANIO_MAXIMO) {
    return { error: `Revisá la fecha de ${nombre}: el año ${m[1]} no es válido (¿faltó escribir el 20 de 2026?).` };
  }
  return { valor: v };
}
