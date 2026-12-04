/**
 * Las decisiones del enlace a mano de un proveedor con su `res.partner` de Odoo.
 *
 * El cruce masivo resuelve por CUIT lo que el CUIT puede resolver; esto es para
 * el resto, donde decide una persona. Por eso nada acá enlaza por nombre
 * parecido: un enlace equivocado no se nota nunca —el dato aparece en el lugar
 * que no es—, así que lo que puede ser un error se frena, y lo que puede ser un
 * juicio se avisa y se deja a quien enlaza. Son funciones puras y viven aparte
 * de `enlacesDeOdoo.ts` porque aquél decide cómo se *muestra* un enlace y éste
 * si uno nuevo *se puede hacer*.
 */
import { normalizarCuit } from "@/lib/core/cuit";
import type { PartnerCandidato } from "@/lib/odoo/proveedores";
import { empresaParaGuardar } from "./altaDeProveedor";

export interface CandidatoParaEnlazar extends PartnerCandidato {
  /** El `vat` tal como está en Odoo, o null. Hace falta para comparar a la vista. */
  vat: string | null;
}

export type Freno =
  | { tipo: "bloquea"; motivo: string }
  | { tipo: "avisa"; motivo: string }
  | { tipo: "libre" };

/**
 * Qué pasa si esta persona enlaza este candidato a esta empresa.
 *
 * Bloquea lo que es un error y no un juicio (la orden saldría en la empresa
 * equivocada, o el partner ni es un proveedor sino el contacto de otro) y avisa
 * lo que puede ser legítimo. El orden —empresa, contacto, archivado, CUIT— es
 * el de la gravedad: sólo se informa el primer problema, y que uno que bloquea
 * tape a uno que avisa es lo correcto.
 */
export function frenoDelCandidato(
  candidato: CandidatoParaEnlazar,
  odooCompanyId: number,
  cuitDelProveedor: string | null
): Freno {
  if (candidato.empresa !== null && candidato.empresa !== odooCompanyId) {
    return {
      tipo: "bloquea",
      motivo: "Ese proveedor pertenece a la otra empresa del grupo: la orden saldría en la empresa equivocada.",
    };
  }
  if (candidato.esContactoDeOtro) {
    return {
      tipo: "bloquea",
      motivo: "Es un contacto de otro proveedor de Odoo, no el proveedor mismo.",
    };
  }
  if (!candidato.activo) {
    return { tipo: "avisa", motivo: "Ese proveedor está archivado en Odoo." };
  }

  const delProveedor = normalizarCuit(cuitDelProveedor);
  const delPartner = normalizarCuit(candidato.vat);
  if (!delProveedor) {
    // Misma razón que del lado de Odoo: `normalizarCuit` da null también para un
    // valor mal cargado. Acá es el lado que se corrige desde el padrón, así que
    // el motivo tiene que decir qué hay escrito.
    const crudo = cuitDelProveedor?.trim();
    return {
      tipo: "avisa",
      motivo: crudo
        ? `El CUIT del proveedor del SdG está mal cargado («${cuitDelProveedor}»), así que no se puede comprobar contra Odoo.`
        : "El proveedor del SdG no tiene CUIT, así que no se puede comprobar contra Odoo.",
    };
  }
  if (!delPartner) {
    // `normalizarCuit` da null para todo lo que no deja once dígitos, no sólo
    // para el vacío: decir «no tiene» de un vat mal cargado manda a mirar Odoo
    // y encontrar algo ahí. Se muestra tal cual vino, que es lo que sirve para corregirlo.
    const crudo = candidato.vat?.trim();
    return {
      tipo: "avisa",
      motivo: crudo
        ? `El CUIT del proveedor de Odoo está mal cargado («${candidato.vat}»), así que no se puede comprobar.`
        : "El proveedor de Odoo no tiene CUIT cargado, así que no se puede comprobar.",
    };
  }
  if (delProveedor !== delPartner) {
    return {
      tipo: "avisa",
      motivo: `El CUIT no coincide: el SdG tiene ${delProveedor} y Odoo ${delPartner}.`,
    };
  }
  return { tipo: "libre" };
}

/**
 * A qué empresas va el enlace: lo que declara el proveedor, o lo que eligió la
 * persona.
 *
 * Lo elegido sólo cuenta cuando el proveedor no declara nada, y ése es el caso
 * normal y no el raro: 202 de los 203 sin enlace están así. Se normaliza con
 * `empresaParaGuardar` porque las dos columnas son excluyentes por un check de
 * la base. Una empresa sin `odoo_company_id` se saltea: no hay a qué enlazarla.
 */
export function empresasDelEnlace(
  proveedor: { empresa_id: string | null; trabaja_con_ambas: boolean },
  elegido: { empresa_id?: unknown; trabaja_con_ambas?: unknown },
  todas: { id: string; odoo_company_id: number | null }[]
): { id: string; odooCompanyId: number }[] {
  const declara = proveedor.trabaja_con_ambas || proveedor.empresa_id !== null;
  const { empresa_id, trabaja_con_ambas } = declara ? proveedor : empresaParaGuardar(elegido);

  const resultado: { id: string; odooCompanyId: number }[] = [];
  for (const e of todas) {
    if (e.odoo_company_id === null) continue;
    if (trabaja_con_ambas || e.id === empresa_id) {
      resultado.push({ id: e.id, odooCompanyId: e.odoo_company_id });
    }
  }
  return resultado;
}

export type DecisionDeCuit =
  | { copiar: true; cuit: string }
  | { copiar: false; motivo: "ya tiene" | "el partner no tiene" | "ya es de otro"; deQuien?: string };

/**
 * Si al enlazar se le copia al proveedor el CUIT del partner.
 *
 * Nunca pisa uno que ya tiene, **ni uno mal cargado**: un CUIT con un dígito
 * de menos que alguien escribió no normaliza a once dígitos, pero es lo único
 * que quedó de lo que se quiso decir, y sobrescribirlo lo borra. Sólo un null o
 * un blanco se completa. Y no copia un CUIT que ya es de otro proveedor:
 * crearía el primer CUIT repetido del padrón, y `cruzarProveedores()` entonces
 * se niega a enlazar a LOS DOS, apagando en silencio el camino automático de un
 * proveedor que andaba bien.
 */
export function decidirCopiaDeCuit(
  proveedor: { id: string; cuit: string | null },
  candidato: CandidatoParaEnlazar,
  padron: { id: string; nombre: string; cuit: string | null }[]
): DecisionDeCuit {
  if (proveedor.cuit?.trim()) return { copiar: false, motivo: "ya tiene" };

  const delPartner = normalizarCuit(candidato.vat);
  if (!delPartner) return { copiar: false, motivo: "el partner no tiene" };

  const otro = padron.find((p) => p.id !== proveedor.id && normalizarCuit(p.cuit) === delPartner);
  if (otro) return { copiar: false, motivo: "ya es de otro", deQuien: otro.nombre };

  return { copiar: true, cuit: delPartner };
}
