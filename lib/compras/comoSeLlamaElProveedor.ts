/**
 * Cómo se nombra al proveedor de un pedido en una pantalla.
 *
 * Desde el 21/12/2026 un pedido puede tener varios: sus proveedores viven en
 * `compras_requerimiento_proveedores` y `proveedor_id` es un reflejo que vale
 * null cuando son más de uno. Antes de eso la única salida que le quedaba a
 * quien cargaba era **crear un proveedor que se llamara como la lista** —22 de
 * ésos en el catálogo, los 22 sin CUIT—, así que la pantalla mostraba
 * `"BOLSAFLEX, BOLSERA, TORRACO, RECYCLE BAG"` como si fuera una empresa.
 *
 * Dice cuántos en vez de nombrarlos por dos razones: en un teléfono la celda
 * mide 114 px y cuatro razones sociales no entran, y lo que hace falta para
 * decidir si hay que abrir la ficha es justamente que son varios. Los nombres
 * están en la ficha.
 */
export function comoSeLlamaElProveedor(nombres: readonly (string | null | undefined)[]): string {
  const limpios = [...new Set(nombres.map((n) => (n ?? "").trim()).filter(Boolean))];

  if (limpios.length === 0) return "";
  if (limpios.length === 1) return limpios[0];
  return `${limpios.length} proveedores`;
}
