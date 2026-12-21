/**
 * Cómo se reconoce que dos nombres son el mismo proveedor.
 *
 * Vive acá y no en `sheets.ts`, de donde salió el 21/12/2026, porque
 * `proveedoresDeUnPedido.ts` la necesita y `sheets.ts` necesita a ése: el
 * import cruzado sería un ciclo. `sheets.ts` la re-exporta, así que los
 * cuatro archivos que la importaban de allá siguen andando sin tocarse.
 *
 * Sigue siendo el único normalizador de nombres de proveedor del módulo.
 * Escribir un segundo es lo que hace que dos partes del sistema no se
 * pongan de acuerdo en si `Torraco S.R.L.` y `TORRACO` son el mismo.
 */
/** "MORC SRL" y "MORC" son el mismo proveedor. */
export function claveProveedor(nombre: string) {
  return nombre
    .toUpperCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/["'.]/g, "")
    .replace(/\b(S\s?R\s?L|SA|S\s?A|SAS|SACIF|SRL)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
