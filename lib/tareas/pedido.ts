/**
 * Lo que entra a las rutas de una tarjeta y lo que pasa con su cierre. Es lógica
 * pura, compartida por el alta y la edición.
 */
import { z } from "zod";
import { MODULOS_ORDEN } from "../core/access";
import type { Modulo } from "../core/types";
import { CERRADAS, ESTADOS, type Estado } from "./tarea";

// Sin `creado_por`: zod descarta lo que no está declarado, y la firma la pone la
// sesión.
const campos = {
  titulo: z.string().trim().refine((t) => t !== "", "Falta el título."),
  descripcion: z.string().nullable().optional(),
  estado: z.enum(ESTADOS).optional(),
  area: z.enum(MODULOS_ORDEN as [Modulo, ...Modulo[]]),
  // La columna admite null (un usuario borrado), pero desde la app no se saca.
  responsable_id: z.uuid(),
  vence: z.iso.date().nullable().optional(),
  motivo_cancelacion: z.string().nullable().optional(),
};

export const esquemaDeAlta = z.object(campos);
export const esquemaDeCambio = z.object(campos).partial();

// Un paso es texto y un tilde, sin responsable ni fecha: el «quién» es de la
// tarjeta.
export const esquemaDePaso = z.object({
  texto: z.string().trim().refine((t) => t !== "", "Falta el texto del paso."),
});
export const esquemaDeTilde = z.object({ hecho: z.boolean() });

export const FALTA_EL_MOTIVO = "Para cancelar una tarea hay que escribir el motivo.";

/**
 * Qué columnas del cierre hay que escribir, dado cómo está la tarjeta y lo que
 * se pide. Para un alta, `actual` es una tarjeta sin estado previo.
 *
 * - Cancelada exige motivo.
 * - La fecha de cierre se escribe al **cambiar** a un estado cerrado: corregirle
 *   el título a una hecha no la mueve.
 * - Una abierta no afirma haberse cerrado: se limpian la fecha y el motivo.
 */
export function elCierre(
  actual: { estado: Estado | null; motivo_cancelacion: string | null },
  pedido: { estado?: Estado; motivo_cancelacion?: string | null },
  ahora: string
):
  | { ok: false; error: string }
  | { ok: true; columnas: { cerrada_el?: string | null; motivo_cancelacion?: string | null } } {
  const estado = pedido.estado ?? actual.estado ?? "PARA_HACER";
  const pedidoDeMotivo =
    pedido.motivo_cancelacion === undefined ? actual.motivo_cancelacion : pedido.motivo_cancelacion;
  const motivo = pedidoDeMotivo?.trim() || null;

  if (estado === "CANCELADA" && !motivo) return { ok: false, error: FALTA_EL_MOTIVO };

  const columnas: { cerrada_el?: string | null; motivo_cancelacion?: string | null } = {
    motivo_cancelacion: estado === "CANCELADA" ? motivo : null,
  };
  if (!CERRADAS.includes(estado)) columnas.cerrada_el = null;
  else if (estado !== actual.estado) columnas.cerrada_el = ahora;
  return { ok: true, columnas };
}
