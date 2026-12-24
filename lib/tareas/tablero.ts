/**
 * Qué dibuja el tablero de tareas entre áreas: qué tarjetas van a cada columna,
 * cuáles quedan afuera y qué dice de sus pasos.
 *
 * Lógica pura. El orden dentro de una columna no se decide acá: sale de
 * `elOrdenDeLaColumna`, en `./tarea`.
 */
import { COLUMNAS, elOrdenDeLaColumna, type Estado } from "./tarea";

/** Una tarjeta como la trae `GET /api/tareas`, con lo que el tablero mira. */
export interface TareaDelTablero {
  id: string;
  numero: number;
  titulo: string;
  estado: Estado;
  area: string;
  vence: string | null;
  cerrada_el: string | null;
  responsable: { nombre: string; apellido: string } | null;
  pasos: { hecho: boolean }[];
}

export const NOMBRE_DEL_ESTADO: Record<Estado, string> = {
  PARA_HACER: "Para hacer",
  EN_CURSO: "En curso",
  ESPERANDO: "Esperando a otro",
  HECHA: "Hecho",
  CANCELADA: "Cancelada",
};

/**
 * Las columnas, y aparte las canceladas: no van a «Hecho», que dice que el
 * trabajo se hizo. `area` vacía es «todas».
 */
export function elTablero<T extends TareaDelTablero>(
  tareas: T[],
  hoy: string,
  { area, verCanceladas }: { area: string; verCanceladas: boolean }
): { columnas: { estado: Estado; tareas: T[] }[]; canceladas: T[] } {
  const delArea = area ? tareas.filter((t) => t.area === area) : tareas;
  const columnas = COLUMNAS.map((estado) => ({
    estado,
    tareas: elOrdenDeLaColumna(delArea.filter((t) => t.estado === estado), hoy),
  }));
  // La última cancelada arriba.
  const canceladas = verCanceladas
    ? delArea
        .filter((t) => t.estado === "CANCELADA")
        .sort((a, b) => Date.parse(b.cerrada_el ?? "1970-01-01") - Date.parse(a.cerrada_el ?? "1970-01-01"))
    : [];
  return { columnas, canceladas };
}

/**
 * Cuántas hechas se dibujan sin pedir más. «Hecho» es la única columna que sólo
 * crece: las abiertas no se recortan nunca, porque esconder trabajo pendiente es
 * perderlo.
 */
export const TOPE_DE_HECHAS = 20;

/** Lo que una columna ya ordenada dibuja. */
export function lasQueSeDibujan<T>(estado: Estado, tareas: T[], todas: boolean): T[] {
  return estado === "HECHA" && !todas ? tareas.slice(0, TOPE_DE_HECHAS) : tareas;
}

/** `"3/7"`, o nada si la tarjeta no tiene pasos. */
export function losPasos(pasos: { hecho: boolean }[]): string | null {
  if (pasos.length === 0) return null;
  return `${pasos.filter((p) => p.hecho).length}/${pasos.length}`;
}
