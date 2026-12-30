import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Taller Vial.
 *
 *   lectura → ver las cargas y los resúmenes
 *   edicion → además cargar y borrar cargas
 *   admin   → sin uso propio todavía; queda para cuando haya catálogos
 *
 * En la base los espejan `tiene_acceso_taller_vial()`, `puede_editar_taller_vial()`
 * y `es_admin_taller_vial()` (migración 20260917094056). Las dos mitades
 * tienen que decir lo mismo — el mismo cuidado que Cantera (`lib/cantera/auth.ts`).
 *
 * La excepción es un permiso limitado a secciones: la base le niega el módulo
 * entero (20261230003835) y acá tiene `lectura` en sus pantallas, que le lee el
 * servidor (`lecturaDeTallerVial()`).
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
 * El nivel en Taller Vial **para la ruta del pedido en curso**, o para la `ruta`
 * que se le pase: un permiso limitado a secciones tiene `lectura` dentro de ellas
 * y nada afuera. `null` también si la lectura del permiso falla.
 */
export async function nivelTallerVialDe(
  supabase: SupabaseClient,
  userId: string,
  ruta?: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, enCurso] = await Promise.all([rolYGrants(supabase, userId), ruta ?? rutaDelPedido()]);
  if (!datos) return null;
  return nivelEnModulo(datos.rol, datos.grants, "taller_vial", enCurso);
}

/**
 * Si tiene Taller Vial pero limitado a secciones. Falso para quien tiene el
 * módulo entero, para quien no lo tiene y si no se pudo leer el permiso: ahí
 * quien pregunta sigue con la sesión, y decide RLS.
 */
export async function tieneTallerVialLimitado(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const datos = await rolYGrants(supabase, userId);
  if (!datos) return false;
  return datos.grants.some((g) => g.modulo === "taller_vial")
    && nivelEnModulo(datos.rol, datos.grants, "taller_vial") === null;
}

export async function tieneAccesoTallerVial(supabase: SupabaseClient, userId: string): Promise<boolean> {
  return (await nivelTallerVialDe(supabase, userId)) !== null;
}

export async function puedeEditarTallerVial(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const nivel = await nivelTallerVialDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

export async function esAdminTallerVial(supabase: SupabaseClient, userId: string): Promise<boolean> {
  return (await nivelTallerVialDe(supabase, userId)) === "admin";
}

export interface PermisosTallerVial {
  nivel: UsuarioModulo["nivel"] | null;
  puedeEditar: boolean;
  esAdmin: boolean;
  tieneAcceso: boolean;
}

export async function permisosTallerVialDe(supabase: SupabaseClient, userId: string): Promise<PermisosTallerVial> {
  const nivel = await nivelTallerVialDe(supabase, userId);
  return {
    nivel,
    puedeEditar: nivel === "edicion" || nivel === "admin",
    esAdmin: nivel === "admin",
    tieneAcceso: nivel !== null,
  };
}

/**
 * Los permisos para la ruta en curso y con qué cliente leer las tablas
 * `taller_vial_*`, o `null` si no corresponde leer nada.
 *
 * Con el módulo entero es el mismo `supabase` recibido y RLS sigue corriendo. A
 * un limitado la base le niega las tablas —`tiene_acceso_taller_vial()` pide
 * `secciones is null`—, así que dentro de su sección va el cliente admin. No se
 * reabrieron por sección porque las pestañas las comparten: `taller_vial_cargas`
 * la leen Cargas, Services y el informe.
 *
 * `db` es sólo para leer, y sólo `taller_vial_*`. Nunca para los artículos de un
 * repuesto: son de Inventario, y los vería quien no tiene ese módulo.
 *
 * `ruta` pisa a la del pedido. Es para los repuestos: la url es la misma para
 * Services y Reparaciones, y qué sección hace falta lo dice el id que llegó.
 *
 * `puedeSincronizar` es para lo que la Lectura entera puede y un limitado no:
 * releer la planilla, que reescribe las cargas y los estados.
 */
export async function lecturaDeTallerVial(
  supabase: SupabaseClient,
  userId: string,
  ruta?: string
): Promise<(PermisosTallerVial & { db: SupabaseClient; limitado: boolean; puedeSincronizar: boolean }) | null> {
  const [datos, enCurso] = await Promise.all([rolYGrants(supabase, userId), ruta ?? rutaDelPedido()]);
  if (!datos) return null;
  const nivel = nivelEnModulo(datos.rol, datos.grants, "taller_vial", enCurso);
  if (nivel === null) return null;

  // Sin la ruta, `nivelEnModulo` sólo contesta por el módulo entero.
  const limitado = nivelEnModulo(datos.rol, datos.grants, "taller_vial") === null;
  return {
    db: limitado ? createAdminClient() : supabase,
    limitado,
    puedeSincronizar: !limitado,
    nivel,
    puedeEditar: nivel === "edicion" || nivel === "admin",
    esAdmin: nivel === "admin",
    tieneAcceso: true,
  };
}
