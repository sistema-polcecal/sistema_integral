/**
 * Lo que decide la pantalla de enlazar un proveedor con Odoo, sacado del
 * componente para poder probarlo sin DOM: qué empresas faltan, cómo se juzga
 * cada candidato, qué se hace con cada respuesta de la ruta.
 *
 * **No toma ninguna decisión de fondo.** Qué se bloquea y qué se avisa lo decide
 * `frenoDelCandidato()` —y la ruta lo vuelve a decidir al escribir—; acá sólo se
 * lo junta por empresa para pintarlo. Los motivos se muestran tal cual salen de
 * allá, porque reescribirlos acá haría vivir el mensaje en dos lugares.
 */
import { frenoDelCandidato, empresasDelEnlace, type CandidatoParaEnlazar } from "./enlaceAMano";

/** Lo que vale el desplegable cuando el proveedor trabaja con las dos. */
export const OPCION_AMBAS = "ambas";

/**
 * Lo mismo que `MINIMO_DE_CARACTERES` de `lib/odoo/partnersParaEnlazar.ts`, que
 * acá no se importa porque arrastraría el cliente de Odoo al navegador. Un test
 * los ata.
 */
export const MINIMO_PARA_BUSCAR = 3;

export function consultaValida(q: string): boolean {
  return q.trim().length >= MINIMO_PARA_BUSCAR;
}

export interface EmpresaDeLaPantalla {
  id: string;
  nombre: string;
  odoo_company_id: number | null;
}

export interface ProveedorDeLaPantalla {
  nombre: string;
  cuit: string | null;
  empresa_id: string | null;
  trabaja_con_ambas: boolean;
}

/** El proveedor ya dice de qué empresa es: no hay nada que preguntar. */
export function declaraEmpresa(p: Pick<ProveedorDeLaPantalla, "empresa_id" | "trabaja_con_ambas">): boolean {
  return p.trabaja_con_ambas || p.empresa_id !== null;
}

/**
 * Lo que se manda de la empresa. Si el proveedor la declara no se manda nada,
 * como la ruta, que en ese caso ignora lo que llegue.
 */
export function empresaParaEnviar(
  proveedor: ProveedorDeLaPantalla,
  eleccion: string
): { empresa_id?: string | null; trabaja_con_ambas?: boolean } {
  if (declaraEmpresa(proveedor)) return {};
  if (eleccion === OPCION_AMBAS) return { empresa_id: null, trabaja_con_ambas: true };
  if (eleccion === "") return {};
  return { empresa_id: eleccion, trabaja_con_ambas: false };
}

export interface EmpresasDelModal {
  /** Hay que preguntar y todavía no se eligió: no se puede juzgar a nadie. */
  faltaElegir: boolean;
  /** Donde el enlace se haría: faltan y alguien las eligió o el proveedor las declara. */
  pendientes: { id: string; nombre: string; odooCompanyId: number }[];
  /** Donde ya hay un enlace: no se tocan desde acá. */
  yaEnlazadas: string[];
}

export function empresasDelModal(
  proveedor: ProveedorDeLaPantalla,
  eleccion: string,
  todas: EmpresaDeLaPantalla[],
  enlazadasIds: string[]
): EmpresasDelModal {
  const faltaElegir = !declaraEmpresa(proveedor) && eleccion === "";
  const objetivo = faltaElegir ? [] : empresasDelEnlace(proveedor, empresaParaEnviar(proveedor, eleccion), todas);
  const nombre = (id: string) => todas.find((e) => e.id === id)?.nombre ?? id;
  const conNombre = objetivo.map((e) => ({ ...e, nombre: nombre(e.id) }));
  return {
    faltaElegir,
    pendientes: conNombre.filter((e) => !enlazadasIds.includes(e.id)),
    yaEnlazadas: conNombre.filter((e) => enlazadasIds.includes(e.id)).map((e) => e.nombre),
  };
}

export type JuicioDelCandidato =
  | { tipo: "bloquea"; motivos: string[]; salteadas: string[] }
  | { tipo: "avisa"; motivos: string[]; salteadas: string[] }
  | { tipo: "libre"; motivos: string[]; salteadas: string[] };

/**
 * Qué pasaría con este candidato en las empresas donde se enlazaría.
 *
 * **Bloquea sólo si bloquea en todas**: con «las dos», un partner propio de una
 * empresa se enlaza en esa y se saltea en la otra, que es lo que hace la ruta; y
 * eso se dice (`salteadas`) en vez de ofrecerlo como si fuera completo. Los
 * avisos se juntan sin repetir. Con una sola empresa el motivo va sin prefijo.
 */
export function juzgarCandidato(
  candidato: CandidatoParaEnlazar,
  pendientes: { nombre: string; odooCompanyId: number }[],
  cuitDelProveedor: string | null
): JuicioDelCandidato {
  const variasEmpresas = pendientes.length > 1;
  const motivos: string[] = [];
  const salteadas: string[] = [];
  let sePuedeEnAlguna = false;

  for (const e of pendientes) {
    const freno = frenoDelCandidato(candidato, e.odooCompanyId, cuitDelProveedor);
    if (freno.tipo === "bloquea") {
      salteadas.push(variasEmpresas ? `${e.nombre}: ${freno.motivo}` : freno.motivo);
      continue;
    }
    sePuedeEnAlguna = true;
    if (freno.tipo === "avisa" && !motivos.includes(freno.motivo)) motivos.push(freno.motivo);
  }

  if (!sePuedeEnAlguna) return { tipo: "bloquea", motivos: salteadas, salteadas: [] };
  return { tipo: motivos.length ? "avisa" : "libre", motivos, salteadas };
}

export type RespuestaDelEnlace =
  | { tipo: "ok"; enlaces: { empresa: string; partnerId: number }[]; avisos: string[]; cuitCopiado: string | null }
  | { tipo: "confirmar"; motivos: string[] }
  | { tipo: "error"; mensaje: string };

/**
 * Qué hacer con lo que contestó el POST. El 409 con `requiereConfirmar` es el
 * único que se levanta repitiendo el pedido; cualquier otro 409 es un freno
 * duro y se muestra como el error que es.
 */
export function leerRespuestaDelEnlace(status: number, body: unknown): RespuestaDelEnlace {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" && v ? v : null);
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

  if (status === 409 && b.requiereConfirmar === true) {
    const motivos = lista(b.avisos);
    return { tipo: "confirmar", motivos: motivos.length ? motivos : [texto(b.error) ?? "Hay un aviso que confirmar."] };
  }
  if (status >= 200 && status < 300) {
    return {
      tipo: "ok",
      enlaces: Array.isArray(b.enlaces) ? (b.enlaces as { empresa: string; partnerId: number }[]) : [],
      avisos: lista(b.avisos),
      cuitCopiado: texto(b.cuitCopiado),
    };
  }
  return { tipo: "error", mensaje: texto(b.error) ?? `No se pudo enlazar (${status}).` };
}

/**
 * Qué dice la lista cuando no hay candidatos. **Si la consulta exacta falló el
 * vacío no prueba nada**: decir «no está en Odoo» mandaría a crear el duplicado
 * que esta pantalla existe para evitar.
 */
export function textoSinCandidatos(avisoDeLaBusquedaExacta: string | null): string {
  return avisoDeLaBusquedaExacta
    ? "No apareció ninguno, pero la búsqueda por CUIT falló: no se puede asegurar que no esté en Odoo."
    : "Ningún proveedor de Odoo coincide con lo escrito.";
}

/** El aviso del modo degradado, con lo que dijo Odoo tal cual; null si no hay. */
export function textoDelAvisoDeBusqueda(avisoDeLaBusquedaExacta: string | null): string | null {
  if (!avisoDeLaBusquedaExacta) return null;
  return `La búsqueda exacta por CUIT falló y se muestra sólo la búsqueda por nombre, así que puede faltar el proveedor correcto aunque esté en Odoo. Odoo dijo: ${avisoDeLaBusquedaExacta}`;
}
