import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { es_admin_check } from "@/lib/core/route-utils";
import { generarLinkAcceso, intentarEnviarCorreo, urlBase } from "@/lib/core/auth-links";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { leerLasCasillasSinBuzon } from "@/lib/agenda/casillasSinBuzon";
import {
  comprobarElBuzon,
  elCartelDeLaCasillaQueNoExiste,
  AVISO_SIN_COMPROBAR,
} from "@/lib/core/buzonDelWorkspace";

export async function GET() {
  const supabase = await createClient();
  const check = await es_admin_check(supabase);
  if (check) return check;

  const admin = createAdminClient();
  const { data: usuarios, error } = await admin
    .from("usuarios")
    .select("id, email, nombre, apellido, rol, activo, puede_usar_asistente, usuario_modulos(id, modulo, nivel, secciones)")
    .order("email");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Consulta aparte y no un embed: `usuarios` ya tiene más de un camino a
  // varias tablas y un embed ambiguo contesta 300 PGRST201, que no lo ve ni
  // `tsc` ni ningún test de acá. Y si la tabla todavía no existe —la
  // migración la corre una persona— la pantalla sigue andando: lo dice
  // `sinBuzonComprobado`, que no es lo mismo que «no hay ninguna».
  const casillas = await leerLasCasillasSinBuzon(admin);
  return NextResponse.json({
    usuarios,
    sinBuzon: casillas.porUsuario,
    sinBuzonComprobado: casillas.comprobado,
  });
}

/**
 * Crea un usuario sin manejar nunca una contraseña en texto plano: lo crea en
 * Supabase Auth sin contraseña propia y le manda un link de "definir
 * contraseña" por email — mismo patrón que
 * app/api/remises/empleados/[id]/cuenta/route.ts usa para altas de empleados.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const check = await es_admin_check(supabase);
  if (check) return check;

  const body = await cuerpoJson(request);
  const email = String(body.email ?? "").trim().toLowerCase();
  const nombre = String(body.nombre ?? "").trim();
  const apellido = String(body.apellido ?? "").trim();
  const rol = body.rol;
  if (!email || !nombre || !apellido) {
    return NextResponse.json({ error: "Completá email, nombre y apellido" }, { status: 400 });
  }
  if (!["admin_sistema", "encargado", "operario"].includes(rol)) {
    return NextResponse.json({ error: "Rol inválido" }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: yaExiste } = await admin.from("usuarios").select("id").eq("email", email).maybeSingle();
  if (yaExiste) return NextResponse.json({ error: "Ya existe un usuario con ese email" }, { status: 409 });

  // Antes de crear nada: un usuario activo cuya casilla no es buzón del
  // Workspace pone en rojo las tres fases del cron de la Agenda hasta que
  // alguien lo desactive. Y sólo se niega ante la firma exacta: si Google no
  // contesta, el alta sigue con un aviso. Ver `comprobarElBuzon`.
  const buzon = await comprobarElBuzon(email);
  if (buzon === "no-existe") {
    return NextResponse.json({ error: elCartelDeLaCasillaQueNoExiste(email) }, { status: 400 });
  }

  const { data: nuevoAuth, error: errorAuth } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (errorAuth || !nuevoAuth.user) {
    return NextResponse.json({ error: errorAuth?.message ?? "No se pudo crear la cuenta" }, { status: 400 });
  }

  const { error: errorUsuario } = await admin.from("usuarios").insert({
    id: nuevoAuth.user.id,
    email,
    nombre,
    apellido,
    rol,
    activo: true,
  });
  if (errorUsuario) {
    await admin.auth.admin.deleteUser(nuevoAuth.user.id);
    return NextResponse.json({ error: errorUsuario.message }, { status: 500 });
  }

  // El usuario ya existe: a partir de acá nada debería hacer fallar el alta.
  // Se genera el link de acceso y, aparte, se intenta el correo. Si el correo
  // no sale (el SMTP por defecto de Supabase está muy limitado), el
  // administrador igual se lleva el link para pasárselo a la persona.
  const base = urlBase(request);
  const { link, error: errorLink } = await generarLinkAcceso(email, base);
  const errorCorreo = await intentarEnviarCorreo(email, base);

  return NextResponse.json({
    ok: true,
    link_acceso: link,
    aviso: errorLink
      ? `El usuario quedó creado, pero no se pudo generar el link: ${errorLink}`
      : errorCorreo
      ? "El usuario quedó creado. No se pudo enviar el correo, así que pasale el link de acceso vos."
      : buzon === "no-se-pudo-comprobar"
      ? AVISO_SIN_COMPROBAR
      : null,
  });
}
