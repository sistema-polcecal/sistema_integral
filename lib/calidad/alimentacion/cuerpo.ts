/**
 * Lo que llega del formulario de alimentación, validado y llevado a lo que va a
 * la base.
 *
 * Vive acá y no adentro de la ruta por la razón de siempre: las rutas no tienen
 * tests y la decisión de si un ensayo es válido se saca a `lib/` para poder
 * probarla. Lee los números con `numeroTipeado`, la misma función que usa el
 * formulario de muestras, para que la pantalla y el servidor no entiendan
 * distinto «1,32».
 *
 * **`null` y `0` son dos hechos y acá nunca se convierten uno en otro.** Un
 * retenido vacío o ausente es «no se pesó»; un cero es «se tamizó y no quedó
 * nada». Los promedios que lee gerencia dependen de esa diferencia.
 *
 * Informa todos los problemas juntos, en una sola frase, como el resto de las
 * validaciones de la casa que pueden hacerlo: corregir uno para descubrir el
 * siguiente es lo que se quiere evitar.
 */

import { numeroTipeado } from "../ensayos/cuerpoDeLaMuestra";
import { TAMICES } from "./tamices";
import type { Molino, Retenido } from "./tipos";

export interface EnsayoQueLlega {
  molino?: string;
  fecha?: string;
  muestra_inicial_g?: unknown;
  observaciones?: string | null;
  retenidos?: { abertura_mm?: unknown; retenido_g?: unknown }[];
}

export interface EnsayoValidado {
  molino: Molino;
  fecha: string;
  muestra_inicial_g: number;
  observaciones: string | null;
}

export type RetenidoValidado = Retenido;

const MOLINOS: readonly Molino[] = ["Filler 1", "Filler 2"];

function estaVacio(v: unknown): boolean {
  return v === null || v === undefined || String(v).trim() === "";
}

/**
 * Una fecha imposible se descarta, no se corrige: es la regla de
 * `lib/core/fechas.ts` y `lib/core/fechaDeSheets.ts`. `Date` redondea el 30 de
 * febrero al 2 de marzo, así que la forma no alcanza: se hace el viaje de ida y vuelta y tiene
 * que dar lo mismo que entró. Sin esto `2026-13-45` llega a la columna `date`
 * y muere en Postgres con un 500.
 */
function esFechaIso(f: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(`${f}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}

export function validarEnsayo(
  cuerpo: EnsayoQueLlega
): { ensayo: EnsayoValidado; retenidos: RetenidoValidado[] } | { problema: string } {
  const problemas: string[] = [];

  const molino = MOLINOS.find((m) => m === cuerpo.molino);
  if (!molino) problemas.push("Falta el molino, o no es Filler 1 ni Filler 2.");

  if (estaVacio(cuerpo.fecha)) {
    problemas.push("Falta la fecha del ensayo.");
  } else if (!esFechaIso(cuerpo.fecha as string)) {
    problemas.push("La fecha del ensayo tiene que ser una fecha real, con la forma AAAA-MM-DD.");
  }

  const muestra = numeroTipeado(cuerpo.muestra_inicial_g);
  if (muestra === null || muestra <= 0) {
    problemas.push("La muestra inicial tiene que ser mayor que cero.");
  }

  // Una entrada por tamiz, en el orden de TAMICES. Lo que no vino queda en null
  // para que la pantalla dibuje la grilla completa sin adivinar.
  const porAbertura = new Map<number, number | null>(
    TAMICES.map((t) => [t.abertura_mm, null])
  );
  const vistas = new Set<number>();

  for (const crudo of cuerpo.retenidos ?? []) {
    const abertura = numeroTipeado(crudo.abertura_mm);
    const tamiz = TAMICES.find((t) => t.abertura_mm === abertura);
    if (!tamiz) {
      problemas.push(
        `La abertura ${String(crudo.abertura_mm)} mm no es de ninguno de los doce tamices.`
      );
      continue;
    }
    if (vistas.has(tamiz.abertura_mm)) {
      problemas.push(`El tamiz ${tamiz.rotulo} está dos veces.`);
      continue;
    }
    vistas.add(tamiz.abertura_mm);

    if (estaVacio(crudo.retenido_g)) continue; // no se pesó: queda en null

    const gramos = numeroTipeado(crudo.retenido_g);
    if (gramos === null) {
      problemas.push(`El retenido del tamiz ${tamiz.rotulo} no es un número.`);
    } else if (gramos < 0) {
      problemas.push(`El retenido del tamiz ${tamiz.rotulo} no puede ser negativo.`);
    } else {
      porAbertura.set(tamiz.abertura_mm, gramos);
    }
  }

  if (problemas.length > 0 || !molino || muestra === null) {
    return { problema: problemas.join(" ") };
  }

  return {
    ensayo: {
      molino,
      fecha: cuerpo.fecha as string,
      muestra_inicial_g: muestra,
      observaciones: (cuerpo.observaciones ?? "").toString().trim() || null,
    },
    retenidos: TAMICES.map((t) => ({
      abertura_mm: t.abertura_mm,
      retenido_g: porAbertura.get(t.abertura_mm) ?? null,
    })),
  };
}
