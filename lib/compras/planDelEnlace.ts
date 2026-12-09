/**
 * Qué hace `POST /api/compras/proveedores/<id>/odoo` con lo que le llega, antes
 * de tocar la base.
 *
 * Es la unión de las decisiones de `enlaceAMano.ts` —qué empresas, qué frena,
 * qué CUIT se copia— con el estado actual de `proveedores_odoo`, y existe aparte
 * de la ruta por lo mismo que aquél: se prueba sin una base ni una sesión. La
 * ruta queda con lo que no se puede sacar de ahí, que es leer y escribir.
 *
 * Los dos modos de chocar con la tabla se resuelven acá, antes de escribir:
 * la clave primaria `(proveedor_id, empresa_id)` —este proveedor ya tiene un
 * enlace en esa empresa— y el único `(empresa_id, odoo_partner_id)` —ese partner
 * ya es de otro proveedor—. Ninguno es un error de la base que mostrar crudo: el
 * segundo es la señal de un duplicado y la persona tiene que ver con quién.
 */
import {
  frenoDelCandidato,
  type CandidatoParaEnlazar,
  type DecisionDeCuit,
} from "./enlaceAMano";

export interface EmpresaDelEnlace {
  id: string;
  odooCompanyId: number;
  /** Para el mensaje: la persona no sabe qué es un uuid. */
  nombre: string;
}

export interface EstadoDeUnaEmpresa {
  /** El partner al que este proveedor ya está enlazado en esa empresa, si lo está. */
  yaEnlazadoA: number | null;
  /** Qué otro proveedor del SdG ya tiene ESTE partner en esa empresa, si alguno. */
  duenioDelPartner: { proveedorId: string; nombre: string } | null;
}

export type PlanDelEnlace =
  | {
      tipo: "frena";
      status: 409;
      error: string;
      /** Verdadero si basta con repetir el pedido con `confirmar: true`. */
      requiereConfirmar: boolean;
      avisos: string[];
    }
  | {
      tipo: "enlaza";
      aEnlazar: EmpresaDelEnlace[];
      /** Las empresas que no se enlazan y por qué: se informan, no se callan. */
      salteadas: { empresa: string; motivo: string }[];
      avisos: string[];
    };

export function mensajeDelPartnerDeOtro(nombreDelOtro: string): string {
  return `Ese proveedor de Odoo ya está enlazado a «${nombreDelOtro}»: puede ser el mismo cargado dos veces.`;
}

export function planDelEnlace(entrada: {
  candidato: CandidatoParaEnlazar;
  empresas: EmpresaDelEnlace[];
  estado: Map<string, EstadoDeUnaEmpresa>;
  proveedor: { id: string; cuit: string | null };
  confirmar: boolean;
}): PlanDelEnlace {
  const { candidato, empresas, estado, proveedor, confirmar } = entrada;

  const aEnlazar: EmpresaDelEnlace[] = [];
  const salteadas: { empresa: string; motivo: string }[] = [];
  const avisosDelFreno: string[] = [];

  for (const e of empresas) {
    const s = estado.get(e.id) ?? { yaEnlazadoA: null, duenioDelPartner: null };

    if (s.yaEnlazadoA !== null) {
      salteadas.push({
        empresa: e.nombre,
        motivo:
          s.yaEnlazadoA === candidato.id
            ? "Ya está enlazado a ese mismo proveedor de Odoo."
            : `Ya está enlazado a otro proveedor de Odoo (${s.yaEnlazadoA}): desenlazalo primero si querés cambiarlo.`,
      });
      continue;
    }
    if (s.duenioDelPartner && s.duenioDelPartner.proveedorId !== proveedor.id) {
      salteadas.push({ empresa: e.nombre, motivo: mensajeDelPartnerDeOtro(s.duenioDelPartner.nombre) });
      continue;
    }

    const freno = frenoDelCandidato(candidato, e.odooCompanyId, proveedor.cuit);
    if (freno.tipo === "bloquea") {
      salteadas.push({ empresa: e.nombre, motivo: freno.motivo });
      continue;
    }
    if (freno.tipo === "avisa" && !avisosDelFreno.includes(freno.motivo)) {
      avisosDelFreno.push(freno.motivo);
    }
    aEnlazar.push(e);
  }

  if (aEnlazar.length === 0) {
    // Con una sola empresa el motivo es ése; con dos, cada uno lleva la suya.
    const error = salteadas.length === 1
      ? salteadas[0].motivo
      : salteadas.map((s) => `${s.empresa}: ${s.motivo}`).join(" ");
    return { tipo: "frena", status: 409, error, requiereConfirmar: false, avisos: [] };
  }

  if (avisosDelFreno.length > 0 && !confirmar) {
    return {
      tipo: "frena",
      status: 409,
      error: avisosDelFreno.join(" "),
      requiereConfirmar: true,
      avisos: avisosDelFreno,
    };
  }

  return { tipo: "enlaza", aEnlazar, salteadas, avisos: avisosDelFreno };
}

/**
 * El aviso de por qué no se copió el CUIT, si hay algo que decir. La decisión de
 * copiar o no es de `decidirCopiaDeCuit` y sólo de ella —incluida la regla de no
 * pisar nada que ya esté escrito—; acá se redacta.
 */
export function avisoDeLaCopiaDeCuit(decision: DecisionDeCuit): string | null {
  if (decision.copiar || decision.motivo !== "ya es de otro") return null;
  return `No se copió el CUIT de Odoo al proveedor porque ya es de «${decision.deQuien}»: puede ser un duplicado.`;
}

/**
 * Qué decir cuando el `insert` choca (23505) pese a que la lectura previa dijo
 * que no. Son dos choques distintos y no se leen igual: la clave primaria
 * (este proveedor ya tiene enlace en esa empresa) y el único del partner (ya es
 * de otro). `duenio` es el OTRO proveedor, nunca éste. Si no aparece ninguno de
 * los dos, no se inventa: se dice que fue un conflicto y lo que contestó la base.
 */
export function mensajeDelChoque(datos: {
  partnerId: number;
  yaEnlazadoA: number | null;
  duenio: { nombre: string } | null;
  mensajeDeLaBase: string;
}): string {
  if (datos.yaEnlazadoA !== null) {
    return datos.yaEnlazadoA === datos.partnerId
      ? "Ya está enlazado a ese mismo proveedor de Odoo."
      : `Ya está enlazado a otro proveedor de Odoo (${datos.yaEnlazadoA}): desenlazalo primero si querés cambiarlo.`;
  }
  if (datos.duenio) return mensajeDelPartnerDeOtro(datos.duenio.nombre);
  return `Chocó con un enlace que ya existía y no se pudo ver cuál: ${datos.mensajeDeLaBase}`;
}

/** La fila que el enlace a mano escribe en `proveedores_odoo`. */
export interface FilaDelEnlaceAMano {
  proveedor_id: string;
  empresa_id: string;
  odoo_partner_id: number;
  /** El `vat` que tenía el partner al enlazar, normalizado, o null. */
  cuit: string | null;
  /** Siempre `true`: el tipo literal es parte del contrato, ver abajo. */
  enlazado_a_mano: true;
}

/**
 * La fila que escribe el enlace a mano, armada acá y no en la ruta.
 *
 * **`enlazado_a_mano: true` es el único hecho del que cuelga todo lo demás** y
 * por eso tiene función y test propios: la migración `20261204085232` existe
 * sólo para esa bandera, `repartirElCruce` la respeta y `veredictoDelEnlace` la
 * consume, pero si se perdiera en la línea que la **produce**, `npm test`, `tsc`
 * y el build quedarían en verde y el daño saldría por dos lados en silencio —el
 * próximo cruce masivo pisaría la decisión de una persona (y el cruce no
 * audita, así que no quedaría rastro) y `comprobar-enlaces-de-odoo.mts`
 * volvería a contar ese enlace como ES OTRO, el rojo permanente que la columna
 * vino a evitar—.
 *
 * El `true` es literal en el tipo a propósito: cambiarlo por un `boolean` que
 * alguien pase desde afuera volvería a dejar la decisión en el llamador.
 *
 * `cuit` guarda el `vat` que tenía el partner al enlazar y **no afirma que el
 * enlace se haya hecho por ese CUIT**: el caso central de esta pantalla es
 * justamente enlazar con un CUIT que no coincide, o sin ninguno.
 */
export function filaDelEnlaceAMano(datos: {
  proveedorId: string;
  empresaId: string;
  partnerId: number;
  /** El `vat` del partner ya normalizado, o null si no tiene o está mal cargado. */
  cuitDelPartner: string | null;
}): FilaDelEnlaceAMano {
  return {
    proveedor_id: datos.proveedorId,
    empresa_id: datos.empresaId,
    odoo_partner_id: datos.partnerId,
    cuit: datos.cuitDelPartner,
    enlazado_a_mano: true,
  };
}

/** El par que el verbo `corregir` necesita: sin él el registro no dice qué cambió. */
export function parDeAuditoria(anterior: number | null, nuevo: number | null): {
  valorAnterior: string | null;
  valorNuevo: string | null;
} {
  return {
    valorAnterior: anterior === null ? null : String(anterior),
    valorNuevo: nuevo === null ? null : String(nuevo),
  };
}

/**
 * Lo que queda escrito en `contexto` de la auditoría. El nombre del partner y su
 * CUIT van porque un id de Odoo no significa nada fuera de la instancia donde se
 * leyó: es lo único con lo que se reconoce después a quién se enlazó.
 */
export function contextoDeAuditoria(datos: {
  proveedor: string;
  empresa: string;
  partnerEnOdoo: { id: number; nombre: string | null; vat: string | null } | null;
  enlazadoAMano?: boolean;
  cuitCoincidia: boolean | null;
  avisosConfirmados?: string[];
}): Record<string, unknown> {
  return {
    proveedor: datos.proveedor,
    empresa: datos.empresa,
    partnerEnOdoo: datos.partnerEnOdoo,
    cuitCoincidia: datos.cuitCoincidia,
    ...(datos.enlazadoAMano === undefined ? {} : { enlazadoAMano: datos.enlazadoAMano }),
    ...(datos.avisosConfirmados?.length ? { avisosConfirmados: datos.avisosConfirmados } : {}),
  };
}
