import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { nivelEnModulo } from "@/lib/core/access";
import { rutaDelPedido } from "@/lib/core/rutaDelPedido";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Permisos del módulo Compras.
 *
 * Los tres niveles del núcleo se mapean así:
 *   lectura → consulta
 *   edicion → gestiona la compra (proveedor, comparativa, costos, estados)
 *   admin   → además aprueba o deniega
 *
 * Aprobar es más restrictivo que comprar a propósito: es una decisión de
 * gerencia sobre el gasto, no una tarea operativa.
 *
 * El alta de un RI queda fuera de este esquema: la puede hacer cualquier
 * usuario activo del sistema (ver 018_compras_rls.sql).
 */

/**
 * Un permiso de Compras **limitado a secciones**: lectura de unas hojas, nunca
 * el módulo entero. Es pura y no mira la ruta: lo que decide es el grant.
 *
 * Existe porque hay cosas que no dependen de un nivel —aprobar es estar en una
 * lista, elegir un presupuesto es ser el asignado— y por eso `nivelEnModulo` no
 * las frena. Un limitado no las hace aunque figure en la lista.
 */
export function comprasLimitado(rol: Rol, grants: UsuarioModulo[]): boolean {
  if (rol === "admin_sistema") return false;
  const grant = grants.find((g) => g.modulo === "compras");
  return Boolean(grant?.secciones && grant.secciones.length > 0);
}

/**
 * El rol y los grants de Compras de una persona, o `null` si no existe. Es lo
 * que necesitan las tres preguntas de abajo, que difieren sólo en la ruta.
 *
 * Si la lectura falla devuelve `"error"` en vez de «sin grants»: con los
 * grants vacíos `esComprasLimitado` daría `false` y un aprobador limitado
 * volvería a aprobar por la lista. No tira, porque `puedeAprobarCompras` la
 * llama el layout de toda la app y un error pasajero tumbaría cada pantalla:
 * cada pregunta de abajo elige su lado cerrado (sin nivel, o limitado).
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
 * El nivel en Compras **para la ruta del pedido en curso**: un limitado tiene
 * `lectura` dentro de sus secciones y nada afuera. Fuera de un pedido
 * (`rutaDelPedido()` da `undefined`) un limitado no tiene nada.
 */
export async function nivelComprasDe(
  supabase: SupabaseClient,
  userId: string
): Promise<UsuarioModulo["nivel"] | null> {
  const [datos, ruta] = await Promise.all([rolYGrants(supabase, userId), rutaDelPedido()]);
  if (!datos || datos === "error") return null;
  return nivelEnModulo(datos.rol, datos.grants, "compras", ruta);
}

/**
 * Si tiene el módulo Compras **entero**, sin importar la ruta: un limitado da
 * `false` aunque esté parado en una de sus secciones. Es la guarda de lo que
 * escribe desde una hoja que un limitado puede ver (contestar una consulta).
 */
export async function tieneComprasEntero(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const datos = await rolYGrants(supabase, userId);
  if (!datos || datos === "error") return false;
  return nivelEnModulo(datos.rol, datos.grants, "compras") !== null;
}

/** Si el usuario tiene Compras limitado a secciones. Ver `comprasLimitado`. */
export async function esComprasLimitado(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const datos = await rolYGrants(supabase, userId);
  if (datos === "error") return true;
  return datos ? comprasLimitado(datos.rol, datos.grants) : false;
}

export async function puedeEditarCompras(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const nivel = await nivelComprasDe(supabase, userId);
  return nivel === "edicion" || nivel === "admin";
}

/**
 * Aprobar es estar en la lista, no tener un nivel.
 *
 * A diferencia del resto, acá NO alcanza con ser admin del sistema ni admin del
 * módulo: la planilla restringe la columna de aprobación a ciertas cuentas y la
 * app espeja esa misma regla. Administrar el módulo y autorizar un gasto son
 * cosas distintas, y las hacen personas distintas.
 *
 * Vale para las dos aprobaciones: la del requerimiento y la de la compra.
 */
export async function puedeAprobarCompras(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const [{ data }, limitado] = await Promise.all([
    supabase
      .from("compras_aprobadores")
      .select("usuario_id")
      .eq("usuario_id", userId)
      .maybeSingle(),
    // Un permiso limitado a secciones no aprueba aunque esté en la lista.
    esComprasLimitado(supabase, userId),
  ]);

  return Boolean(data) && !limitado;
}

/**
 * Aprobar una **orden de servicio**: su propia lista, `os_aprobadores`.
 *
 * Separada de `compras_aprobadores` a propósito: aprobar un servicio y aprobar
 * un material los decide gente distinta, y una lista que hereda de la otra en
 * silencio no permite que se separen después.
 *
 * Vive en este archivo aunque la OS sea una entidad de Mantenimiento porque es
 * un permiso que leen las pantallas de Compras —Aprobaciones es donde se
 * ejerce— y porque las dos listas se administran juntas en Configuración de
 * Compras. Tenerlas separadas era garantizar que la próxima persona encontrara
 * una y no la otra.
 *
 * **Ojo:** estar en la lista no alcanza para llegar a la pantalla. Aprobaciones
 * vive bajo `/compras`, cuyo layout manda a `/mis-pedidos` a quien no tenga el
 * módulo. Sumar a alguien acá sin darle Compras no hace nada visible.
 */
export async function puedeAprobarOS(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const [{ data }, limitado] = await Promise.all([
    supabase
      .from("os_aprobadores")
      .select("usuario_id")
      .eq("usuario_id", userId)
      .maybeSingle(),
    // Igual que `puedeAprobarCompras`: un Compras limitado no aprueba. Importa
    // porque el PATCH de `/api/mantenimiento/ordenes-servicio` deja decidir a
    // quien está en esta lista aunque no tenga Mantenimiento.
    esComprasLimitado(supabase, userId),
  ]);

  return Boolean(data) && !limitado;
}

/**
 * Si a esta persona le toca contestar lo que Mantenimiento pregunta por un
 * repuesto: está en `compras_consultados`.
 *
 * Es la gemela de `puedeAprobarCompras`, y la lista es otra a propósito —medido
 * el 26/10/2026, `compras_aprobadores` tiene cuatro personas y sólo una es quien
 * contesta—. Lo que decide no es el nivel en el módulo ni ser admin del sistema:
 * es estar en la lista.
 *
 * **No es un permiso: es un destinatario.** Contestar lo habilita
 * `puedeResponderConsulta` —acceso a Compras y la pregunta abierta, y nada más—,
 * así que quien cubre a alguien de licencia contesta sin que nadie edite la
 * lista. Esto decide a quién se le **avisa**: el push del momento
 * (`avisarAQuienDecide`) y el aviso `compras-consultas-repuestos` del resumen
 * diario y la campana.
 */
export async function esConsultadoDeCompras(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const { data } = await supabase
    .from("compras_consultados")
    .select("usuario_id")
    .eq("usuario_id", userId)
    .maybeSingle();

  return Boolean(data);
}

/** Administrar el módulo: entre otras cosas, quién está en la lista. */
export async function esAdminCompras(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelComprasDe(supabase, userId)) === "admin";
}

/**
 * **Las tres listas de abajo leen con el cliente admin, y no es una comodidad.**
 *
 * Las tres traen gente embebiendo `usuarios(...)` desde su tabla de pertenencia,
 * y `usuarios` está cerrada con `usuarios_select_self` (migración 002):
 * `using (id = auth.uid() or es_admin())`. Nunca se ensanchó, y desde la
 * `20260910091647` `es_admin()` es **sólo `admin_sistema`**. O sea que a
 * cualquier otro el embed le devuelve `usuarios: null` en todas las filas que no
 * son la suya — **sin error**, que es lo que lo volvía invisible: el `.filter()`
 * de cada función las descarta como si esas personas no existieran.
 *
 * Medido en producción el 27/11/2026, y el síntoma lo reportó quien lo sufría:
 * `compras_aprobadores` tiene cuatro —MAXI, NICO, ADMIN (Bernardo Strupp) y
 * COMPRAS (Facundo Ortiz)—, los cuatro activos. Facundo es el **encargado de
 * compras** y su rol es `encargado`, no `admin_sistema`, así que el desplegable
 * «A quien le toca aprobarla» del diálogo «Comparativa lista» le ofrecía **una
 * sola opción: él mismo**, y no podía mandarle la compra a Maxi ni a Nico. Nico y
 * Bernardo veían las cuatro porque son `admin_sistema`: por eso nadie lo vio.
 * En `/compras/configuracion` es lo mismo tres veces, en la pantalla cuyo
 * propósito es mostrar quién está en cada lista.
 *
 * **Por eso ya no reciben un cliente.** Dejarles el parámetro era dejar abierta
 * la puerta por la que entró el bug: quien escriba la próxima pantalla pasaría
 * la sesión —que es lo natural— y la lista volvería a venir corta y callada. No
 * hay nada que variar acá: estas tres **tienen** que saltear RLS para ser
 * correctas, y el permiso lo pone la pantalla (las dos de requerimientos piden
 * el módulo; Configuración pide `edicion`).
 *
 * Lo que esto expone, dicho: nombre, apellido y correo de las cuatro personas de
 * cada lista. Sus nombres ya estaban a la vista en todo el módulo —el estado de
 * la planilla dice literalmente `PARA COMPRAR (NICO)`—, y el correo llega sólo a
 * Configuración, que pide `edicion`; las dos pantallas de requerimientos lo
 * descartan al mapear antes de pasarlo al cliente.
 */

/** Quiénes pueden aprobar. Es la misma fuente que el permiso. */
export interface Aprobador {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  alias: string | null;
}

export async function aprobadoresDeCompras(): Promise<Aprobador[]> {
  const { data } = await createAdminClient()
    .from("compras_aprobadores")
    .select("alias_planilla, usuarios(id, nombre, apellido, email, activo)");

  type Usuario = { id: string; nombre: string; apellido: string; email: string; activo: boolean };

  return (data ?? [])
    .map((fila) => ({
      alias: (fila.alias_planilla ?? null) as string | null,
      usuario: fila.usuarios as unknown as Usuario | null,
    }))
    .filter((f): f is { alias: string | null; usuario: Usuario } => Boolean(f.usuario?.activo))
    .map(({ alias, usuario }) => ({
      id: usuario.id,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      email: usuario.email,
      alias,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/**
 * Quiénes pueden aprobar una orden de servicio.
 *
 * Sin alias, que es la única diferencia con `aprobadoresDeCompras()`: la
 * planilla de OS no firma la aprobación.
 */
export async function aprobadoresDeOS(): Promise<Omit<Aprobador, "alias">[]> {
  const { data } = await createAdminClient()
    .from("os_aprobadores")
    .select("usuarios(id, nombre, apellido, email, activo)");

  type Usuario = { id: string; nombre: string; apellido: string; email: string; activo: boolean };

  return (data ?? [])
    .map((fila) => fila.usuarios as unknown as Usuario | null)
    .filter((u): u is Usuario => Boolean(u?.activo))
    .map((u) => ({ id: u.id, nombre: u.nombre, apellido: u.apellido, email: u.email }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/**
 * Quiénes contestan cuando Mantenimiento le pregunta a Compras por un repuesto.
 *
 * Es la gemela de `aprobadoresDeCompras()`, sin alias, que es lo que la hace
 * igual a `aprobadoresDeOS()`: esta lista no firma nada en ninguna planilla, así
 * que `compras_consultados` no tiene `alias_planilla` y no hay nada que traer.
 *
 * Pertenecer a la lista ES el destino del aviso: a quien está acá le llega el push
 * en el momento en que alguien pregunta. Por eso es una lista propia y **no
 * `compras_aprobadores`**: medido el 26/10/2026, Facundo Ortiz —el encargado de
 * compras, a quien contesta esto— ya estaba ahí, pero esa lista tiene cuatro
 * personas y las otras tres no son quien contesta. Reusarla es repetir el error
 * que `compras-por-aprobar` ya pagó por el otro lado: le llegaba a 6 personas y 3
 * no podían aprobar. Lo explica el encabezado de la migración 20261029082249.
 *
 * Una cuenta dada de baja no figura, igual que en las otras dos: `avisarAQuienDecide`
 * tampoco le manda. Y estar en la lista no abre el módulo: la bandeja vive bajo
 * `/compras`, así que sumar a alguien sin darle Compras no le hace nada visible.
 */
export async function consultadosDeCompras(): Promise<Omit<Aprobador, "alias">[]> {
  const { data } = await createAdminClient()
    .from("compras_consultados")
    .select("usuarios(id, nombre, apellido, email, activo)");

  type Usuario = { id: string; nombre: string; apellido: string; email: string; activo: boolean };

  return (data ?? [])
    .map((fila) => fila.usuarios as unknown as Usuario | null)
    .filter((u): u is Usuario => Boolean(u?.activo))
    .map((u) => ({ id: u.id, nombre: u.nombre, apellido: u.apellido, email: u.email }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export async function tieneAccesoCompras(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  return (await nivelComprasDe(supabase, userId)) !== null;
}

/** Los tres permisos en una sola consulta, para las páginas del módulo. */
export interface PermisosCompras {
  nivel: UsuarioModulo["nivel"] | null;
  puedeEditar: boolean;
  puedeAprobar: boolean;
  /** Está en `os_aprobadores`: decide sobre las órdenes de servicio. */
  puedeAprobarOS: boolean;
  tieneAcceso: boolean;
  /**
   * El grant de Compras está limitado a secciones. Con esto, `puedeAprobar` y
   * `puedeAprobarOS` son `false` aunque esté en la lista.
   */
  limitado: boolean;
}

/**
 * **La única regla** que arma los permisos de Compras. La usan las dos copias
 * —`permisosComprasDe` para las rutas y `permisosComprasActuales` para las
 * páginas—, que antes la repetían cada una por su lado.
 */
export function armarPermisosCompras(
  nivel: UsuarioModulo["nivel"] | null,
  limitado: boolean,
  enLista: boolean,
  enListaOS: boolean
): PermisosCompras {
  return {
    nivel,
    puedeEditar: nivel === "edicion" || nivel === "admin",
    puedeAprobar: enLista && !limitado,
    puedeAprobarOS: enListaOS && !limitado,
    tieneAcceso: nivel !== null,
    limitado,
  };
}

export async function permisosComprasDe(
  supabase: SupabaseClient,
  userId: string
): Promise<PermisosCompras> {
  const [datos, ruta, { data: enLaLista }, { data: enLaDeOS }] = await Promise.all([
    rolYGrants(supabase, userId),
    rutaDelPedido(),
    // Van aparte porque la regla es más estricta: ver puedeAprobarCompras().
    // Y son dos listas distintas: un material y un servicio no los aprueba
    // necesariamente la misma persona.
    supabase.from("compras_aprobadores").select("usuario_id").eq("usuario_id", userId).maybeSingle(),
    supabase.from("os_aprobadores").select("usuario_id").eq("usuario_id", userId).maybeSingle(),
  ]);

  if (!datos || datos === "error") return armarPermisosCompras(null, datos === "error", false, false);

  return armarPermisosCompras(
    nivelEnModulo(datos.rol, datos.grants, "compras", ruta),
    comprasLimitado(datos.rol, datos.grants),
    Boolean(enLaLista),
    Boolean(enLaDeOS)
  );
}
