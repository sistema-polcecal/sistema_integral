/**
 * Las decisiones de la ficha de una tarjeta: con qué arranca el formulario, qué
 * le falta para guardar, qué se le manda a la ruta y qué abre un enlace.
 *
 * Lógica pura. La pantalla es `app/(app)/agenda/tareas/FichaDeTarea.tsx`.
 */
import type { TareaDelTablero } from "./tablero";
import { FALTA_EL_MOTIVO, type Estado } from "./tarea";

export interface Paso {
  id: string;
  texto: string;
  hecho: boolean;
  orden: number;
}

/** Una tarjeta como la trae `GET /api/tareas`, entera. */
export interface TareaCompleta extends TareaDelTablero {
  descripcion: string | null;
  responsable_id: string | null;
  creado_por: string | null;
  motivo_cancelacion: string | null;
  autor: { nombre: string; apellido: string } | null;
  pasos: Paso[];
}

/** Los campos del formulario. Los vacíos son `""`, que es lo que devuelve un campo. */
export interface ValoresDeLaFicha {
  titulo: string;
  descripcion: string;
  area: string;
  responsable_id: string;
  vence: string;
  estado: Estado;
  motivo_cancelacion: string;
}

/** Sin tarjeta es un alta. */
export function valoresDeLaFicha(tarea: TareaCompleta | null): ValoresDeLaFicha {
  return {
    titulo: tarea?.titulo ?? "",
    descripcion: tarea?.descripcion ?? "",
    area: tarea?.area ?? "",
    responsable_id: tarea?.responsable_id ?? "",
    vence: tarea?.vence ?? "",
    estado: tarea?.estado ?? "PARA_HACER",
    motivo_cancelacion: tarea?.motivo_cancelacion ?? "",
  };
}

/** Todo lo que falta junto, no de a uno. Vacío es «se puede guardar». */
export function loQueFalta(v: ValoresDeLaFicha): string[] {
  const faltas: string[] = [];
  if (!v.titulo.trim()) faltas.push("Falta el título.");
  if (!v.area) faltas.push("Falta elegir a qué área se le pide.");
  if (!v.responsable_id) faltas.push("Falta elegir quién la hace.");
  if (v.estado === "CANCELADA" && !v.motivo_cancelacion.trim()) faltas.push(FALTA_EL_MOTIVO);
  return faltas;
}

/** Como se guarda: sin espacios de más y con `null` donde no hay nada. */
function comoSeGuarda(v: ValoresDeLaFicha) {
  return {
    titulo: v.titulo.trim(),
    descripcion: v.descripcion.trim() || null,
    area: v.area,
    responsable_id: v.responsable_id || null,
    vence: v.vence || null,
    estado: v.estado,
  };
}

export function cuerpoDelAlta(v: ValoresDeLaFicha) {
  return comoSeGuarda(v);
}

/**
 * Sólo lo que cambió, así un guardado no pisa lo que otra persona corrigió en
 * los demás campos.
 *
 * El responsable vacío no viaja nunca: la ruta rechaza `null`, que es como queda
 * la tarjeta cuando se borra al usuario que la tenía. El motivo viaja sólo si la
 * tarjeta queda cancelada.
 */
export function cuerpoDelCambio(
  antes: ValoresDeLaFicha,
  ahora: ValoresDeLaFicha
): Record<string, string | null> {
  const viejo = comoSeGuarda(antes);
  const nuevo = comoSeGuarda(ahora);
  const cuerpo: Record<string, string | null> = {};
  for (const campo of Object.keys(nuevo) as (keyof typeof nuevo)[]) {
    if (nuevo[campo] === viejo[campo]) continue;
    if (campo === "responsable_id" && nuevo[campo] === null) continue;
    cuerpo[campo] = nuevo[campo];
  }
  const motivo = ahora.motivo_cancelacion.trim();
  if (ahora.estado === "CANCELADA" && (antes.estado !== "CANCELADA" || motivo !== antes.motivo_cancelacion.trim())) {
    cuerpo.motivo_cancelacion = motivo;
  }
  return cuerpo;
}

/** El motivo que se va a perder si se guarda con ese estado, o `null`. */
export function seBorraElMotivo(
  tarea: { estado: Estado; motivo_cancelacion: string | null },
  estadoElegido: Estado
): string | null {
  if (tarea.estado !== "CANCELADA" || estadoElegido === "CANCELADA") return null;
  return tarea.motivo_cancelacion;
}

/**
 * Qué hacer con el `?tarea=<id>`. «No está» sólo se dice con la lista leída: sin
 * ella no se sabe.
 */
export function loQueAbre(
  id: string | null,
  tareas: { id: string }[],
  { cargando, error }: { cargando: boolean; error: string }
): "nada" | "ficha" | "esperando" | "no-esta" {
  if (!id) return "nada";
  if (tareas.some((t) => t.id === id)) return "ficha";
  return cargando || error ? "esperando" : "no-esta";
}
