import { claveProveedor } from "./claveProveedor";

/**
 * Un pedido se le puede comprar a varios proveedores, y la planilla lo dice
 * de la única forma que le queda: escribiendo los nombres separados por coma
 * en la celda del proveedor.
 *
 * Hasta el 21/12/2026 eso terminaba creando un proveedor que se llamaba como
 * la lista — 22 de ésos en el catálogo, los 22 sin CUIT —, así que preguntar
 * cuánto se le compró a TORRACO daba $58 millones corto. Esto es lo que parte
 * ese texto antes de que nazca el proveedor-lista número 23.
 *
 * **La regla es todos o ninguno.** Se parte sólo si cada pedazo resuelve
 * contra el catálogo; si alguno no resuelve, el texto entero vale como un
 * nombre solo. Es la regla de siempre del repo —enlazar al que se le parece
 * es peor que dejar en null—, y acá tiene un caso concreto: `claveProveedor`
 * saca los sufijos societarios, así que `"Torraco Pablo Javier, S.A."` se
 * partiría en `TORRACO PABLO JAVIER` y `""`. El pedazo vacío no resuelve, el
 * nombre no se parte, y la razón social queda entera.
 *
 * Medido el 21/12/2026: los 22 nombres con coma del catálogo son los 22
 * listas. Ni una razón social con coma legítima, o sea que hoy la regla no
 * tiene un solo falso positivo.
 */
export function partirEnProveedores(
  texto: string | null | undefined,
  conocidos: Set<string>
): string[] | null {
  if (!texto || !texto.includes(",")) return null;

  const pedazos = texto.split(",").map((p) => claveProveedor(p));

  // Un pedazo vacío es la razón social con sufijo, no un proveedor más.
  if (pedazos.some((p) => p === "" || !conocidos.has(p))) return null;

  /*
   * Deduplica conservando el orden de aparición: la PK de la tabla hija es
   * `(requerimiento_id, proveedor_id)`, así que el mismo proveedor dos veces
   * la rompe. El orden no es significativo —`TORRACO, BOLSAGRO` y
   * `BOLSAGRO, TORRACO` tienen que dar lo mismo, que es justamente el
   * duplicado que el catálogo venía acumulando— pero mantenerlo hace que el
   * resultado sea estable y los diagnósticos legibles.
   */
  return [...new Set(pedazos)];
}
