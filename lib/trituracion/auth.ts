import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Trituración. Calcado de `lib/cantera/auth.ts` y
 * `lib/tallerVial/auth.ts`:
 *
 *   lectura → ver los partes y el informe
 *   edicion → además cargar y corregir un parte
 *   admin   → además el catálogo de plantas
 *
 * En la base los espejan `tiene_acceso_trituracion()`,
 * `puede_editar_trituracion()` y `es_admin_trituracion()` (migración
 * 20260918105944). Las dos mitades tienen que decir lo mismo.
 *
 * La excepción es un permiso limitado a secciones: la base le niega el módulo
 * entero (20261230003445) y acá tiene `lectura` en sus pantallas, que le lee el
 * servidor (`lecturaDeTrituracion()`).
 */

/**
 * El rol y los grants de una persona, o `null` si no existe **o si la lectura
 * falla**: sin saber qué permiso tiene, no entra. No tira, porque la llama cada
 * página.
 */
async function rolYGrants(
  supabase: SupabaseClient,
  userId: string
): Promise<{ rol: Rol; grants: UsuarioModulo[] } | null> {
  // Las dos consultas no dependen una de la otra — en paralelo, no en
  // secuencia: esto se corre en cada carga de página del módulo.
  const [{ data: usuario, error: e1 }, { data: grants, error: e2 }] = await Promise.all([
    supabase.from("usuarios").select("rol").eq("id", userId).maybeSingle(),
    supabase.from("usuario_modulos").select("id, usuario_id, modulo, nivel, secciones").eq("usuario_id", userId),
  ]);
  if (e1 || e2 || !usuario) return null;
  return { rol: usuario.rol as Rol, grants: (grants ?? []) as UsuarioModulo[] };
}

/**
 * El nivel en Trituración **para la ruta del pedido en curso**: un permiso
 * limitado a secciones tiene `lectura` dentro de ellas y nada afuera. `null`
 * también si la lectura del permiso falla.
 */
export async function nivelTrituracionDe(
  supabase: SupabaseClient,
  userId: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos) return null;
  return nivelEnModulo(datos.rol, datos.grants, "trituracion", ruta);
}

export async function tieneAccesoTrituracion(supabase: SupabaseClient, userId: string): Promise<boolean> {
  return (await nivelTrituracionDe(supabase, userId)) !== null;
}

export async function puedeEditarTrituracion(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const nivel = await nivelTrituracionDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

export async function esAdminTrituracion(supabase: SupabaseClient, userId: string): Promise<boolean> {
  return (await nivelTrituracionDe(supabase, userId)) === "admin";
}

export interface PermisosTrituracion {
  nivel: UsuarioModulo["nivel"] | null;
  puedeEditar: boolean;
  esAdmin: boolean;
  tieneAcceso: boolean;
}

export async function permisosTrituracionDe(
  supabase: SupabaseClient,
  userId: string
): Promise<PermisosTrituracion> {
  const nivel = await nivelTrituracionDe(supabase, userId);
  return {
    nivel,
    puedeEditar: nivel === "edicion" || nivel === "admin",
    esAdmin: nivel === "admin",
    tieneAcceso: nivel !== null,
  };
}

/**
 * Los permisos para la ruta en curso y con qué cliente leer las tablas
 * `trituracion_*`, o `null` si no corresponde leer nada.
 *
 * Con el módulo entero es el mismo `supabase` recibido y RLS sigue corriendo. A
 * un limitado la base le niega las tablas —`tiene_acceso_trituracion()` pide
 * `secciones is null`—, así que dentro de su sección va el cliente admin. No se
 * reabrieron por sección porque las dos pestañas leen `trituracion_partes`: dar
 * el informe habría dado por PostgREST cada parte con su operario.
 *
 * `db` es sólo para leer, y sólo `trituracion_*`. Nunca para lo que «Partes»
 * cruza con Cantera: vería el acarreo y los fleteros quien no tiene ese módulo.
 */
export async function lecturaDeTrituracion(
  supabase: SupabaseClient,
  userId: string
): Promise<(PermisosTrituracion & { db: SupabaseClient; limitado: boolean }) | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos) return null;
  const nivel = nivelEnModulo(datos.rol, datos.grants, "trituracion", ruta);
  if (nivel === null) return null;

  // Sin la ruta, `nivelEnModulo` sólo contesta por el módulo entero.
  const limitado = nivelEnModulo(datos.rol, datos.grants, "trituracion") === null;
  return {
    db: limitado ? createAdminClient() : supabase,
    limitado,
    nivel,
    puedeEditar: nivel === "edicion" || nivel === "admin",
    esAdmin: nivel === "admin",
    tieneAcceso: true,
  };
}
