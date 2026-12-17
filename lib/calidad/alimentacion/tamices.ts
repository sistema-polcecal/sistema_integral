import type { Tamiz } from "./tipos";

/**
 * Los doce tamices del ensayo de alimentación, de la abertura mayor a la menor.
 *
 * Ese orden es el de las filas de la pantalla de carga, así que es parte del
 * contrato y no un detalle de implementación.
 *
 * La abertura va en milímetros y no como número de malla porque los cinco
 * tamices gruesos son de pulgadas (1", 7/8", 5/8", 1/2", 3/8") y los siete
 * finos son números de malla (#4 a #325): un `1` como número de malla querría
 * decir otra cosa, y los milímetros son lo único que sirve para los dos juegos.
 *
 * El balde es la definición de qué es piedra, binder y arena. Lo que pasa el
 * último tamiz no se pesa y también es arena (ver `repartoDe`).
 */
export const TAMICES: readonly Tamiz[] = [
  { rotulo: '1"', abertura_mm: 25.4, balde: "piedra" },
  { rotulo: '7/8"', abertura_mm: 22.6, balde: "piedra" },
  { rotulo: '5/8"', abertura_mm: 16, balde: "piedra" },
  { rotulo: '1/2"', abertura_mm: 12.7, balde: "piedra" },
  { rotulo: '3/8"', abertura_mm: 9.51, balde: "binder" },
  { rotulo: "#4", abertura_mm: 4.76, balde: "arena" },
  { rotulo: "#12", abertura_mm: 1.68, balde: "arena" },
  { rotulo: "#20", abertura_mm: 0.841, balde: "arena" },
  { rotulo: "#50", abertura_mm: 0.297, balde: "arena" },
  { rotulo: "#100", abertura_mm: 0.149, balde: "arena" },
  { rotulo: "#200", abertura_mm: 0.074, balde: "arena" },
  { rotulo: "#325", abertura_mm: 0.044, balde: "arena" },
];
