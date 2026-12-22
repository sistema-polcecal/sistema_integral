import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { urlBase } from "@/lib/core/auth-links";
import { errorDeValidacion, validar } from "@/lib/core/validar";
import { avisarDeLaAsignacion } from "@/lib/tareas/enviarAvisoDeAsignacion";
import { elCierre, esquemaDeCambio } from "@/lib/tareas/pedido";

/**
 * Una tarjeta: corregirla (PATCH) y borrarla (DELETE).
 *
 * Corregirla puede cualquiera con sesión. Borrarla, sólo quien la creó, y es la
 * salida para la que se cargó por error: lo normal es CANCELADA con su motivo.
 * No se audita, como el borrado de un evento de la Agenda.
 */

const NO_ESTA = "Esa tarea no existe o ya la borraron.";

/** `22P02` es un id que no tiene forma de uuid: para quien pide, no existe. */
function noSePudoLeer(error: { code?: string; message: string } | null) {
  if (!error || error.code === "22P02") {
    return NextResponse.json({ error: NO_ESTA }, { status: 404 });
  }
  return NextResponse.json({ error: `No se pudo leer la tarea: ${error.message}` }, { status: 503 });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const pedido = validar(esquemaDeCambio, await request.json().catch(() => null));
  if (!pedido.ok) return errorDeValidacion(pedido.problemas);
  const cambio = pedido.datos;
  if (Object.values(cambio).every((v) => v === undefined)) {
    return errorDeValidacion(["No hay nada para cambiar."]);
  }

  // Cómo está ahora: de acá salen el responsable anterior y el estado del que viene.
  const { data: actual, error: errorDeLectura } = await supabase
    .from("tareas")
    .select("estado, motivo_cancelacion, responsable_id")
    .eq("id", id)
    .maybeSingle();
  if (errorDeLectura || !actual) return noSePudoLeer(errorDeLectura);

  const cierre = elCierre(actual, cambio, new Date().toISOString());
  if (!cierre.ok) return errorDeValidacion([cierre.error]);

  // Lo que no vino queda `undefined` y no viaja. `creado_por` no está en el
  // esquema, y además lo rechaza un trigger.
  const { data: guardadas, error } = await supabase
    .from("tareas")
    .update({
      ...cambio,
      ...(cambio.descripcion !== undefined && { descripcion: cambio.descripcion?.trim() || null }),
      ...cierre.columnas,
    })
    .eq("id", id)
    .select(
      "id, numero, titulo, descripcion, estado, area, responsable_id, creado_por, vence, cerrada_el, motivo_cancelacion, created_at"
    );
  if (error) {
    const noExiste = error.code === "23503";
    return NextResponse.json(
      {
        error: noExiste
          ? "La persona elegida como responsable no existe. Recargá la pantalla."
          : `No se pudo guardar el cambio: ${error.message}`,
      },
      { status: noExiste ? 400 : 500 }
    );
  }
  const data = guardadas?.[0];
  if (!data) return NextResponse.json({ error: NO_ESTA }, { status: 404 });

  const correo_fallo = await avisarDeLaAsignacion(createAdminClient(), {
    tarea: data,
    quienAsignaId: user.id,
    // Sin esto, cada guardado de una tarjeta asignada le manda un correo.
    responsableAnterior: actual.responsable_id,
    base: urlBase(request),
  });

  return NextResponse.json({ data, correo_fallo });
}

/**
 * La policy ya deja borrar sólo a quien la creó, pero un borrado que RLS filtra
 * no da error: borra cero filas. Se lee antes para poder decir por qué no.
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: actual, error: errorDeLectura } = await supabase
    .from("tareas")
    .select("creado_por")
    .eq("id", id)
    .maybeSingle();
  if (errorDeLectura || !actual) return noSePudoLeer(errorDeLectura);
  if (actual.creado_por !== user.id) {
    return NextResponse.json(
      { error: "Una tarea la borra sólo quien la creó. Si ya no corresponde, cancelala con su motivo." },
      { status: 403 }
    );
  }

  const { data: borradas, error } = await supabase.from("tareas").delete().eq("id", id).select("id");
  if (error) {
    return NextResponse.json({ error: `No se pudo borrar la tarea: ${error.message}` }, { status: 500 });
  }
  if (!borradas || borradas.length === 0) return NextResponse.json({ error: NO_ESTA }, { status: 404 });
  return NextResponse.json({ data: { id } });
}
