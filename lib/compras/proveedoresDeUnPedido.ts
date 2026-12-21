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

/**
 * Lo mismo que hace `nombresQueFaltan` de `sheets.ts`, pero dejando afuera los
 * nombres que se parten limpio: esos no son un proveedor que falte crear, son
 * varios que ya estan.
 *
 * Es el punto exacto donde el catalogo dejaba de crecer o seguia creciendo.
 * Al 21/12/2026 eran 22 proveedores-lista, 19 el 19/10: tres nuevos en dos
 * meses, ninguno cargado a mano.
 */
export function nombresQueFaltanTrasPartir(
  nombres: readonly string[],
  conocidos: Set<string>
): string[] {
  const faltan: string[] = [];
  const vistos = new Set<string>();

  for (const nombre of nombres) {
    if (!nombre) continue;
    if (partirEnProveedores(nombre, conocidos)) continue;

    const clave = claveProveedor(nombre);
    if (clave === "" || conocidos.has(clave) || vistos.has(clave)) continue;

    vistos.add(clave);
    faltan.push(nombre);
  }

  return faltan;
}

/**
 * Que filas hay que insertar y cuales borrar para que la tabla hija de un
 * pedido diga exactamente `deseados`.
 *
 * Devuelve tambien `aBorrar`, y eso no es simetria decorativa: si la planilla
 * cambia de "TORRACO, BOLSAFLEX" a "TORRACO", sin el borrado BOLSAFLEX se
 * queda para siempre, y el reflejo de `proveedor_id` leeria "varios" sobre un
 * pedido que tiene uno. Un espejo que solo suma deja de ser un espejo, que es
 * la misma leccion que costo el borrado de espejo del 18/10/2026.
 */
export function cambiosDeLasFilasHijas(
  actuales: readonly string[],
  deseados: readonly string[]
): { aInsertar: string[]; aBorrar: string[] } {
  const hay = new Set(actuales);
  const quiere = new Set(deseados);

  return {
    aInsertar: [...quiere].filter((id) => !hay.has(id)),
    aBorrar: [...hay].filter((id) => !quiere.has(id)),
  };
}

/**
 * A que proveedores se le compro un pedido, segun lo que dice la celda de la
 * planilla y lo que el catalogo conoce.
 *
 * Es la unica traduccion de "texto de la planilla" a ids que hay que mirar:
 * de aca salen tanto las filas de la tabla hija como el `proveedor_id` que
 * todavia se escribe al lado. Devolver una lista -y no un id o null- es lo
 * que permite que las dos cosas digan lo mismo sin repetir la logica.
 *
 * Un nombre que el catalogo no tiene devuelve la lista vacia y no un id
 * inventado. Mejor ninguno que uno equivocado: un enlace equivocado no se
 * nota nunca, porque el dato aparece en el lugar que no es.
 */
export function idsDeProveedor(
  texto: string | null | undefined,
  porClave: Map<string, string>
): string[] {
  if (!texto) return [];

  const conocidos = new Set(porClave.keys());
  const partido = partirEnProveedores(texto, conocidos);

  if (partido) {
    return partido.map((clave) => porClave.get(clave)!).filter(Boolean);
  }

  const uno = porClave.get(claveProveedor(texto));
  return uno ? [uno] : [];
}
