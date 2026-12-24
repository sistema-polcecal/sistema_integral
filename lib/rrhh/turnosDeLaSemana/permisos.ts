import { nivelEnModulo } from "@/lib/core/access";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

/**
 * Quién entra a «Turnos de la semana» y quién puede cargarlos.
 *
 * ## POR QUÉ ESTO NO USA LA LLAVE DE RR.HH.
 *
 * Los datos son de RR.HH., así que lo natural sería `tiene_acceso_check` de
 * `lib/rrhh/route-utils.ts`. Con esa llave **la pantalla no le llega a nadie
 * de los que la pidieron.** Medido contra producción el 30/11/2026:
 *
 * - De 17 usuarios activos, **6 tienen algún permiso de `rrhh`** —cuatro
 *   `admin` y dos `lectura`— y **ninguno tiene `rrhh = edicion`**.
 * - Del lado de `produccion` hay 11 permisos, y **5 de esas personas no tienen
 *   ninguno de `rrhh`**: con la llave de RR.HH. les da 403 y el módulo ni les
 *   aparece en el menú.
 *
 * O sea que una pantalla pedida «más que nada para los de Producción» la
 * cargaría únicamente la oficina de RR.HH.
 *
 * Y la salida obvia es peor que el problema: **`tiene_acceso_rrhh()` es una
 * sola llave para todo** —`fichadas`, `calculos_diarios`, `ausencias`,
 * `vacaciones`, `francos` y `rrhh_empleados_datos`, que es donde vive el
 * **valor hora**—. Darle `rrhh = lectura` a los cinco de Producción para que
 * vean una grilla de turnos les abriría los sueldos de las 70 personas.
 *
 * Por eso la llave es propia y son dos módulos. Lo que **no** cruza esa puerta
 * es el motivo de una ausencia: eso lo recorta `proyectarLaSemana()`.
 *
 * ## LA TRAMPA DE `nivelEnModulo()`
 *
 * **Le da `admin` a todo `admin_sistema`, tenga o no el grant.** Acá eso está
 * bien y es a propósito: es la llave más amplia del sistema y quien administra
 * el SdG entra a todo. Pero es justo lo contrario de lo que hace el reclamo de
 * Compras, que sale del grant explícito de `usuario_modulos` **porque** no
 * quiere meter a todo `admin_sistema`. No copiar uno para el otro.
 */

const LOS_DOS_MODULOS = ["rrhh", "produccion"] as const;

/**
 * Cualquier nivel en `rrhh` o en `produccion`, con el módulo entero: un permiso
 * limitado a secciones no entra. Es la llave de la pantalla.
 */
export function puedeVerLosTurnos(rol: Rol, grants: UsuarioModulo[]): boolean {
  return LOS_DOS_MODULOS.some((modulo) => nivelEnModulo(rol, grants, modulo) !== null);
}

/** `edicion` o `admin` en `rrhh` o en `produccion`. Es la llave de escribir. */
export function puedeCargarLosTurnos(rol: Rol, grants: UsuarioModulo[]): boolean {
  return LOS_DOS_MODULOS.some((modulo) => {
    const nivel = nivelEnModulo(rol, grants, modulo);
    return nivel === "edicion" || nivel === "admin";
  });
}

/**
 * Si a esta persona le puede llegar el **motivo** de una ausencia.
 *
 * Sólo con permiso de RR.HH., y alcanza `lectura`. Enfermedad, ART y
 * suspensión son dato médico y disciplinario: quien entra por Producción ve
 * que alguien no viene y nada más, aunque pueda cargar. Es la misma decisión
 * que ya está tomada y medida en Disponibilidad, donde el motivo nunca sale
 * del lado abierto.
 */
export function veElMotivoDeLaAusencia(rol: Rol, grants: UsuarioModulo[]): boolean {
  return nivelEnModulo(rol, grants, "rrhh") !== null;
}
