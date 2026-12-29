import type { Bochon, Consumo, DestapeDB, Insumo, TarifaAcarreoDB, Voladura } from "./types";

/**
 * Lo que se le saca a un permiso limitado a secciones antes de mandarle la
 * pantalla: lo que el componente recibe viaja entero al navegador, lo dibuje o
 * no. Con el módulo entero no se recorta nada.
 */

/** Los insumos que la voladura usó: el catálogo con sus precios es de administradores. */
export function insumosUsados(insumos: Insumo[], consumos: Consumo[]): Insumo[] {
  const usados = new Set(consumos.map((c) => c.insumo_id));
  return insumos.filter((i) => usados.has(i.id));
}

/** Sin la factura de Odoo ni su conformidad: la ficha las muestra sólo a finanzas. */
export function sinFactura<T extends Voladura | Bochon>(registro: T): T {
  return Object.fromEntries(
    Object.entries(registro).map(([campo, valor]) => [
      campo,
      /^((perf|vol)_)?(odoo_|conforme)/.test(campo) ? null : valor,
    ])
  ) as unknown as T;
}

/** Destape usa sólo esta tarifa; las otras son lo que se le paga a cada fletero en Acarreo. */
export function tarifasDeDestape(tarifas: TarifaAcarreoDB[]): TarifaAcarreoDB[] {
  return tarifas.filter((t) => t.tipo === "horas_destape");
}

/** Los promedios de los fleteros que aparecen en esos registros, no los de todos. */
export function promediosDeLosFleteros(
  promedios: Record<string, number>,
  registros: DestapeDB[]
): Record<string, number> {
  const ids = new Set(registros.map((r) => r.fletero_id));
  return Object.fromEntries(Object.entries(promedios).filter(([id]) => ids.has(id)));
}

/** Destape y Cubicación traen las observaciones y no las muestran. */
export function sinObservaciones<T extends { observaciones: string | null }>(filas: T[]): T[] {
  return filas.map((f) => ({ ...f, observaciones: null }));
}
