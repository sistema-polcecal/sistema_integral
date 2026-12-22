/**
 * Manda el correo de una asignación y dice si salió. A quién y con qué texto lo
 * decide `avisoDeAsignacion.ts`; acá está lo que necesita la base y el envío.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { enviarCorreo } from "../core/correo";
import {
  MOTIVO_EL_SERVICIO_FALLO, MOTIVO_SIN_CONFIGURAR, MOTIVO_SIN_CORREO, nombreCompleto,
} from "../mensajes/avisos";
import { aQuienAvisarDeLaAsignacion, correoDeAsignacion } from "./avisoDeAsignacion";

/**
 * Devuelve `null` si salió o si no correspondía mandarlo, y si no el motivo, con
 * lo que contestó el servicio sin traducir. **Nunca lanza**: para cuando se
 * llama, la tarjeta ya está guardada y un correo no la puede voltear.
 *
 * Se espera antes de responder, y no en un `after()`: la pantalla tiene que
 * poder decir que no salió, y `tareas` no tiene una columna donde anotarlo
 * después. Cuesta los segundos del Apps Script, con su tope, sólo al asignar.
 *
 * `admin` porque con la sesión `usuarios` sólo deja leer la fila propia.
 */
export async function avisarDeLaAsignacion(
  admin: SupabaseClient,
  args: {
    tarea: { id: string; numero: number; titulo: string; vence: string | null; responsable_id: string | null };
    quienAsignaId: string;
    responsableAnterior?: string | null;
    base: string;
  }
): Promise<string | null> {
  const { tarea, quienAsignaId, responsableAnterior, base } = args;
  const para = aQuienAvisarDeLaAsignacion({
    responsableId: tarea.responsable_id, quienAsignaId, responsableAnterior,
  });
  if (!para) return null;

  try {
    const { data, error } = await admin
      .from("usuarios")
      .select("id, nombre, apellido, email")
      .in("id", [para, quienAsignaId]);
    if (error) throw new Error(error.message);

    const responsable = data?.find((u) => u.id === para);
    const quien = data?.find((u) => u.id === quienAsignaId);
    if (!responsable?.email?.trim()) return MOTIVO_SIN_CORREO;

    const correo = correoDeAsignacion({
      tarea,
      quienAsignaNombre: quien ? nombreCompleto(quien) : "Alguien",
      url: `${base}/agenda/tareas?tarea=${tarea.id}`,
    });
    const { estado, detalle } = await enviarCorreo({ para: responsable.email, ...correo });
    if (estado === "enviado") return null;
    if (estado === "sin-configurar") return MOTIVO_SIN_CONFIGURAR;
    return detalle?.trim() || MOTIVO_EL_SERVICIO_FALLO;
  } catch (e) {
    console.error("tareas: no se pudo avisar la asignación", tarea.id, (e as Error).message);
    return `No se pudo armar el correo: ${(e as Error).message}`;
  }
}
