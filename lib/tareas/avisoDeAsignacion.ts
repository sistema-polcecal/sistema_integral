/**
 * El correo que sale cuando a alguien le asignan una tarjeta: a quién y con qué
 * texto. Es lógica pura; quien lo manda es la ruta, con `enviarCorreo()`.
 *
 * No es un aviso al instante de los de `avisarAQuienDecide()`: nada del sistema
 * se frena hasta que la persona decida. Es un correo, como el de una mención.
 */
import { paraUnAsunto } from "../core/asuntoDeCorreo";
import { comoSeLee } from "../core/fechas";

/**
 * El id de la persona a avisar, o `null` si no hay a quién.
 *
 * Sale una vez por asignación y no una por edición: al crear, se llama sin
 * `responsableAnterior`; al editar, con el que tenía la tarjeta antes, así que
 * corregirle el título no manda nada. Y nunca a uno mismo: un correo por cada
 * tarjeta propia enseña a filtrarlos todos.
 *
 * Acá `quienAsigna` es el **id** de quien está guardando.
 */
export function aQuienAvisarDeLaAsignacion(args: {
  responsableId: string | null;
  quienAsigna: string;
  responsableAnterior?: string | null;
}): string | null {
  const { responsableId, quienAsigna, responsableAnterior } = args;
  if (!responsableId) return null;
  if (responsableId === quienAsigna) return null;
  if (responsableId === responsableAnterior) return null;
  return responsableId;
}

/**
 * El asunto y el cuerpo.
 *
 * Acá `quienAsigna` es el **nombre** como se lee, y `url` tiene que ser
 * absoluta. Una tarjeta sin fecha no dice nada de vencimiento.
 */
export function correoDeAsignacion(args: {
  tarea: { numero: number; titulo: string; vence: string | null };
  quienAsigna: string;
  url: string;
}): { asunto: string; cuerpo: string } {
  const { tarea, quienAsigna, url } = args;
  const encabezado = `${quienAsigna} te asignó la tarea N° ${tarea.numero}`;

  return {
    asunto: paraUnAsunto(`${encabezado}: ${tarea.titulo}`),
    cuerpo: [
      `${encabezado}:`,
      tarea.titulo,
      ...(tarea.vence ? [`Vence el ${comoSeLee(tarea.vence)}.`] : []),
      `Para verla: ${url}`,
      "No respondas a este correo: la respuesta cae en la casilla desde la que sale el aviso y no la lee nadie. Se contesta en el sistema, en la conversación de la tarea.",
    ].join("\n\n"),
  };
}
