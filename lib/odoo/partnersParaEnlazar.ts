/**
 * Buscar en Odoo los `res.partner` entre los que una persona elige a cuál
 * enlazar un proveedor del SdG. Sólo lee: ninguna función de acá escribe.
 *
 * La ruta se queda con lo HTTP —permiso, validación, códigos de estado— y este
 * archivo con la consulta a Odoo y la traducción de un `res.partner` crudo a
 * `CandidatoParaEnlazar`. Así lo que decide qué se busca y cómo se devuelve vive
 * en un lugar que se puede probar sin levantar una ruta.
 *
 * Son dos consultas cuando lo escrito es un CUIT: la ancha, por nombre y por
 * los últimos seis dígitos, y una exacta por el `vat` entero. Quien escribe un
 * CUIT completo busca *ese* partner, y no puede depender de que la ancha, que
 * sale por nombre y con tope, no lo haya cortado.
 */
import { normalizarCuit } from "@/lib/core/cuit";
import type { CandidatoParaEnlazar } from "@/lib/compras/enlaceAMano";
import { buscarLeer, idDeRelacion, mensajeDeOdoo, type Dominio } from "./client";
import { dominioPorCuit } from "./partnerDeProveedor";

export const MINIMO_DE_CARACTERES = 3;
export const TOPE_DE_CANDIDATOS = 50;

const CAMPOS = ["name", "vat", "company_id", "active", "parent_id", "supplier_rank"];

interface PartnerCrudo {
  id: number;
  name: string;
  vat: string | false;
  company_id: unknown;
  active: boolean;
  parent_id: unknown;
  supplier_rank: number;
}

/**
 * El dominio: por nombre, o por CUIT cuando lo escrito lo es.
 *
 * **No lleva `supplier_rank > 0`**, que es lo que mira el cruce masivo. El
 * partner que falta enlazar suele ser justo uno que nadie usó como proveedor
 * (`supplier_rank` 0): filtrarlo lo vuelve invisible, la pantalla dice «no está
 * en Odoo» y alguien crea el duplicado que esta búsqueda existe para evitar.
 */
export function dominioDeBusqueda(q: string): Dominio {
  const nombre = ["name", "ilike", q];
  // Once dígitos al normalizar: es un CUIT, aunque venga con guiones.
  if (normalizarCuit(q)) return ["|", nombre, ...dominioPorCuit(q)];
  return [nombre];
}

/**
 * Cuando lo escrito es un CUIT, el partner cuyo `vat` coincide exacto va primero.
 *
 * El dominio trae también a los que sólo comparten los últimos seis dígitos y la
 * lista sale ordenada por nombre, así que con el tope esos podrían empujar al
 * exacto más allá del corte: el dato correcto desaparecería y sólo lo insinuaría
 * un `hayMas` que nadie lee como «faltó el bueno». El orden entre el resto no
 * cambia. Con un `q` que no es CUIT devuelve la lista tal cual.
 */
export function conElExactoPrimero<T extends { vat: string | null }>(candidatos: T[], q: string): T[] {
  const buscado = normalizarCuit(q);
  if (!buscado) return candidatos;
  const exactos = candidatos.filter((c) => normalizarCuit(c.vat) === buscado);
  return [...exactos, ...candidatos.filter((c) => normalizarCuit(c.vat) !== buscado)];
}

/** Las formas en que Odoo puede tener guardado un CUIT entero: pelado o con guiones. */
export function dominioDelVatExacto(q: string): Dominio {
  const d = normalizarCuit(q);
  if (!d) return [];
  return ["|", ["vat", "=", d], ["vat", "=", `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`]];
}

/**
 * Los de la consulta exacta al frente, sin repetir los que la ancha ya trajo.
 * `conElExactoPrimero` sigue acomodando lo que la exacta no vio, por ejemplo un
 * `vat` guardado con otro formato.
 */
export function juntarConLosExactos<T extends { id: number; vat: string | null }>(
  exactos: T[],
  anchos: T[],
  q: string
): T[] {
  const ids = new Set(exactos.map((c) => c.id));
  return conElExactoPrimero([...exactos, ...anchos.filter((c) => !ids.has(c.id))], q);
}

function aCandidato(p: PartnerCrudo): CandidatoParaEnlazar {
  return {
    id: p.id,
    nombre: p.name,
    vat: p.vat || null,
    empresa: idDeRelacion(p.company_id),
    activo: p.active,
    esContactoDeOtro: idDeRelacion(p.parent_id) !== null,
    usos: Number(p.supplier_rank ?? 0),
  };
}

// Un archivado tiene que verse para poder decir «está archivado».
const SIN_FILTRO_DE_ACTIVOS = { active_test: false };

export interface ResultadoDeLaBusqueda {
  candidatos: CandidatoParaEnlazar[];
  hayMas: boolean;
  /**
   * Si la consulta exacta del CUIT falló, qué dijo Odoo; `null` si anduvo o no
   * correspondía. La búsqueda ancha igual se devuelve —vale más que un 502—,
   * pero sin esto un resultado degradado no se distingue de uno sano, y la
   * garantía de que el exacto aparece no vale ahí.
   */
  avisoDeLaBusquedaExacta: string | null;
}

export async function buscarPartnersParaEnlazar(q: string): Promise<ResultadoDeLaBusqueda> {
  const esCuit = normalizarCuit(q) !== null;

  const [crudos, exactos] = await Promise.all([
    buscarLeer<PartnerCrudo>("res.partner", dominioDeBusqueda(q), CAMPOS, {
      // Uno de más para saber si hay más sin una segunda consulta.
      limite: TOPE_DE_CANDIDATOS + 1,
      orden: "name asc",
      contexto: SIN_FILTRO_DE_ACTIVOS,
    }),
    esCuit
      ? buscarLeer<PartnerCrudo>("res.partner", dominioDelVatExacto(q), CAMPOS, {
          limite: 5,
          contexto: SIN_FILTRO_DE_ACTIVOS,
        }).then(
          (filas) => ({ filas, aviso: null as string | null }),
          (e: unknown) => {
            // Un fallo de Odoo es un objeto plano y no un `Error`: `String(e)` daría
            // «[object Object]». `as never` como los demás llamadores: `ErrorDeOdoo`
            // no se exporta.
            const aviso = e instanceof Error ? e.message : mensajeDeOdoo(e as never);
            console.warn(`[compras] la consulta exacta del CUIT falló, se devuelve sólo la ancha: ${aviso}`);
            return { filas: [] as PartnerCrudo[], aviso };
          }
        )
      : Promise.resolve({ filas: [] as PartnerCrudo[], aviso: null as string | null }),
  ]);

  const candidatos = juntarConLosExactos(exactos.filas.map(aCandidato), crudos.map(aCandidato), q);
  return {
    candidatos: candidatos.slice(0, TOPE_DE_CANDIDATOS),
    hayMas: crudos.length > TOPE_DE_CANDIDATOS || candidatos.length > TOPE_DE_CANDIDATOS,
    avisoDeLaBusquedaExacta: exactos.aviso,
  };
}

/**
 * Un partner por su id, leído de nuevo en Odoo. Es lo que usa el enlace para no
 * confiar en lo que la pantalla dijo del candidato: el id viene del navegador y
 * lo que se juzga —empresa, contacto, archivado, CUIT— tiene que salir de Odoo.
 * `null` si no existe en esta instancia.
 */
export async function leerPartnerParaEnlazar(id: number): Promise<CandidatoParaEnlazar | null> {
  const filas = await buscarLeer<PartnerCrudo>("res.partner", [["id", "=", id]], CAMPOS, {
    limite: 1,
    contexto: SIN_FILTRO_DE_ACTIVOS,
  });
  return filas.length ? aCandidato(filas[0]) : null;
}
