import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { es_admin_check } from "@/lib/remises/route-utils";
import { cuerpoJson } from "@/lib/core/cuerpo";
import {
  comprobarElBuzon,
  elCartelDeLaCasillaQueNoExiste,
  AVISO_SIN_COMPROBAR,
} from "@/lib/core/buzonDelWorkspace";

/** ¿Este empleado ya tiene una cuenta de auto-servicio vinculada? (usa el cliente admin: `usuarios` no es legible por un admin de módulo vía RLS). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: empleadoId } = await params;
  const supabase = await createClient();
  const check = await es_admin_check(supabase);
  if (check) return check;

  const admin = createAdminClient();
  const { data } = await admin.from("usuarios").select("email").eq("empleado_id", empleadoId).maybeSingle();
  return NextResponse.json({ email: data?.email ?? null });
}

/**
 * Crea (o vincula) una cuenta de auto-servicio "Mi remis" para un empleado.
 * Nunca maneja una contraseña en texto plano: crea el usuario en Supabase
 * Auth sin contraseña propia y le manda un link de "definir contraseña" por
 * email — mismo criterio que RRHH usa para reenviar acceso a un empleado.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: empleadoId } = await params;
  const supabase = await createClient();
  const check = await es_admin_check(supabase);
  if (check) return check;

  const body = await cuerpoJson(request);
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "Ingresá un email" }, { status: 400 });

  const { data: empleado } = await supabase.from("empleados").select("nombre, apellido").eq("id", empleadoId).single();
  if (!empleado) return NextResponse.json({ error: "Empleado no encontrado" }, { status: 404 });

  const admin = createAdminClient();

  let aviso: string | null = null;

  const { data: yaVinculado } = await supabase.from("usuarios").select("id").eq("email", email).maybeSingle();
  if (!yaVinculado) {
    /*
     * La segunda puerta. `usuarios.activo` tiene `true` de default y acá no
     * se lo toca, así que un chofer recién creado entra activo igual que por
     * la puerta de administración —y una casilla que no es buzón del
     * Workspace pone en rojo las tres fases del cron de la Agenda—. Medido el
     * 03/12/2026: ninguno de los 18 usuarios entró por acá, así que lo que se
     * cubre es la regla y no el dato.
     *
     * **Va sólo en la rama que crea**: vincular a alguien que ya está en el
     * padrón no lo vuelve activo, y si su casilla fuera mala el cron ya lo
     * habría nombrado.
     */
    const buzon = await comprobarElBuzon(email);
    if (buzon === "no-existe") {
      return NextResponse.json({ error: elCartelDeLaCasillaQueNoExiste(email) }, { status: 400 });
    }
    // El tercer final tiene que llegar a alguien: un aviso que la ruta calcula
    // y ninguna pantalla dibuja es el mismo silencio que esto vino a sacar.
    if (buzon === "no-se-pudo-comprobar") aviso = AVISO_SIN_COMPROBAR;
    const { data: nuevoAuth, error: errorAuth } = await admin.auth.admin.createUser({ email, email_confirm: true });
    if (errorAuth || !nuevoAuth.user) {
      return NextResponse.json({ error: errorAuth?.message ?? "No se pudo crear la cuenta" }, { status: 400 });
    }
    const { error: errorUsuario } = await admin.from("usuarios").insert({
      id: nuevoAuth.user.id,
      email,
      nombre: empleado.nombre,
      apellido: empleado.apellido,
      rol: "operario",
      empleado_id: empleadoId,
    });
    if (errorUsuario) return NextResponse.json({ error: errorUsuario.message }, { status: 500 });
  } else {
    await admin.from("usuarios").update({ empleado_id: empleadoId }).eq("id", yaVinculado.id);
  }

  const { error: errorLink } = await supabase.auth.resetPasswordForEmail(email);
  if (errorLink) return NextResponse.json({ error: `Cuenta creada pero no se pudo enviar el link de acceso: ${errorLink.message}` }, { status: 500 });

  return NextResponse.json({ ok: true, aviso });
}
