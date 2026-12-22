import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { errorDeValidacion, validar } from "@/lib/core/validar";
import { esquemaDeTilde } from "@/lib/tareas/pedido";

/**
 * Un paso: tildarlo (PATCH) y sacarlo (DELETE).
 *
 * Las dos filtran **también por `tarea_id`**: la url dice de qué tarjeta se
 * habla y nada más lo hace cumplir, así que sin ese filtro el id de un paso de
 * otra tarjeta se tocaría igual.
 */

type Parametros = { params: Promise<{ id: string; pasoId: string }> };

const NO_ESTA = "Ese paso no existe o ya lo sacaron.";

/** `22P02` es un id que no tiene forma de uuid: para quien pide, no existe. */
function noSePudo(error: { code?: string; message: string }, queCosa: string) {
  return error.code === "22P02"
    ? NextResponse.json({ error: NO_ESTA }, { status: 404 })
    : NextResponse.json({ error: `No se pudo ${queCosa} el paso: ${error.message}` }, { status: 500 });
}

export async function PATCH(request: Request, { params }: Parametros) {
  const { id, pasoId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const pedido = validar(esquemaDeTilde, await request.json().catch(() => null));
  if (!pedido.ok) return errorDeValidacion(pedido.problemas);

  const { data, error } = await supabase
    .from("tareas_pasos")
    .update({ hecho: pedido.datos.hecho })
    .eq("id", pasoId)
    .eq("tarea_id", id)
    .select("id, texto, hecho, orden");
  if (error) return noSePudo(error, "guardar");
  if (!data || data.length === 0) return NextResponse.json({ error: NO_ESTA }, { status: 404 });

  return NextResponse.json({ data: data[0] });
}

export async function DELETE(_request: Request, { params }: Parametros) {
  const { id, pasoId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data, error } = await supabase
    .from("tareas_pasos")
    .delete()
    .eq("id", pasoId)
    .eq("tarea_id", id)
    .select("id");
  if (error) return noSePudo(error, "sacar");
  if (!data || data.length === 0) return NextResponse.json({ error: NO_ESTA }, { status: 404 });

  return NextResponse.json({ data: { id: pasoId } });
}
