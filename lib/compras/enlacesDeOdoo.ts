/**
 * El estado del enlace de un proveedor con su partner de Odoo.
 *
 * `proveedores_odoo` lleva una fila por proveedor **y empresa** —clave
 * `(proveedor_id, empresa_id)`—, porque POLCECAL y POLYSAN son dos perfiles
 * separados en Odoo. Este módulo convierte esas filas en lo que una pantalla
 * puede mostrar: por proveedor, los enlaces que tiene, nombrados.
 *
 * **«Sin enlace» es cero filas, y nunca «le falta una empresa».** Es una
 * decisión y no un descuido: medido, 39 de los 130 proveedores enlazados tienen
 * una sola fila, y **ninguno de esos 39 declara de qué empresa es**. El sistema
 * no puede saber si esa fila es todo lo que les corresponde o la mitad del
 * trabajo, y decir «le falta POLYSAN» sería inventarlo: un proveedor que sólo
 * le vende a una de las dos quedaría marcado como incompleto para siempre.
 */

export interface FilaDeEnlaceOdoo {
  proveedor_id: string;
  empresa_id: string;
  odoo_partner_id: number;
  cuit: string | null;
}

export interface EnlaceDeEmpresa {
  empresaId: string;
  nombre: string;
  odooPartnerId: number;
  cuit: string | null;
}

/**
 * proveedor_id → los enlaces que tiene, uno por empresa, en el orden de
 * `empresas`.
 *
 * Una fila cuya empresa no está en la lista (una dada de baja) se saltea: es
 * mejor que el proveedor muestre los enlaces que se pueden nombrar que uno con
 * `nombre: undefined`. Y un proveedor sin filas no tiene clave, así que quien
 * lee distingue «sin enlace» de «enlazado» con `sinEnlace()`.
 */
export function enlacesPorProveedor(
  filas: FilaDeEnlaceOdoo[],
  empresas: { id: string; nombre: string }[]
): Record<string, EnlaceDeEmpresa[]> {
  const porProveedor: Record<string, EnlaceDeEmpresa[]> = {};

  // Se recorre `empresas` por fuera para que el orden del resultado sea el de
  // la lista y no el de llegada de las filas, que no promete ninguno.
  for (const empresa of empresas) {
    for (const f of filas) {
      if (f.empresa_id !== empresa.id) continue;
      (porProveedor[f.proveedor_id] ??= []).push({
        empresaId: empresa.id,
        nombre: empresa.nombre,
        odooPartnerId: f.odoo_partner_id,
        cuit: f.cuit,
      });
    }
  }
  return porProveedor;
}

/** «Sin enlace» es cero filas. Nunca «le falta una empresa»: ver el encabezado. */
export function sinEnlace(enlaces: EnlaceDeEmpresa[] | undefined): boolean {
  return !enlaces || enlaces.length === 0;
}
