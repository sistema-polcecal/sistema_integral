import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Mantenimiento.
 *
 * Los tres niveles del núcleo se mapean así:
 *   lectura → consulta
 *   edicion → opera: OT, avisos, ejecuciones, producción, órdenes de servicio
 *   admin   → además configura el catálogo: tipos, contratistas, operarios
 *
 * En la base los espejan `mant_puede_ver()`, `mant_puede_editar()` y
 * `mant_es_admin()`. Las dos mitades tienen que decir lo mismo: la migración
 * 029 alineó `mant_nivel()` con `nivelEnModulo()` para que un `admin_sistema`
 * tenga admin de los dos lados.
 *
 * La guía de integración propone crear un helper `mantNivel`: no hace falta,
 * es lo que hace `nivelMantenimientoDe()` desde antes.
 */

/**
 * Un permiso de Mantenimiento **limitado a secciones**: lectura de unas
 * pantallas, nunca el módulo entero. Es pura y no mira la ruta: lo que decide
 * es el grant. Es la gemela de `comprasLimitado`.
 */
export function mantenimientoLimitado(rol: Rol, grants: UsuarioModulo[]): boolean {
  if (rol === "admin_sistema") return false;
  const grant = grants.find((g) => g.modulo === "mantenimiento");
  return Boolean(grant?.secciones && grant.secciones.length > 0);
}

/**
 * El rol y los grants de una persona, o `null` si no existe.
 *
 * Si la lectura falla devuelve `"error"` y no «sin grants»: con los grants
 * vacíos `esMantenimientoLimitado` daría `false`. No tira, porque la llaman el
 * layout y cada página; cada pregunta de abajo elige su lado cerrado.
 */
async function rolYGrants(
  supabase: SupabaseClient,
  userId: string
): Promise<{ rol: Rol; grants: UsuarioModulo[] } | null | "error"> {
  const [{ data: usuario, error: e1 }, { data: grants, error: e2 }] = await Promise.all([
    supabase.from("usuarios").select("rol").eq("id", userId).maybeSingle(),
    supabase
      .from("usuario_modulos")
      .select("id, usuario_id, modulo, nivel, secciones")
      .eq("usuario_id", userId),
  ]);
  if (e1 || e2) return "error";
  if (!usuario) return null;
  return { rol: usuario.rol as Rol, grants: (grants ?? []) as UsuarioModulo[] };
}

/**
 * El nivel en Mantenimiento **para la ruta del pedido en curso**: un limitado
 * tiene `lectura` dentro de sus secciones y nada afuera. `null` también si la
 * lectura del permiso falla.
 *
 * La ruta es la de quien pide, aunque `userId` sea otra persona. `lib/mensajes`
 * pregunta por terceros, y ahí un limitado da `null` porque sus rutas no son de
 * Mantenimiento. Desde una ruta del módulo, para preguntar por otro va
 * `tieneMantenimientoEntero`.
 */
export async function nivelMantenimientoDe(
  supabase: SupabaseClient,
  userId: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  return nivelEnModulo(datos.rol, datos.grants, "mantenimiento", ruta);
}

/** Si el permiso está limitado a secciones. Ante un error de lectura, sí. */
export async function esMantenimientoLimitado(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const datos = await rolYGrants(supabase, userId);
  if (datos === "error") return true;
  return datos ? mantenimientoLimitado(datos.rol, datos.grants) : false;
}

/**
 * Si tiene el módulo **entero**, con cualquier nivel y sin importar la ruta. Es
 * la guarda de lo que se escribe con nivel `lectura` —registrar una ejecución—.
 * Ante un error de lectura, no.
 */
export async function tieneMantenimientoEntero(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const datos = await rolYGrants(supabase, userId);
  if (!datos || datos === "error") return false;
  return nivelEnModulo(datos.rol, datos.grants, "mantenimiento") !== null;
}

/**
 * Con qué cliente leer las tablas de Mantenimiento en la ruta en curso, o
 * `null` si no corresponde leer nada.
 *
 * Con el módulo entero es el mismo `supabase` recibido y RLS sigue corriendo. A
 * un limitado la base le niega las tablas del módulo —`mant_nivel()` pide
 * `secciones is null`—, así que dentro de sus secciones va el cliente admin y
 * **el recorte lo hace la pantalla**: con `limitado` en `true`, quien llama
 * decide qué bloques no arma. No se reabrieron las tablas por sección porque
 * RLS no recorta columnas: dar MTBF habría dado las OT enteras.
 *
 * `db` es sólo para tablas de Mantenimiento. Una tabla cerrada de otro módulo se
 * lee con la sesión. Y es sólo para leer.
 */
export async function lecturaDeMantenimiento(
  supabase: SupabaseClient,
  userId: string
): Promise<{ db: SupabaseClient; limitado: boolean } | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  if (nivelEnModulo(datos.rol, datos.grants, "mantenimiento", ruta) === null) return null;

  const limitado = mantenimientoLimitado(datos.rol, datos.grants);
  return { db: limitado ? createAdminClient() : supabase, limitado };
}

/**
 * Ver el módulo, con cualquier nivel.
 *
 * Es el espejo de `mant_puede_ver()` en la base, y hace falta en las rutas que
 * leen con el cliente admin: ahí RLS no corre, así que la política de la base no
 * las cubre y el permiso hay que comprobarlo en el código. Las que leen con el
 * cliente de sesión no la necesitan — RLS ya las filtra.
 */
export async function puedeVerMantenimiento(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelMantenimientoDe(supabase, userId)) !== null;
}

export async function puedeEditarMantenimiento(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const nivel = await nivelMantenimientoDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

/**
 * Administrar el módulo: tipos de equipo, contratistas, operarios.
 *
 * Es el espejo en el código de `mant_es_admin()` en la base, y la contraparte
 * de `puedeEditarMantenimiento()`: operar es una cosa, configurar el catálogo
 * con el que después todos trabajan es otra.
 */
export async function esAdminMantenimiento(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelMantenimientoDe(supabase, userId)) === "admin";
}

export interface UsuarioBasico {
  id: string;
  nombre: string;
  apellido: string;
  rol: Rol;
}

// Usuarios asignables dentro del módulo: admin_sistema (ven todo) + quienes
// tengan un grant explícito de usuario_modulos(mantenimiento). Evita listar
// en Mantenimiento a usuarios que sólo tienen acceso a RRHH/Remises. Un permiso
// limitado a secciones no cuenta: mira unas pantallas y no se le asigna trabajo.
export async function usuariosConAccesoMantenimiento(
  supabase: SupabaseClient
): Promise<UsuarioBasico[]> {
  const [{ data: admins }, { data: grants }] = await Promise.all([
    supabase.from("usuarios").select("id, nombre, apellido, rol").eq("activo", true).eq("rol", "admin_sistema"),
    supabase
      .from("usuario_modulos")
      .select("usuarios(id, nombre, apellido, rol, activo)")
      .eq("modulo", "mantenimiento")
      .is("secciones", null),
  ]);

  const map = new Map<string, UsuarioBasico>();
  for (const u of admins ?? []) map.set(u.id, u as UsuarioBasico);
  for (const g of grants ?? []) {
    const u = g.usuarios as unknown as (UsuarioBasico & { activo: boolean }) | null;
    if (u?.activo) map.set(u.id, { id: u.id, nombre: u.nombre, apellido: u.apellido, rol: u.rol });
  }
  return Array.from(map.values()).sort((a, b) => a.nombre.localeCompare(b.nombre));
}
