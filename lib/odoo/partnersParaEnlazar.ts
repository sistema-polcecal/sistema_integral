/**
 * Buscar en Odoo los `res.partner` entre los que una persona elige a cuál
 * enlazar un proveedor del SdG. Sólo lee: ninguna función de acá escribe.
 *
 * La ruta se queda con lo HTTP —permiso, validación, códigos de estado— y este
 * archivo con la consulta a Odoo y la traducción de un `res.partner` crudo a
 * `CandidatoParaEnlazar`. Así lo que decide qué se busca y cómo se devuelve vive
 * en un lugar que se puede probar sin levantar una ruta.
 */
import { normalizarCuit } from "@/lib/core/cuit";
import type { CandidatoParaEnlazar } from "@/lib/compras/enlaceAMano";
import { buscarLeer, idDeRelacion, type Dominio } from "./client";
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

export async function buscarPartnersParaEnlazar(
  q: string
): Promise<{ candidatos: CandidatoParaEnlazar[]; hayMas: boolean }> {
  const crudos = await buscarLeer<PartnerCrudo>("res.partner", dominioDeBusqueda(q), CAMPOS, {
    // Uno de más para saber si hay más sin una segunda consulta.
    limite: TOPE_DE_CANDIDATOS + 1,
    orden: "name asc",
    // Un archivado tiene que verse para poder decir «está archivado».
    contexto: { active_test: false },
  });

  const hayMas = crudos.length > TOPE_DE_CANDIDATOS;
  const todos = crudos.map((p) => ({
    id: p.id,
    nombre: p.name,
    vat: p.vat || null,
    empresa: idDeRelacion(p.company_id),
    activo: p.active,
    esContactoDeOtro: idDeRelacion(p.parent_id) !== null,
    usos: Number(p.supplier_rank ?? 0),
  }));
  // El exacto se sube antes de cortar: si no, el tope podría llevárselo.
  return { candidatos: conElExactoPrimero(todos, q).slice(0, TOPE_DE_CANDIDATOS), hayMas };
}
