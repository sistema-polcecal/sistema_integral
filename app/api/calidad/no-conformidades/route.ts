import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { usuarioActual } from "@/lib/core/sesion";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { errorDeValidacion } from "@/lib/core/validar";
import { tieneAccesoCalidad } from "@/lib/calidad/auth";
import { traerNoConformidades } from "@/lib/calidad/noConformidades/consultas";
import { validarQueja } from "@/lib/calidad/noConformidades/cuerpoDeLaNoConformidad";

/**
 * Listar y cargar no conformidades.
 *
 * **Sólo se carga la externa por acá.** La interna no se carga: la crea sola la
 * ruta de muestras cuando una se va de límite, porque una no conformidad
 * interna *es* una muestra fuera de límite y no una opinión sobre ella.
 *
 * ── POR QUÉ EL POST USA EL CLIENTE ADMIN ────────────────────
 *
 * El permiso de esta ruta es **`tiene_acceso_calidad`, no `puede_editar`**: el
 * pedido decía que una queja la carga cualquiera con acceso a Calidad —la
 * completa laboratorio y la comparte— y el punto 4 existe como soporte a
 * Ventas, así que quien vende tiene que poder anotar el reclamo que recibió.
 *
 * La policy de la tabla, en cambio, exige `puede_editar_calidad()` para
 * escribir, que es el piso que comparte con el resto del módulo. Con el
 * cliente de sesión, alguien con `lectura` quedaría afuera. Se resuelve como
 * las otras 108 rutas del sistema que usan el cliente admin: **RLS no corre y
 * el permiso lo pone la ruta**, acá arriba y en una sola línea.
 *
 * Lo que eso cuesta, dicho: si mañana alguien le habla a la tabla sin pasar
 * por acá, le aplica la policy y no esta regla. Las dos tienen que seguir
 * diciendo lo mismo a propósito — la policy es el piso, la ruta lo abre para
 * este caso.
 *
 * Diseño: docs/superpowers/specs/2026-12-24-calidad-no-conformidades-design.md
 */
export async function GET() {
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await tieneAccesoCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin acceso a Calidad" }, { status: 403 });
  }

  return NextResponse.json({ noConformidades: await traerNoConformidades(supabase) });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await tieneAccesoCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin acceso a Calidad" }, { status: 403 });
  }

  const validado = validarQueja(await cuerpoJson(request));
  if (!validado.ok) return errorDeValidacion(validado.errores);
  const { queja } = validado;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("calidad_no_conformidades")
    .insert({
      origen: "externa",
      cliente: queja.cliente,
      remito: queja.remito,
      fecha_carga: queja.fecha_carga,
      producto_id: queja.producto_id,
      descripcion: queja.descripcion,
      // Sin fecha de detección, el día del reclamo es hoy. No se toma la fecha
      // de carga del camión: una queja puede llegar una semana después, y
      // confundirlas haría que el conteo mensual se mueva de mes.
      ...(queja.detectada_el ? { detectada_el: queja.detectada_el } : {}),
      cargada_por: user.id,
    })
    .select("id, numero")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ id: data.id, numero: data.numero });
}
