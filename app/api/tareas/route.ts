import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { urlBase } from "@/lib/core/auth-links";
import { traerTodo } from "@/lib/core/paginado";
import { errorDeValidacion, validar } from "@/lib/core/validar";
import { avisarDeLaAsignacion } from "@/lib/tareas/enviarAvisoDeAsignacion";
import { elCierre, esquemaDeAlta } from "@/lib/tareas/pedido";

/**
 * El tablero de tareas entre áreas: listarlo (GET) y crear una tarjeta (POST).
 *
 * No es de ningún módulo: la ve y la carga cualquiera con sesión. Diseño:
 * `docs/superpowers/specs/2026-12-22-tareas-entre-areas-design.md`.
 */

/**
 * Todas las tarjetas, las canceladas incluidas, con sus pasos.
 *
 * Va con el cliente admin por los nombres: con la sesión, `usuarios` sólo deja
 * leer la fila propia y el responsable de casi todas volvería `null`, sin error.
 * No abre nada de más: la policy de `tareas` ya deja leer todo a cualquiera con
 * sesión, y de `usuarios` salen sólo nombre y apellido.
 *
 * `tareas` llega a `usuarios` por dos foreign keys: sin nombrar cuál, PostgREST
 * contesta 300 y no vuelve nada.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const admin = createAdminClient();
  try {
    const data = await traerTodo((desde, hasta) =>
      admin
        .from("tareas")
        .select(
          "id, numero, titulo, descripcion, estado, area, responsable_id, creado_por, vence, cerrada_el, motivo_cancelacion, created_at, responsable:usuarios!tareas_responsable_id_fkey(nombre, apellido), autor:usuarios!tareas_creado_por_fkey(nombre, apellido), pasos:tareas_pasos(id, texto, hecho, orden)"
        )
        .order("numero")
        .order("orden", { referencedTable: "pasos" })
        .range(desde, hasta)
    );
    return NextResponse.json({ data });
  } catch (e) {
    return NextResponse.json(
      { error: `No se pudieron leer las tareas: ${(e as Error).message}` },
      { status: 503 }
    );
  }
}

/**
 * Crear una tarjeta. Va con la sesión para que corra la policy, que sólo deja
 * crear a nombre propio.
 *
 * La respuesta lleva `correo_fallo`: `null` si el correo salió o no correspondía.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const pedido = validar(esquemaDeAlta, await request.json().catch(() => null));
  if (!pedido.ok) return errorDeValidacion(pedido.problemas);
  const datos = pedido.datos;

  const cierre = elCierre(
    { estado: null, motivo_cancelacion: null }, datos, new Date().toISOString()
  );
  if (!cierre.ok) return errorDeValidacion([cierre.error]);

  const { data, error } = await supabase
    .from("tareas")
    .insert({
      titulo: datos.titulo,
      descripcion: datos.descripcion?.trim() || null,
      estado: datos.estado ?? "PARA_HACER",
      area: datos.area,
      responsable_id: datos.responsable_id,
      vence: datos.vence ?? null,
      ...cierre.columnas,
      creado_por: user.id,
    })
    .select(
      "id, numero, titulo, descripcion, estado, area, responsable_id, creado_por, vence, cerrada_el, motivo_cancelacion, created_at"
    )
    .single();
  if (error || !data) {
    // 23503: el responsable que vino no es un usuario.
    const noExiste = error?.code === "23503";
    return NextResponse.json(
      {
        error: noExiste
          ? "La persona elegida como responsable no existe. Recargá la pantalla."
          : `No se pudo guardar la tarea: ${error?.message ?? "la base no devolvió la fila"}`,
      },
      { status: noExiste ? 400 : 500 }
    );
  }

  const correo_fallo = await avisarDeLaAsignacion(createAdminClient(), {
    tarea: data,
    quienAsignaId: user.id,
    base: urlBase(request),
  });

  return NextResponse.json({ data, correo_fallo }, { status: 201 });
}
