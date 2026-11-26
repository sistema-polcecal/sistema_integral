/**
 * Lee el número que alguien tipeó en un campo de la pantalla de carga.
 *
 * Es lógica que decide plata, por eso vive acá y no en el componente: un precio
 * mal leído entra a la comparativa que define a quién se le compra, y la ruta
 * no lo frena porque 12,5 es un número válido.
 *
 * La regla:
 *
 * - **Cuando aparecen los dos separadores, el decimal es el que está más a la
 *   derecha** y el otro es de miles: `"12.500,50"` → 12500.5 y `"1,234.56"`
 *   (formato estadounidense, típico de copiar un precio en dólares) → 1234.56.
 * - **Una coma sola es el decimal**: `"12500,50"` → 12500.5.
 * - **Un punto solo es de miles si el texto calza `^[1-9]\d{0,2}(\.\d{3})+$`**
 *   (un grupo inicial que no empieza en cero, y después uno o más puntos con
 *   exactamente tres dígitos): `"12.500"` → 12500, `"1.234.567"` → 1234567. Si
 *   no calza, es decimal: `"12.5"` → 12.5 y `"0.500"` → 0.5, porque un grupo
 *   inicial en cero nunca es un separador de miles.
 * - **Cualquier signo menos devuelve `null`**: un precio, una cantidad, un
 *   descuento o un IVA negativos no existen, y `null` es mejor que un número de
 *   magnitud equivocada (`"-12.500"` daba -12,5).
 * - Vacío o algo que no es un número → `null`.
 *
 * La ambigüedad que queda es `"1.500"` pensado como uno coma cinco: se lee como
 * mil quinientos, que es lo que significa en una planilla argentina.
 *
 * `PresupuestoForm.tsx` tiene su propio `num()` copiado, con el defecto
 * contrario (`"12.500"` da 12,5). No se tocó: es una pantalla en uso diario y
 * cambiarla es una decisión aparte.
 */
export function numeroDeCampo(texto: string): number | null {
  const t = texto.trim();
  if (t === "") return null;

  if (t.includes("-")) return null;

  const ultimaComa = t.lastIndexOf(",");
  const ultimoPunto = t.lastIndexOf(".");

  let normalizado: string;
  if (ultimaComa >= 0 && ultimoPunto >= 0) {
    // Los dos a la vez: el decimal es el de más a la derecha.
    normalizado = ultimaComa > ultimoPunto
      ? t.replace(/\./g, "").replace(",", ".")
      : t.replace(/,/g, "");
  } else if (ultimaComa >= 0) {
    normalizado = t.replace(",", ".");
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
    normalizado = t.replace(/\./g, "");
  } else {
    normalizado = t;
  }

  // `Number("")` es 0 y `Number("1e3")` es 1000: sólo pasa lo que parece un número.
  if (!/^\d+(\.\d+)?$/.test(normalizado)) return null;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : null;
}
