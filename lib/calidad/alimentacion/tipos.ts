/**
 * Los tipos de la alimentación de los molinos.
 *
 * Un ensayo es la granulometría de la piedra que entra a un molino: el
 * laboratorio la pasa por los doce tamices y anota cuántos gramos quedaron en
 * cada uno. De ahí se leen tres números que gerencia mira, cuánta piedra,
 * cuánto binder y cuánta arena se le está dando de comer al molino.
 */

export type Molino = "Filler 1" | "Filler 2";

/** Los gramos que quedaron en un tamiz. `null` es «no se pesó», que no es cero. */
export interface Retenido {
  abertura_mm: number;
  retenido_g: number | null;
}

export interface Ensayo {
  id: string;
  molino: Molino;
  /** AAAA-MM-DD. */
  fecha: string;
  muestra_inicial_g: number;
  observaciones: string | null;
  retenidos: Retenido[];
}

export type Balde = "piedra" | "binder" | "arena";

export interface Tamiz {
  /** Cómo lo llama el laboratorio: `3/8"`, `#4`. */
  rotulo: string;
  abertura_mm: number;
  balde: Balde;
}

export interface Reparto {
  /** En el orden de `TAMICES`. `null` es un tamiz sin pesar. */
  porTamiz: { abertura_mm: number; porcentaje: number | null }[];
  /** Lo que pasó el último tamiz: nunca se pesa, es lo que falta para cien. */
  pasante: number;
  piedra: number;
  binder: number;
  /** Incluye el pasante. */
  arena: number;
  /** El primero que aplique; si hay uno, los números no son de fiar. */
  problema?: string;
}
