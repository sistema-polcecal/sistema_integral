/**
 * Lee el número que alguien tipeó en un campo de la pantalla de carga.
 *
 * Es lógica que decide plata, por eso vive acá y no en el componente: un precio
 * mal leído entra a la comparativa que define a quién se le compra, y la ruta
 * no lo frena porque 12,5 es un número válido.
 *
 * La regla, que sigue cómo escribe un precio en pesos una persona argentina:
 *
 * - **Con coma, la coma es el decimal y los puntos son miles**:
 *   `"12.500,50"` → 12500.5.
 * - **Sin coma, si el texto calza `^\d{1,3}(\.\d{3})+$`** (un punto seguido de
 *   exactamente tres dígitos, una o más veces), los puntos son miles:
 *   `"12.500"` → 12500 y `"1.234.567"` → 1234567.
 * - **Si no, el punto es decimal**: `"12.5"` → 12.5, `"12500.5"` → 12500.5.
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

  let normalizado: string;
  if (t.includes(",")) {
    normalizado = t.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    normalizado = t.replace(/\./g, "");
  } else {
    normalizado = t;
  }

  // `Number("")` es 0 y `Number("1e3")` es 1000: sólo pasa lo que parece un número.
  if (!/^-?\d+(\.\d+)?$/.test(normalizado)) return null;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : null;
}
