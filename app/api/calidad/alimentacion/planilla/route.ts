import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { puedeEditarCalidad } from "@/lib/calidad/auth";
import { anotarLaPlanilla } from "@/lib/calidad/alimentacion/consultas";
import { redibujarConLoQueHay } from "@/lib/calidad/alimentacion/redibujar";

/**
 * Reintentar la planilla de alimentación.
 *
 * No hace nada más que eso: vuelve a redibujar con **todos** los ensayos y, si
 * sale bien, apaga `sheets_pendiente` de todos (el dibujo es completo, así que lo
 * que una corrida anterior había dejado sin escribir también quedó escrito).
 *
 * **Nunca levanta el freno.** No le pasa ninguna fecha que se haya sacado, así que
 * `redibujarConLoQueHay` jamás confirma el encogimiento: si la planilla tiene un
 * ensayo que el sistema no, se niega de nuevo, nombra las fechas y contesta 409.
 * El único que levanta el freno es el borrado de un ensayo (o el cambio de su
 * fecha), porque ahí una persona acaba de pedir justamente eso; un botón de
 * «reintentar» que pudiera borrar ensayos de la planilla sería un borrado sin
 * nadie que lo haya pedido.
 *
 * Contesta 200 si quedó al día, 409 si lo frenó el freno —no se cura
 * reintentando— y 502 si la planilla no se dejó, con el texto de Google tal cual.
 */
export async function POST() {
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para escribir la planilla" }, { status: 403 });
  }

  const { resultado } = await redibujarConLoQueHay(supabase);
  // Sin ids: lo que ya estaba pendiente sigue pendiente, y un fallo nuevo no
  // tiene a quién marcarle nada que no tenga ya.
  const planilla = await anotarLaPlanilla(supabase, resultado, []);

  if (planilla.ok) return NextResponse.json({ ok: true, planilla });
  return NextResponse.json({ ok: false, planilla }, { status: planilla.reintentable ? 502 : 409 });
}
