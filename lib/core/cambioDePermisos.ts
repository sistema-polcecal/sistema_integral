import { MODULOS_ORDEN, SECCIONES } from "./access";
import type { Modulo } from "./types";

/**
 * Lo que cambia cuando se reemplaza el set de permisos de un usuario
 * (`administracion/usuarios/[id]/modulos`): qué se valida, cómo se escribe en
 * la auditoría y con qué verbo.
 *
 * Vive acá y no en la ruta porque las rutas no tienen tests, y el verbo es
 * justo lo que se equivocaba en silencio: se decidía contando permisos, así que
 * achicar un permiso a una sección dejaba la cuenta igual y el registro decía
 * «conceder» cuando se había quitado algo.
 */

export interface GrantComparable {
  modulo: string;
  nivel: string;
  secciones?: string[] | null;
}

const NIVELES = ["lectura", "edicion", "admin"] as const;
const RANGO: Record<string, number> = { lectura: 1, edicion: 2, admin: 3 };

function secciones(g: GrantComparable): string[] | null {
  return g.secciones && g.secciones.length > 0 ? g.secciones : null;
}

/**
 * El set ordenado como texto, para que el antes y el después se comparen de un
 * vistazo en una consulta SQL. El limitado lleva sus secciones entre
 * corchetes: `inventario:lectura[stock]`.
 */
export function permisosComoTexto(gs: GrantComparable[]): string {
  return (
    gs
      .map((g) => {
        const s = secciones(g);
        return `${g.modulo}:${g.nivel}${s ? `[${[...s].sort().join(", ")}]` : ""}`;
      })
      .sort()
      .join(", ") || "(ninguno)"
  );
}

/**
 * Si después el usuario puede algo que antes no podía: un módulo nuevo, un
 * nivel mayor, una sección nueva o pasar de limitado a entero. Achicar un
 * permiso entero a secciones no es ganar, aunque la cuenta de filas no cambie.
 */
export function ganoAlgo(antes: GrantComparable[], despues: GrantComparable[]): boolean {
  for (const d of despues) {
    const a = antes.find((x) => x.modulo === d.modulo);
    if (!a) return true;
    if ((RANGO[d.nivel] ?? 0) > (RANGO[a.nivel] ?? 0)) return true;
    const sa = secciones(a);
    const sd = secciones(d);
    if (sa === null) continue; // antes tenía el módulo entero: nada que ganar en secciones
    if (sd === null) return true; // de limitado a entero
    if (sd.some((s) => !sa.includes(s))) return true;
  }
  return false;
}

/**
 * El primer problema de un set de permisos que llega del cliente, en
 * castellano y nombrando el dato, o `null` si está bien. Espeja el `check` de
 * la base —secciones sólo con `lectura` y no vacías— para que el error se lea
 * como algo y no como un 500 de Postgres, y además exige que cada sección esté
 * en el catálogo `SECCIONES`, que la base no conoce.
 */
export function problemaDeLosGrants(grants: unknown[]): string | null {
  const vistos = new Set<string>();
  for (const g of grants as Record<string, unknown>[]) {
    const modulo = g?.modulo;
    const nivel = g?.nivel;
    if (typeof modulo !== "string" || !(MODULOS_ORDEN as string[]).includes(modulo)) {
      return `El módulo «${String(modulo)}» no existe.`;
    }
    if (typeof nivel !== "string" || !(NIVELES as readonly string[]).includes(nivel)) {
      return `El nivel «${String(nivel)}» no existe (en ${modulo}).`;
    }
    if (vistos.has(modulo)) return `El módulo ${modulo} viene dos veces.`;
    vistos.add(modulo);

    const s = g.secciones;
    if (s === undefined || s === null) continue;
    if (!Array.isArray(s) || s.some((x) => typeof x !== "string")) {
      return `Las secciones de ${modulo} tienen que ser una lista de claves.`;
    }
    if (nivel !== "lectura") {
      return `Un permiso de ${modulo} sólo se puede limitar a secciones si es de lectura.`;
    }
    if (s.length === 0) {
      return `El permiso de ${modulo} está limitado a ninguna sección: elegí al menos una o dale el módulo entero.`;
    }
    if (new Set(s as string[]).size !== s.length) {
      return `Las secciones de ${modulo} tienen una clave repetida.`;
    }
    const validas = (SECCIONES[modulo as Modulo] ?? []).map((x) => x.clave);
    const desconocida = (s as string[]).find((x) => !validas.includes(x));
    if (desconocida !== undefined) {
      return `${modulo} no tiene una sección «${desconocida}».`;
    }
  }
  return null;
}
