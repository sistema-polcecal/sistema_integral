import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Producción.
 *
 *   lectura  ve los partes y los resúmenes
 *   edicion  además carga y corrige partes
 *   admin    además da de alta y edita renglonesDePapel del catálogo
 *
 * En la base los espejan `tiene_acceso_produccion()`,
 * `puede_editar_produccion()` y `es_admin_produccion()`. Las dos mitades tienen
 * que decir lo mismo: es lo que la 029 tuvo que corregir en Mantenimiento cuando
 * un `admin_sistema` veía los botones y RLS le devolvía listas vacías.
 *
 * La excepción es un permiso limitado a secciones: la base le niega el módulo
 * entero y acá tiene `lectura` en sus pantallas, que le lee el servidor
 * (`lecturaDeProduccion()`).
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
 * El nivel en Producción **para la ruta del pedido en curso**: un permiso
 * limitado a secciones tiene `lectura` dentro de ellas y nada afuera. `null`
 * también si la lectura del permiso falla.
 */
export async function nivelProduccionDe(
  supabase: SupabaseClient,
  userId: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  return nivelEnModulo(datos.rol, datos.grants, "produccion", ruta);
}

/**
 * Con qué cliente leer las tablas `produccion_*` en la ruta en curso y con qué
 * nivel, o `null` si no corresponde leer nada.
 *
 * Con el módulo entero es el mismo `supabase` recibido y RLS sigue corriendo. A
 * un limitado la base le niega las tablas —`tiene_acceso_produccion()` pide
 * `secciones is null`—, así que dentro de su sección va el cliente admin. No se
 * reabrieron por sección porque «El día» y «Resúmenes» leen las mismas: dar una
 * habría dado la otra por PostgREST.
 *
 * `db` es sólo para leer, y sólo tablas de Producción.
 */
export async function lecturaDeProduccion(
  supabase: SupabaseClient,
  userId: string
): Promise<{ db: SupabaseClient; nivel: UsuarioModulo["nivel"] } | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  const nivel = nivelEnModulo(datos.rol, datos.grants, "produccion", ruta);
  if (nivel === null) return null;

  // Sin la ruta, `nivelEnModulo` sólo contesta por el módulo entero.
  const entero = nivelEnModulo(datos.rol, datos.grants, "produccion") !== null;
  return { db: entero ? supabase : createAdminClient(), nivel };
}

/** Acceso a la ruta en curso, con cualquier nivel. Hace falta donde se usa el cliente admin: ahí RLS no corre. */
export async function tieneAccesoProduccion(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelProduccionDe(supabase, userId)) !== null;
}

/** Cargar y corregir partes. */
export async function puedeEditarProduccion(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const nivel = await nivelProduccionDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

/** Dar de alta y editar renglonesDePapel del catálogo. */
export async function esAdminProduccion(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelProduccionDe(supabase, userId)) === "admin";
}
