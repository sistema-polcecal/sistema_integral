/**
 * La carga de la respuesta de un proveedor que cubre varios pedidos.
 *
 * Tres funciones puras, para poder probar lo que la ruta decide sin Supabase ni
 * Google. La ruta (`app/api/compras/presupuestos`) las usa en este orden:
 * valida todo, y recién después escribe.
 */

export type Renglon = {
  requerimiento_id: string;
  precio_unitario: number;
  cantidad: number | null;
  marca: string | null;
  unidad_medida: string | null;
  descuento: number;
  iva: number;
  /** Las cuotas en días: la columna es `integer[]`, no un número. */
  plazos_pago_dias: number[] | null;
  condiciones_pago: string | null;
  disponibilidad: string | null;
  comentario: string | null;
  costo_envio: number | null;
  precio_hasta: string | null;
  moneda: string | null;
};

/**
 * Los problemas de la carga, **todos juntos**: quien la arma en la pantalla
 * corrige de una vez y no descubre el segundo error después de arreglar el
 * primero.
 *
 * `nombreDe` sólo sirve para decir «RI 1865» en vez de un id; sin él se nombra
 * el id, que es lo único que esta función sabe del pedido.
 */
export function validarLaCarga(args: {
  proveedorId: string | null;
  fecha: string | null;
  renglones: Renglon[];
  nombreDe?: (requerimientoId: string) => string;
}): string[] {
  const { proveedorId, fecha, renglones } = args;
  const nombre = args.nombreDe ?? ((id: string) => `pedido ${id}`);
  const problemas: string[] = [];

  if (!proveedorId) problemas.push("Hay que elegir el proveedor");
  if (!fecha) problemas.push("Hay que indicar la fecha de la respuesta");
  if (renglones.length === 0) problemas.push("Hay que cargar al menos un presupuesto");

  const sinPedido = renglones.filter((r) => !r.requerimiento_id).length;
  if (sinPedido > 0) {
    problemas.push(
      sinPedido === 1
        ? "Hay un presupuesto sin pedido: falta elegir a qué pedido corresponde"
        : `Hay ${sinPedido} presupuestos sin pedido: falta elegir a qué pedido corresponde cada uno`
    );
  }

  const vistos = new Set<string>();
  const repetidos = new Set<string>();
  for (const r of renglones) {
    if (!r.requerimiento_id) continue;
    if (vistos.has(r.requerimiento_id)) repetidos.add(r.requerimiento_id);
    vistos.add(r.requerimiento_id);
  }
  for (const id of repetidos) {
    problemas.push(`El ${nombre(id)} figura dos veces en la carga`);
  }

  for (const r of renglones) {
    if (!r.requerimiento_id) continue;
    if (typeof r.precio_unitario !== "number" || !Number.isFinite(r.precio_unitario) || r.precio_unitario < 0) {
      problemas.push(`Falta el precio unitario del ${nombre(r.requerimiento_id)}`);
    }
  }

  return problemas;
}

/**
 * Agrupa los pedidos por la planilla de comparativa donde va su fila.
 *
 * Un pedido que ya tiene planilla escribe en la suya y no en la del encabezado:
 * una respuesta puede cubrir artículos que se comparan en libros distintos
 * (el 4% que cruza artículos). Sin planilla propia usa la del encabezado, y si
 * tampoco hay, no va a ninguna —la ruta lo avisa, no lo inventa—.
 *
 * Devuelve ids de pedido por id de planilla, en el orden en que llegaron.
 */
export function planillaDeCadaRenglon(
  renglones: Renglon[],
  planillaDelEncabezado: string | null,
  planillaPorRi: Record<string, string | null | undefined>
): Map<string, string[]> {
  const porPlanilla = new Map<string, string[]>();
  for (const r of renglones) {
    const destino = planillaPorRi[r.requerimiento_id] || planillaDelEncabezado;
    if (!destino) continue;
    const lista = porPlanilla.get(destino) ?? [];
    lista.push(r.requerimiento_id);
    porPlanilla.set(destino, lista);
  }
  return porPlanilla;
}
