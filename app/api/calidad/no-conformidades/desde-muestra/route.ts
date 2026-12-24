import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { puedeEditarCalidad } from "@/lib/calidad/auth";
import { traerLimites, traerRetenidos } from "@/lib/calidad/ensayos/consultas";
import { abrirLaNoConformidad } from "@/lib/calidad/noConformidades/registrarElDesvio";

/**
 * Abrir a mano la no conformidad de una muestra que ya está fuera de límite.
 *
 * **Es el botón que reemplaza al backfill.** Hoy hay 9 límites cargados sobre
 * 93 pares (producto, determinación); cuando se carguen los que faltan,
 * muestras ya guardadas van a pasar a estar fuera de límite. Crear la fila de
 * todas de golpe metería al registro decenas de no conformidades abiertas que
 * nadie miró, así que el listado las muestra y alguien las abre de a una.
 *
 * **No decide nada distinto del alta automática**: llama a la misma función,
 * así que una muestra que no está fuera de límite no abre nada por más que se
 * apriete el botón. El pedido no es «registrá esto», es «registrá esto si
 * corresponde» — y quién tiene razón sobre eso es `evaluarMuestra`, no la
 * pantalla.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para editar Calidad" }, { status: 403 });
  }

  const { muestra_id } = await cuerpoJson<{ muestra_id?: string }>(request);
  if (!muestra_id) return NextResponse.json({ error: "Falta la muestra" }, { status: 400 });

  const { data: muestra } = await supabase
    .from("calidad_ensayos_muestras")
    .select(
      "id, fecha, producto_id, observaciones, materia_prima, humedad_p_recipiente, humedad_p_inicial, humedad_p_final, peso_vol_gramos, peso_vol_volumen_cc, cal_util_ml_acido, cal_util_peso_muestra_g, granulometria_peso_muestra_g, cargado_por, cargado_en, actualizado_por, actualizado_en"
    )
    .eq("id", muestra_id)
    .maybeSingle();
  if (!muestra) return NextResponse.json({ error: "No existe esa muestra" }, { status: 404 });

  const [limites, retenidos] = await Promise.all([
    traerLimites(supabase),
    traerRetenidos(supabase, muestra.fecha, muestra.fecha),
  ]);

  const { aviso } = await abrirLaNoConformidad(
    supabase,
    muestra,
    retenidos.filter((r) => r.muestra_id === muestra_id),
    limites,
    user.id
  );
  if (aviso) return NextResponse.json({ error: aviso }, { status: 400 });

  return NextResponse.json({ ok: true });
}