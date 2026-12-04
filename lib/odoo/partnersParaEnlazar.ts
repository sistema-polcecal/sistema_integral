/**
 * Buscar en Odoo los `res.partner` entre los que una persona elige a cuál
 * enlazar un proveedor del SdG. Sólo lee: ninguna función de acá escribe.
 *
 * Vive aparte de la ruta porque la consulta es lo único que ningún test puede
 * cubrir (la contesta Odoo) y un script tiene que poder ejercitarla igual que la
 * ruta, sin una sesión.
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
  const candidatos = crudos.slice(0, TOPE_DE_CANDIDATOS).map((p) => ({
    id: p.id,
    nombre: p.name,
    vat: p.vat || null,
    empresa: idDeRelacion(p.company_id),
    activo: p.active,
    esContactoDeOtro: idDeRelacion(p.parent_id) !== null,
    usos: Number(p.supplier_rank ?? 0),
  }));
  return { candidatos, hayMas };
}
