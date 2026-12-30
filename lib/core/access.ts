import type { Modulo, Rol, UsuarioModulo } from "./types";

// Orden canónico en que se muestran los módulos en la navegación.
export const MODULOS_ORDEN: Modulo[] = ["rrhh", "mantenimiento", "remises", "compras", "inventario", "produccion", "despacho", "facturacion", "cantera", "calidad", "taller_vial", "trituracion", "seguridad_higiene", "ventas"];

/** Cómo se le dice a cada módulo en pantalla. */
export const NOMBRE_DEL_MODULO: Record<Modulo, string> = {
  rrhh: "RRHH", mantenimiento: "Mantenimiento", remises: "Remises", compras: "Compras",
  inventario: "Inventario", produccion: "Producción", despacho: "Despacho",
  facturacion: "Facturación", cantera: "Cantera", calidad: "Calidad",
  taller_vial: "Taller Vial", trituracion: "Trituración", seguridad_higiene: "Seguridad e Higiene",
  ventas: "Ventas",
};

/**
 * Devuelve los módulos que un usuario puede ver, en orden canónico.
 * admin_sistema ve todo; el resto ve solo lo que tenga concedido en usuario_modulos.
 */
export function modulosVisibles(rol: Rol, grants: UsuarioModulo[]): Modulo[] {
  if (rol === "admin_sistema") return [...MODULOS_ORDEN];
  const concedidos = new Set(grants.map((g) => g.modulo));
  return MODULOS_ORDEN.filter((m) => concedidos.has(m));
}

/** Una sección de un módulo: qué pantallas y qué rutas de API cubre. */
export interface Seccion {
  clave: string;
  label: string;
  /** Prefijos de página que abre. Una ruta queda cubierta si es el prefijo o cuelga de él. */
  paginas: string[];
  /**
   * Prefijos que cuelgan de los suyos y son de **otra** sección: ésta no los
   * abre. La que los declara en `paginas` los abre igual.
   */
  salvo?: string[];
  /** Prefijos de API que abre, con la misma regla. */
  apis: string[];
}

/** Secciones de un módulo a las que se puede limitar un permiso de lectura. */
export const SECCIONES: Partial<Record<Modulo, Seccion[]>> = {
  inventario: [
    { clave: "stock", label: "Stock", paginas: ["/inventario/stock"], apis: ["/api/inventario/articulos"] },
  ],
  /*
   * Compras: secciones sólo de pantallas, porque los datos de Compras son
   * `using (true)` y no hay nada que cerrar en la base. Las APIs de escritura
   * no se listan: piden edición, y un permiso de lectura limitado no la tiene.
   * Tablero y Comparativas enlazan al detalle de un pedido, que es de la
   * sección «requerimientos».
   */
  compras: [
    { clave: "tablero", label: "Tablero", paginas: ["/compras/tablero"], apis: [] },
    { clave: "requerimientos", label: "Requerimientos", paginas: ["/compras/requerimientos"], apis: [] },
    { clave: "comparativas", label: "Comparativas", paginas: ["/compras/comparativas"], apis: [] },
    { clave: "consultas", label: "Consultas de repuestos", paginas: ["/compras/consultas"], apis: ["/api/compras/consultas"] },
    { clave: "proveedores", label: "Proveedores", paginas: ["/compras/proveedores"], apis: [] },
    { clave: "ubicaciones", label: "Ubicaciones", paginas: ["/compras/ubicaciones"], apis: [] },
    /*
     * El informe mensual. Su API **sí** se lista, a diferencia del resto:
     * la pantalla la llama para leer el informe, y sin ella la sección
     * mostraría una página que no puede traer sus números. Que esté acá no
     * abre el informe de la empresa — quien entra con un permiso limitado lo
     * ve recortado a sus áreas, y eso lo decide `informeParaPantalla()`.
     * Escribir los textos y emitir siguen pidiendo nivel de edición, que un
     * limitado no tiene.
     */
    { clave: "informes", label: "Informe mensual", paginas: ["/compras/informes"], apis: ["/api/compras/informes"] },
  ],
  /*
   * Mantenimiento: la base cierra el módulo entero al limitado (migración
   * 20261224094442) y para él lee el servidor, con `lecturaDeMantenimiento()`.
   * Las APIs que se listan son las que sus pantallas llaman; el cuaderno es de
   * «partes-contratista», y la hoja de impresión de las órdenes, de
   * «planificacion». Asignación RR.HH y Configuración no se ofrecen.
   */
  mantenimiento: [
    {
      clave: "equipos", label: "Equipos",
      paginas: ["/mantenimiento/equipos"],
      apis: ["/api/mantenimiento/equipos"],
    },
    {
      clave: "mtbf", label: "MTBF",
      paginas: ["/mantenimiento/mtbf"],
      apis: [],
    },
    {
      clave: "costos", label: "Costos",
      paginas: ["/mantenimiento/costos"],
      apis: [],
    },
    {
      clave: "avisos", label: "Avisos",
      paginas: ["/mantenimiento/avisos"],
      apis: ["/api/mantenimiento/avisos"],
    },
    {
      clave: "ordenes", label: "Órdenes de trabajo",
      paginas: ["/mantenimiento/ordenes"],
      apis: ["/api/mantenimiento/ordenes", "/api/mantenimiento/repuestos", "/api/mantenimiento/inventario"],
    },
    {
      clave: "tareas-preventivas", label: "Tareas preventivas",
      paginas: ["/mantenimiento/tareas-preventivas"],
      apis: ["/api/mantenimiento/tareas-preventivas"],
    },
    {
      clave: "mantenimientos", label: "Mantenimientos programados",
      paginas: ["/mantenimiento/mantenimientos"],
      apis: [],
    },
    {
      clave: "ordenes-servicio", label: "Órdenes de servicio",
      paginas: ["/mantenimiento/ordenes-servicio"],
      apis: ["/api/mantenimiento/comparativas"],
    },
    {
      clave: "partes-contratista", label: "Partes de contratista",
      paginas: ["/mantenimiento/partes-contratista"],
      apis: ["/api/mantenimiento/cuaderno"],
    },
    {
      clave: "planificacion", label: "Programación",
      paginas: ["/mantenimiento/planificacion", "/mantenimiento/ordenes/imprimir"],
      apis: ["/api/mantenimiento/calendario", "/api/mantenimiento/planificacion"],
    },
    {
      clave: "analisis", label: "Análisis",
      paginas: ["/mantenimiento/analisis"],
      apis: ["/api/mantenimiento/analisis"],
    },
    {
      clave: "produccion", label: "Producción",
      paginas: ["/mantenimiento/produccion"],
      apis: ["/api/mantenimiento/produccion"],
    },
    {
      clave: "historial", label: "Historial",
      paginas: ["/mantenimiento/historial"],
      apis: [],
    },
  ],
  /*
   * Producción: como Mantenimiento, la base cierra el módulo entero al limitado
   * (migración 20261224103559) y para él lee el servidor, con
   * `lecturaDeProduccion()`. Las APIs no se listan: ninguna de estas pantallas
   * lee por API, y las que escriben piden edición. «Renglones del parte» es sólo
   * de administradores y no se ofrece.
   */
  produccion: [
    { clave: "dia", label: "El día", paginas: ["/produccion/dia", "/produccion/parte"], apis: [] },
    { clave: "resumenes", label: "Resúmenes", paginas: ["/produccion/resumenes"], apis: [] },
    {
      clave: "molinos", label: "Molinos",
      paginas: ["/produccion/molinos"],
      salvo: ["/produccion/molinos/mes", "/produccion/molinos/sin-explicar"],
      apis: [],
    },
    { clave: "molinos-mes", label: "Molinos del mes", paginas: ["/produccion/molinos/mes"], apis: [] },
    { clave: "sin-explicar", label: "Paradas sin explicar", paginas: ["/produccion/molinos/sin-explicar"], apis: [] },
  ],
  /*
   * Calidad: como Producción, la base cierra el módulo entero al limitado
   * (migración 20261224110204) y para él lee el servidor, con
   * `lecturaDeCalidad()`. La única API es el Excel de la curva, que sólo lee; las
   * demás escriben, y traer la planilla de envases tampoco es de un limitado. No
   * se ofrecen el tablero, «Cargar muestra» ni los catálogos de administradores.
   *
   * Una página nueva debajo de `/calidad/ensayos` o `/calidad/envases` va en el
   * `salvo` de esa raíz: lo comprueba `access.test.ts`.
   */
  calidad: [
    { clave: "carbonilla", label: "Carbonilla: stock", paginas: ["/calidad/carbonilla"], apis: [] },
    { clave: "carbonilla-movimientos", label: "Carbonilla: movimientos", paginas: ["/calidad/movimientos"], apis: [] },
    { clave: "conciliacion", label: "Carbonilla: conciliación", paginas: ["/calidad/conciliacion"], apis: [] },
    {
      clave: "envases", label: "Envases: stock",
      paginas: ["/calidad/envases"],
      salvo: [
        "/calidad/envases/movimientos",
        "/calidad/envases/periodo",
        "/calidad/envases/proveedores",
      ],
      apis: [],
    },
    { clave: "envases-movimientos", label: "Envases: movimientos", paginas: ["/calidad/envases/movimientos"], apis: [] },
    { clave: "envases-periodo", label: "Envases: por período", paginas: ["/calidad/envases/periodo"], apis: [] },
    { clave: "envases-proveedores", label: "Envases: proveedores", paginas: ["/calidad/envases/proveedores"], apis: [] },
    {
      clave: "ensayos", label: "Ensayos: muestras",
      paginas: ["/calidad/ensayos"],
      salvo: [
        "/calidad/ensayos/nueva",
        "/calidad/ensayos/alimentacion",
        "/calidad/ensayos/indicadores",
        "/calidad/ensayos/curva",
        "/calidad/ensayos/reporte",
        "/calidad/ensayos/productos",
        "/calidad/ensayos/limites",
      ],
      apis: [],
    },
    { clave: "alimentacion", label: "Ensayos: alimentación F1 y F2", paginas: ["/calidad/ensayos/alimentacion"], apis: [] },
    { clave: "indicadores", label: "Ensayos: indicadores", paginas: ["/calidad/ensayos/indicadores"], apis: [] },
    {
      clave: "curva", label: "Ensayos: curva granulométrica",
      paginas: ["/calidad/ensayos/curva"],
      apis: ["/api/calidad/ensayos/curva/export"],
    },
    { clave: "reporte", label: "Ensayos: reporte del día", paginas: ["/calidad/ensayos/reporte"], apis: [] },
    { clave: "historico", label: "Histórico", paginas: ["/calidad/historico"], apis: [] },
  ],
  /*
   * Despacho: como Calidad, la base cierra el módulo entero al limitado
   * (migración 20261226124808) y para él lee el servidor, con
   * `lecturaDeDespacho()`. La API de recepciones se lista por el recibo de
   * entrega, que un limitado sí baja. El prefijo alcanza también a la orden de
   * compra (`…/<id>/pdf`) y al `GET` de la lista: ésas lo rechazan ellas, con
   * `tieneDespachoEntero()`, y lo mismo tiene que hacer una ruta nueva de ahí
   * que él no deba ver. No se ofrecen el tablero ni los catálogos de
   * administradores.
   */
  despacho: [
    { clave: "movimientos", label: "Movimientos diarios", paginas: ["/despacho/movimientos"], apis: [] },
    { clave: "ordenes", label: "Órdenes de carga", paginas: ["/despacho/ordenes"], apis: [] },
    {
      clave: "recepciones", label: "Recepción de material",
      paginas: ["/despacho/recepciones"],
      salvo: ["/despacho/recepciones/proveedores", "/api/despacho/recepciones/proveedores"],
      apis: ["/api/despacho/recepciones"],
    },
  ],
  /*
   * Cantera: como Despacho, la base cierra el módulo entero al limitado
   * (migración 20261229164828) y para él lee el servidor, con
   * `lecturaDeCantera()`. Ninguna API se lista: estas pantallas no leen por API,
   * y las que alcanzan con Lectura reescriben las pesadas o crean un documento en
   * Drive. «Registros» lleva las fichas de voladuras y bochones. No se ofrecen el
   * tablero, las páginas de carga ni los catálogos de administradores.
   */
  cantera: [
    {
      clave: "registros", label: "Registros",
      paginas: ["/cantera/registros", "/cantera/voladuras", "/cantera/bochones"],
      salvo: ["/cantera/voladuras/nueva", "/cantera/bochones/nuevo"],
      apis: [],
    },
    {
      clave: "acarreo", label: "Acarreo",
      paginas: ["/cantera/acarreo"],
      salvo: ["/cantera/acarreo/cargar"],
      apis: [],
    },
    {
      clave: "destape", label: "Destape",
      paginas: ["/cantera/destape"],
      salvo: ["/cantera/destape/cargar"],
      apis: [],
    },
    { clave: "cubicacion", label: "Cubicación", paginas: ["/cantera/cubicacion"], apis: [] },
    { clave: "informes", label: "Informe mensual", paginas: ["/cantera/informes"], apis: [] },
  ],
  /*
   * Trituración: como Cantera, la base cierra el módulo entero al limitado
   * (migración 20261230003445) y para él lee el servidor, con
   * `lecturaDeTrituracion()`. Del Excel del informe se lleva sólo los totales:
   * los partes son de la otra sección. No se ofrecen el tablero, que resume las
   * dos, ni el catálogo de plantas, que es de administradores.
   */
  trituracion: [
    { clave: "partes", label: "Partes", paginas: ["/trituracion/partes"], apis: [] },
    {
      clave: "informes", label: "Informe mensual",
      paginas: ["/trituracion/informes"],
      apis: ["/api/trituracion/informes/export"],
    },
  ],
  /*
   * Taller Vial: como Trituración, la base cierra el módulo entero al limitado
   * (migración 20261230003835) y para él lee el servidor, con
   * `lecturaDeTallerVial()`. Los repuestos de un trabajo son la misma url para
   * Services y Reparaciones: la ruta mira qué id llegó. Las demás APIs escriben o
   * releen la planilla. No se ofrece el tablero, que resume todas.
   */
  taller_vial: [
    { clave: "cargas", label: "Cargas", paginas: ["/taller-vial/cargas"], apis: [] },
    { clave: "estados", label: "Estados", paginas: ["/taller-vial/estados"], apis: [] },
    {
      clave: "services", label: "Services",
      paginas: ["/taller-vial/services"],
      apis: ["/api/taller-vial/repuestos"],
    },
    {
      clave: "reparaciones", label: "Reparaciones",
      paginas: ["/taller-vial/reparaciones"],
      apis: ["/api/taller-vial/repuestos"],
    },
    { clave: "partes", label: "Partes diarios", paginas: ["/taller-vial/partes"], apis: [] },
    {
      clave: "informes", label: "Informe mensual",
      paginas: ["/taller-vial/informes"],
      apis: ["/api/taller-vial/informes/export"],
    },
  ],
  /*
   * Ventas: como Taller Vial, la base cierra el módulo entero al limitado
   * (migración 20261230191344) y para él lee el servidor, con
   * `lecturaDeVentas()`. La única API es la ficha de un cliente, que recorta ella
   * según las secciones. El prefijo alcanza también al listado, que lo rechaza la
   * ruta; una nueva de ahí que un limitado no deba ver tiene que hacer lo mismo.
   * No se ofrece el tablero, que resume las tres.
   */
  ventas: [
    { clave: "seguimiento", label: "Seguimiento", paginas: ["/ventas/crm/seguimiento"], apis: [] },
    {
      clave: "clientes", label: "Clientes",
      paginas: ["/ventas/crm/clientes"],
      salvo: ["/api/ventas/clientes/importar"],
      apis: ["/api/ventas/clientes"],
    },
    { clave: "oportunidades", label: "Oportunidades", paginas: ["/ventas/crm/oportunidades"], apis: [] },
  ],
};

/** La ruta base de un módulo: `taller_vial` → `/taller-vial`. */
export function rutaDeModulo(modulo: Modulo): string {
  return "/" + modulo.replace(/_/g, "-");
}

/** ¿El prefijo cubre la ruta? Es el prefijo mismo o algo que cuelga de él con `/`. */
function cubre(prefijo: string, ruta: string): boolean {
  return ruta === prefijo || ruta.startsWith(prefijo + "/");
}

/** El módulo dueño de una ruta, de página o de API, o null si no es de ninguno. */
export function moduloDeRuta(ruta: string): Modulo | null {
  for (const m of MODULOS_ORDEN) {
    const base = rutaDeModulo(m);
    if (cubre(base, ruta) || cubre("/api" + base, ruta)) return m;
  }
  return null;
}

/**
 * ¿Alguna de las `secciones` cubre esta ruta? Cada sección declara prefijos de
 * página y de API; vale la regla del prefijo entero, así `/inventario/stockviejo`
 * no cuelga de `/inventario/stock`. Lo que una sección pone en `salvo` no lo abre
 * ella, aunque cuelgue de sus prefijos. Una clave que no está en el catálogo no cubre
 * nada (cerrado por defecto).
 */
export function rutaPermitida(
  modulo: Modulo,
  secciones: string[],
  ruta: string,
  catalogo: Partial<Record<Modulo, Seccion[]>> = SECCIONES
): boolean {
  return (catalogo[modulo] ?? []).some(
    (s) =>
      secciones.includes(s.clave) &&
      [...s.paginas, ...s.apis].some((p) => cubre(p, ruta)) &&
      // También `p.algo`: Next arma rutas internas así (`/curva.segments/…`), y
      // sin esto pasarían como si colgaran de la sección de arriba.
      !s.salvo?.some((p) => cubre(p, ruta) || ruta.startsWith(p + "."))
  );
}

/** Adónde mandar a quien tiene el módulo limitado: la primera página de su primera sección. */
export function primeraPagina(
  modulo: Modulo,
  secciones: string[],
  catalogo: Partial<Record<Modulo, Seccion[]>> = SECCIONES
): string | null {
  const s = (catalogo[modulo] ?? []).find((x) => secciones.includes(x.clave) && x.paginas.length > 0);
  return s ? s.paginas[0] : null;
}

/**
 * Nivel de acceso del usuario dentro de un módulo puntual.
 * admin_sistema siempre tiene nivel "admin"; el resto usa su grant en
 * usuario_modulos (o null si no tiene acceso a ese módulo).
 *
 * Un grant limitado a secciones es **null sin `ruta`**, como si no tuviera el
 * módulo: el acceso al módulo entero es cerrado por defecto. Con `ruta`, en
 * cambio, devuelve `"lectura"` si esa ruta cae dentro de sus secciones
 * (`rutaPermitida`) y null si no. Es el espejo de `tiene_acceso_inventario()`
 * en la base, que tampoco deja pasar a un grant con `secciones` al módulo entero.
 * Quien pregunta por nivel sin pasar la ruta —el caso de casi todas las
 * pantallas— sigue sin abrir de más.
 */
export function nivelEnModulo(
  rol: Rol,
  grants: UsuarioModulo[],
  modulo: Modulo,
  ruta?: string
): UsuarioModulo["nivel"] | null {
  if (rol === "admin_sistema") return "admin";
  const grant = grants.find((g) => g.modulo === modulo);
  if (!grant) return null;
  if (grant.secciones && grant.secciones.length > 0) {
    return ruta !== undefined && rutaPermitida(modulo, grant.secciones, ruta) ? "lectura" : null;
  }
  return grant.nivel;
}

/**
 * Rutas que el portón deja pasar a quien tiene el módulo limitado a secciones,
 * aunque ninguna de sus secciones las incluya.
 *
 * - Son rutas que llaman pantallas de fuera del módulo, sobre todo
 *   `NuevoRequerimientoModal` desde Mis pedidos (decisión del usuario del 18/12/2026).
 *   Las de Mantenimiento son dar un aviso y ver los propios, y elegir el equipo
 *   en un pedido.
 * - **La lista no mira el método**: una ruta con un GET sin guarda no entra aunque
 *   de afuera se use sólo su POST. Por eso no está `/api/mantenimiento/ordenes`.
 * - Van exactas, nunca como prefijo: un prefijo abriría todo el subárbol.
 * - Cada una tiene que llevar su propio chequeo en la ruta, porque el portón
 *   deja de cubrirla.
 */
export const APIS_ABIERTAS: Partial<Record<Modulo, string[]>> = {
  compras: [
    "/api/compras/requerimientos",
    "/api/compras/requerimientos/reutilizar",
    "/api/compras/mi-area",
    "/api/compras/ubicaciones",
    "/api/compras/mis-pedidos/reporte",
  ],
  mantenimiento: [
    "/api/mantenimiento/equipos-y-sectores",
    "/api/mantenimiento/avisos",
    "/api/mantenimiento/avisos/trabajo",
    "/api/mantenimiento/fotos",
    // `/mis-avisos` muestra las fotos de los avisos. La ruta pide sesión y
    // usuario activo, y lee el aviso con la sesión (policy `avisos_read`).
    "/api/mantenimiento/avisos/foto",
  ],
};

/** Qué hace el portón con una ruta: dejarla pasar, mandar a otra página o negarla. */
export type Porton = { tipo: "pasa" } | { tipo: "redirigir"; a: string } | { tipo: "prohibido" };

/**
 * La decisión pura del portón para un grant concreto. Pasa el admin, quien no
 * tiene grant o lo tiene entero, y quien tiene la ruta dentro de sus secciones.
 * Si no: una API se niega y una página redirige a la primera sección que sí tiene
 * (o al inicio si la clave no existe en el catálogo).
 * Antes de negar o redirigir, deja pasar las rutas de `abiertas` por igualdad exacta.
 */
export function decidirPorton(
  rol: Rol | null,
  grant: UsuarioModulo | null,
  ruta: string,
  abiertas: Partial<Record<Modulo, string[]>> = APIS_ABIERTAS
): Porton {
  if (rol === "admin_sistema" || !grant || !grant.secciones?.length) return { tipo: "pasa" };
  if (abiertas[grant.modulo]?.includes(ruta)) return { tipo: "pasa" };
  if (rutaPermitida(grant.modulo, grant.secciones, ruta)) return { tipo: "pasa" };
  if (ruta.startsWith("/api/")) return { tipo: "prohibido" };
  return { tipo: "redirigir", a: primeraPagina(grant.modulo, grant.secciones) ?? "/" };
}

/**
 * ¿Puede ver esta sección? Sí si es admin_sistema, o si tiene el módulo entero,
 * o si su permiso limitado la incluye.
 */
export function puedeVerSeccion(
  rol: Rol,
  grants: UsuarioModulo[],
  modulo: Modulo,
  seccion: string
): boolean {
  if (rol === "admin_sistema") return true;
  const grant = grants.find((g) => g.modulo === modulo);
  if (!grant) return false;
  if (!grant.secciones?.length) return true;
  return grant.secciones.includes(seccion);
}

/** Módulos donde el permiso está limitado a secciones, con cuáles. */
export function seccionesLimitadas(
  rol: Rol,
  grants: UsuarioModulo[]
): Partial<Record<Modulo, string[]>> {
  if (rol === "admin_sistema") return {};
  const salida: Partial<Record<Modulo, string[]>> = {};
  for (const g of grants) {
    if (g.secciones && g.secciones.length > 0) salida[g.modulo] = g.secciones;
  }
  return salida;
}

/** Los módulos que tiene enteros: `modulosVisibles` sin los que sólo ve en parte. */
export function modulosConAccesoCompleto(rol: Rol, grants: UsuarioModulo[]): Modulo[] {
  return MODULOS_ORDEN.filter((m) => nivelEnModulo(rol, grants, m) !== null);
}

/**
 * Quién administra el SdG mismo: la pestaña **Administración** —usuarios y sus
 * permisos, empresas, sectores— y las tres rutas de Odoo que se gatean con la
 * misma llave.
 *
 * **Sólo `admin_sistema`.** Hasta el 10/09/2026 la regla era
 * `admin_sistema || admin`, escrita cuatro veces: el Sidebar, las dos
 * pantallas de `/administracion` y `es_admin_check` de
 * `lib/core/route-utils.ts`. Con eso, el único usuario con rol `admin` —una
 * cuenta de soporte externa que entró por Mantenimiento— podía crear usuarios
 * y concederse a sí mismo cualquier módulo. Un permiso que se puede ampliar
 * solo no es un permiso, y el resto del sistema ya no le daba nada por rol:
 * `modulosVisibles` y `nivelEnModulo` (arriba) lo tratan como a un encargado
 * desde que se escribieron.
 *
 * Así que `admin` quedó como un rol sin poder propio: lo que podía hacer salía
 * de sus grants en `usuario_modulos`. Y como eso es exactamente lo que hace un
 * `encargado` —ni el código ni una policy los distinguían—, el mismo día se
 * unificaron los dos en `encargado` y `admin` dejó de existir para el sistema
 * (ver `Rol` en `./types.ts`). Espejo de `es_admin_sistema()` en la base.
 *
 * Vive acá y no en cada pantalla porque cuatro copias de una regla de permisos
 * son tres de más: la que se olvida de cambiar es la que queda abierta.
 */
export function esAdminDelNucleo(rol: Rol | null | undefined): boolean {
  return rol === "admin_sistema";
}

/**
 * Quién puede usar el asistente de IA.
 *
 * **No es un permiso de datos.** Lo que el asistente le muestra a cada uno sale
 * de RLS, igual que en las pantallas: la consulta la ejecuta la sesión del
 * usuario. Esto es un permiso de **gasto** — cada pregunta son dos o tres
 * llamadas a un modelo — y por eso arranca cerrado y se abre de a poco.
 *
 * `admin_sistema` pasa siempre, como en el resto del núcleo: es quien concede
 * el permiso, y obligarlo a concedérselo a sí mismo para poder probar no
 * protege de nada.
 *
 * Vive acá y no en la ruta por la misma razón que `esAdminDelNucleo`: cuatro
 * copias de una regla de permisos son tres de más.
 *
 * Recibe lo mínimo —un rol y la bandera— y no un `Usuario` entero a propósito:
 * quien pregunta suele venir de un `select` corto que no trae el resto de la
 * fila, y pedirle la interfaz completa lo obligaría a inventar los campos que
 * no usa. Mismo criterio que `esAdminDelNucleo`, que recibe un `Rol` pelado.
 */
export function puedeUsarAsistente(
  usuario: { rol: Rol; puede_usar_asistente?: boolean | null } | null | undefined
): boolean {
  if (!usuario) return false;
  if (usuario.rol === "admin_sistema") return true;
  return usuario.puede_usar_asistente === true;
}
