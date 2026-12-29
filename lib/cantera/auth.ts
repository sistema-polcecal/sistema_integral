import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Cantera.
 *
 *   lectura → ver los yacimientos, las voladuras y el informe
 *   edicion → además cargar y corregir perforación / voladura / bochones / consumos
 *   admin   → además los catálogos (canteras, insumos) y la lista de finanzas
 *
 * En la base los espejan `tiene_acceso_cantera()`, `puede_editar_cantera()` y
 * `es_admin_cantera()` (migración 20260910103229). **Las dos mitades tienen que
 * decir lo mismo**: cuando no coincidieron, en la 029, la pantalla mostraba los
 * botones y RLS devolvía listas vacías.
 *
 * La excepción es un permiso limitado a secciones: la base le niega el módulo
 * entero y acá tiene `lectura` en sus pantallas, que le lee el servidor
 * (`lecturaDeCantera()`).
 *
 * `puedeFacturarCantera` es ortogonal a los tres niveles: sale de estar en
 * `cantera_finanzas`, igual que aprobar en Compras sale de una lista. Cargar una
 * voladura y conciliar su factura las hacen personas distintas. Un limitado que
 * esté en la lista no concilia.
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
  // Las dos consultas no dependen una de la otra — en paralelo, no en
  // secuencia: esto se corre en cada carga de página del módulo.
  const [{ data: usuario, error: e1 }, { data: grants, error: e2 }] = await Promise.all([
    supabase.from("usuarios").select("rol").eq("id", userId).maybeSingle(),
    supabase.from("usuario_modulos").select("id, usuario_id, modulo, nivel, secciones").eq("usuario_id", userId),
  ]);
  if (e1 || e2) return "error";
  if (!usuario) return null;
  return { rol: usuario.rol as Rol, grants: (grants ?? []) as UsuarioModulo[] };
}

/**
 * El nivel en Cantera **para la ruta del pedido en curso**: un permiso limitado
 * a secciones tiene `lectura` dentro de ellas y nada afuera. `null` también si
 * la lectura del permiso falla.
 */
export async function nivelCanteraDe(
  supabase: SupabaseClient,
  userId: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  return nivelEnModulo(datos.rol, datos.grants, "cantera", ruta);
}

export async function tieneAccesoCantera(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelCanteraDe(supabase, userId)) !== null;
}

export async function puedeEditarCantera(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const nivel = await nivelCanteraDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

export async function esAdminCantera(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelCanteraDe(supabase, userId)) === "admin";
}

/**
 * Está en `cantera_finanzas`: puede vincular una factura de Odoo a una etapa y
 * marcar la conciliación. A propósito NO alcanza con ser admin del módulo ni del
 * sistema — es la misma regla que `puedeAprobarOS`.
 */
export async function puedeFacturarCantera(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const { data } = await supabase
    .from("cantera_finanzas")
    .select("usuario_id")
    .eq("usuario_id", userId)
    .maybeSingle();
  return Boolean(data);
}

/**
 * Si puede conciliar por la API: estar en `cantera_finanzas` y no tener Cantera
 * limitada a secciones. No pide el módulo entero, porque hay quien concilia por
 * la lista sin tener Cantera. La base no frena al limitado —la policy de
 * escritura mira sólo la lista—, así que lo hacen el portón y esto. Ante un
 * error leyendo el permiso, no.
 */
export async function puedeConciliarCantera(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const [datos, enFinanzas] = await Promise.all([
    rolYGrants(supabase, userId),
    puedeFacturarCantera(supabase, userId),
  ]);
  if (!enFinanzas || !datos || datos === "error") return false;
  const tieneFila = datos.grants.some((g) => g.modulo === "cantera");
  return !tieneFila || nivelEnModulo(datos.rol, datos.grants, "cantera") !== null;
}

export interface PersonaDeFinanzas {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
}

/** Quiénes están en la lista de finanzas, para la pantalla de configuración. */
export async function finanzasDeCantera(
  supabase: SupabaseClient
): Promise<PersonaDeFinanzas[]> {
  const { data } = await supabase
    .from("cantera_finanzas")
    .select("usuarios(id, nombre, apellido, email, activo)");

  type U = { id: string; nombre: string; apellido: string; email: string; activo: boolean };

  return (data ?? [])
    .map((fila) => fila.usuarios as unknown as U | null)
    .filter((u): u is U => Boolean(u?.activo))
    .map((u) => ({ id: u.id, nombre: u.nombre, apellido: u.apellido, email: u.email }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export interface PermisosCantera {
  nivel: UsuarioModulo["nivel"] | null;
  puedeEditar: boolean;
  esAdmin: boolean;
  puedeFacturar: boolean;
  tieneAcceso: boolean;
}

export async function permisosCanteraDe(
  supabase: SupabaseClient,
  userId: string
): Promise<PermisosCantera> {
  const [nivel, puedeFacturar] = await Promise.all([
    nivelCanteraDe(supabase, userId),
    puedeFacturarCantera(supabase, userId),
  ]);

  return {
    nivel,
    puedeEditar: nivel === "edicion" || nivel === "admin",
    esAdmin: nivel === "admin",
    puedeFacturar,
    tieneAcceso: nivel !== null,
  };
}

/**
 * Los permisos para la ruta en curso y con qué cliente leer las tablas y
 * funciones `cantera_*`, o `null` si no corresponde leer nada.
 *
 * Con el módulo entero es el mismo `supabase` recibido y RLS sigue corriendo. A
 * un limitado la base le niega las tablas —`tiene_acceso_cantera()` pide
 * `secciones is null`—, así que dentro de su sección va el cliente admin. No se
 * reabrieron por sección porque las pestañas las comparten: `cantera_voladuras`
 * la leen Registros, Cubicación e Informe, y dar una habría dado las otras por
 * PostgREST.
 *
 * `db` es sólo para leer, y sólo `cantera_*`. Nunca para
 * `traerOperariosDeCantera()`: trae el valor hora de RRHH, y con el cliente
 * admin le llegarían los sueldos al navegador.
 *
 * `limitado` es para lo que la Lectura entera puede y un limitado no: releer la
 * planilla de acarreo, crear el informe en Drive y conciliar, aunque esté en
 * `cantera_finanzas`.
 */
export async function lecturaDeCantera(
  supabase: SupabaseClient,
  userId: string
): Promise<(PermisosCantera & { db: SupabaseClient; limitado: boolean }) | null> {
  const [datos, ruta, enFinanzas] = await Promise.all([
    rolYGrants(supabase, userId),
    rutaDelPedido(),
    puedeFacturarCantera(supabase, userId),
  ]);
  if (!datos || datos === "error") return null;
  const nivel = nivelEnModulo(datos.rol, datos.grants, "cantera", ruta);
  if (nivel === null) return null;

  // Sin la ruta, `nivelEnModulo` sólo contesta por el módulo entero.
  const limitado = nivelEnModulo(datos.rol, datos.grants, "cantera") === null;
  return {
    db: limitado ? createAdminClient() : supabase,
    limitado,
    nivel,
    puedeEditar: nivel === "edicion" || nivel === "admin",
    esAdmin: nivel === "admin",
    puedeFacturar: enFinanzas && !limitado,
    tieneAcceso: true,
  };
}
