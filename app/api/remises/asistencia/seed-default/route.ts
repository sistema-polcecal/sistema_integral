import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { puede_editar_check } from "@/lib/remises/route-utils";
import { cuerpoJson } from "@/lib/core/cuerpo";

/**
 * Marca presentes a todos los empleados activos cuyo turno default coincide
 * con el turno elegido (no pisa asistencia ya marcada). En el original esto
 * pasaba automáticamente la primera vez que se abría un día+turno; acá es
 * una acción explícita para no depender de un estado implícito "¿ya se vio
 * esta fecha antes?" que no tiene un equivalente limpio en un modelo
 * relacional (una fila borrada y "nunca creada" son indistinguibles).
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const check = await puede_editar_check(supabase);
  if (check) return check;

  const body = await cuerpoJson(request);
  const { fecha, turnoId } = body;
  if (!fecha || !turnoId) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });

  // Los dos errores se miran: una lectura fallida daba `marcados: 0` —que se
  // lee como «no hay nadie en ese turno»— y una escritura fallida daba el
  // número de los que NO se marcaron.
  const { data: empleados, error: errorAlLeer } = await supabase
    .from("empleados")
    .select("id, remises_empleados_datos!inner(turno_default_id)")
    .eq("activo", true)
    .eq("remises_empleados_datos.turno_default_id", turnoId);
  if (errorAlLeer) return NextResponse.json({ error: `No se pudo leer a los del turno: ${errorAlLeer.message}` }, { status: 500 });

  const filas = (empleados ?? []).map((e) => ({ empleado_id: e.id, fecha, turno_id: turnoId }));
  if (filas.length > 0) {
    const { error } = await supabase.from("remises_asistencia").upsert(filas, { onConflict: "empleado_id,fecha,turno_id", ignoreDuplicates: true });
    if (error) return NextResponse.json({ error: `No se pudo marcar la asistencia: ${error.message}` }, { status: 500 });
  }
  return NextResponse.json({ marcados: filas.length });
}
