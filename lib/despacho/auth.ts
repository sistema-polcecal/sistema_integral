import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Despacho.
 *
 *   lectura  ve los movimientos diarios y el histórico
 *   edicion  además da de alta órdenes, marca horarios y corrige
 *   admin    además edita el mapeo de productos
 *
 * En la base los espejan `tiene_acceso_despacho()`, `puede_editar_despacho()` y
 * `es_admin_despacho()`. Las dos mitades tienen que decir lo mismo: es lo que la
 * 029 tuvo que corregir en Mantenimiento cuando un `admin_sistema` veía los
 * botones y RLS le devolvía listas vacías.
 *
 * La excepción es un permiso limitado a secciones: la base le niega el módulo
 * entero y acá tiene `lectura` en sus pantallas, que le lee el servidor
 * (`lecturaDeDespacho()`).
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
 * El nivel en Despacho **para la ruta del pedido en curso**: un permiso
 * limitado a secciones tiene `lectura` dentro de ellas y nada afuera. `null`
 * también si la lectura del permiso falla.
 */
export async function nivelDespachoDe(
  supabase: SupabaseClient,
  userId: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  return nivelEnModulo(datos.rol, datos.grants, "despacho", ruta);
}

/**
 * Con qué cliente leer las tablas `despacho_*` en la ruta en curso y con qué
 * nivel, o `null` si no corresponde leer nada.
 *
 * Con el módulo entero es el mismo `supabase` recibido y RLS sigue corriendo. A
 * un limitado la base le niega las tablas —`tiene_acceso_despacho()` pide
 * `secciones is null`—, así que dentro de su sección va el cliente admin. No se
 * reabrieron por sección porque «Movimientos diarios» y «Órdenes de carga» leen
 * la misma, `despacho_ordenes_carga`: dar una habría dado la otra por PostgREST.
 *
 * `db` es sólo para leer, y sólo tablas de Despacho. `limitado` es para lo que
 * la Lectura entera puede y un limitado no: bajar la orden de compra.
 */
export async function lecturaDeDespacho(
  supabase: SupabaseClient,
  userId: string
): Promise<{ db: SupabaseClient; nivel: UsuarioModulo["nivel"]; limitado: boolean } | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  const nivel = nivelEnModulo(datos.rol, datos.grants, "despacho", ruta);
  if (nivel === null) return null;

  // Sin la ruta, `nivelEnModulo` sólo contesta por el módulo entero.
  const limitado = nivelEnModulo(datos.rol, datos.grants, "despacho") === null;
  return { db: limitado ? createAdminClient() : supabase, nivel, limitado };
}

/**
 * Si tiene el módulo **entero**, con cualquier nivel y sin importar la ruta. Es
 * la guarda de lo que cuelga de una sección y un limitado no debe ver: la orden
 * de compra, que trae precios. Ante un error de lectura, no.
 */
export async function tieneDespachoEntero(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const datos = await rolYGrants(supabase, userId);
  if (!datos || datos === "error") return false;
  return nivelEnModulo(datos.rol, datos.grants, "despacho") !== null;
}

/** Acceso a la ruta en curso, con cualquier nivel. Hace falta donde se usa el cliente admin: ahí RLS no corre. */
export async function tieneAccesoDespacho(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelDespachoDe(supabase, userId)) !== null;
}

/** Dar de alta órdenes, marcar horarios y corregir. */
export async function puedeEditarDespacho(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const nivel = await nivelDespachoDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

/** Editar el mapeo de productos. */
export async function esAdminDespacho(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelDespachoDe(supabase, userId)) === "admin";
}
