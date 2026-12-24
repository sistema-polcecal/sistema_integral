import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Calidad.
 *
 *   lectura  ve el stock y el libro
 *   edicion  además carga consumos, conteos, ajustes y entradas a mano
 *   admin    además edita los carbonilleros y la lista blanca de productos
 *
 * En la base los espejan `tiene_acceso_calidad()`, `puede_editar_calidad()` y
 * `es_admin_calidad()`. Las dos mitades tienen que decir lo mismo: es lo que la
 * 029 tuvo que corregir en Mantenimiento cuando un `admin_sistema` veía los
 * botones y RLS le devolvía listas vacías.
 *
 * La excepción es un permiso limitado a secciones: la base le niega el módulo
 * entero y acá tiene `lectura` en sus pantallas, que le lee el servidor
 * (`lecturaDeCalidad()`).
 */

/**
 * El rol y los grants de una persona, o `null` si no existe.
 *
 * Si la lectura falla devuelve `"error"` y no «sin grants», para que quien
 * pregunta cierre a propósito. No tira, porque la llama cada página.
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
 * El nivel en Calidad **para la ruta del pedido en curso**: un permiso
 * limitado a secciones tiene `lectura` dentro de ellas y nada afuera. `null`
 * también si la lectura del permiso falla.
 */
export async function nivelCalidadDe(
  supabase: SupabaseClient,
  userId: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  return nivelEnModulo(datos.rol, datos.grants, "calidad", ruta);
}

/**
 * Con qué cliente leer las tablas `calidad_*` en la ruta en curso y con qué
 * nivel, o `null` si no corresponde leer nada.
 *
 * Con el módulo entero es el mismo `supabase` recibido y RLS sigue corriendo. A
 * un limitado la base le niega las tablas —`tiene_acceso_calidad()` pide
 * `secciones is null`—, así que dentro de su sección va el cliente admin. No se
 * reabrieron por sección porque las pestañas las comparten: el stock y los
 * movimientos de carbonilla leen `calidad_movimientos`, y dar una habría dado la
 * otra por PostgREST.
 *
 * `db` es sólo para leer, y sólo tablas de Calidad. `limitado` es para lo que la
 * Lectura entera puede y un limitado no: traer la planilla de envases.
 */
export async function lecturaDeCalidad(
  supabase: SupabaseClient,
  userId: string
): Promise<{ db: SupabaseClient; nivel: UsuarioModulo["nivel"]; limitado: boolean } | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  const nivel = nivelEnModulo(datos.rol, datos.grants, "calidad", ruta);
  if (nivel === null) return null;

  // Sin la ruta, `nivelEnModulo` sólo contesta por el módulo entero.
  const limitado = nivelEnModulo(datos.rol, datos.grants, "calidad") === null;
  return { db: limitado ? createAdminClient() : supabase, nivel, limitado };
}

/** Acceso a la ruta en curso, con cualquier nivel. Hace falta donde se usa el cliente admin: ahí RLS no corre. */
export async function tieneAccesoCalidad(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelCalidadDe(supabase, userId)) !== null;
}

/** Cargar consumos, conteos, ajustes y entradas a mano. */
export async function puedeEditarCalidad(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const nivel = await nivelCalidadDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

/** Editar los carbonilleros y la lista blanca de productos. */
export async function esAdminCalidad(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelCalidadDe(supabase, userId)) === "admin";
}
