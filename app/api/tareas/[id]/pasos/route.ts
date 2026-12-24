import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { errorDeValidacion, validar } from "@/lib/core/validar";
import { esquemaDePaso } from "@/lib/tareas/pedido";

/**
 * Agregar un paso a una tarjeta, al final. Puede cualquiera con sesión, como
 * corregir la tarjeta.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const pedido = validar(esquemaDePaso, await request.json().catch(() => null));
  if (!pedido.ok) return errorDeValidacion(pedido.problemas);

  // `22P02` es un id sin forma de uuid y `23503` una tarjeta que no está: para
  // quien pide, las dos son lo mismo.
  const noSePudo = (error: { code?: string; message: string }) =>
    error.code === "22P02" || error.code === "23503"
      ? NextResponse.json({ error: "Esa tarea no existe o ya la borraron." }, { status: 404 })
      : NextResponse.json({ error: `No se pudo agregar el paso: ${error.message}` }, { status: 500 });

  // El máximo y no la cantidad: después de sacar uno del medio, contar repite.
  // Sin paginar porque son los pasos de una sola tarjeta.
  const { data: anteriores, error: errorDeLectura } = await supabase
    .from("tareas_pasos")
    .select("orden")
    .eq("tarea_id", id);
  if (errorDeLectura) return noSePudo(errorDeLectura);
  const orden = Math.max(0, ...(anteriores ?? []).map((p) => p.orden)) + 1;

  const { data, error } = await supabase
    .from("tareas_pasos")
    .insert({ tarea_id: id, texto: pedido.datos.texto, hecho: false, orden })
    .select("id, texto, hecho, orden")
    .single();
  if (error) return noSePudo(error);

  return NextResponse.json({ data }, { status: 201 });
}
