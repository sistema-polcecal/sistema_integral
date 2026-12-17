/**
 * Sugerir, sin enlazar, de qué proveedor es un presupuesto y qué renglón es el
 * del pedido.
 *
 * Las dos funciones devuelven una **sugerencia que una persona confirma**, nunca
 * un enlace. Y ante el empate devuelven `null`: desempatar es enlazar al que se
 * le parece, y un enlace equivocado no se nota nunca —el dato aparece donde no
 * es—. No agregarles un desempate, por razonable que parezca.
 */
import {
  buscarProveedor,
  claveDeProveedor,
  indicePorClave,
  unoContieneAlOtro,
} from "@/lib/core/proveedores";
import type { RenglonDePresupuesto } from "./presupuestoLectura";

/**
 * El id del proveedor que mandó el presupuesto, o `null` si no hay uno solo.
 *
 * Reusa la normalización del padrón (`claveDeProveedor`) y no escribe otra: ya
 * ignora acentos, mayúsculas y puntos, así que «FASE 3 SRL» y «FASE 3 S.R.L.»
 * dan la misma clave. Primero el nombre exacto; si no, los que uno contiene al
 * otro como palabras, y sólo si es **uno solo**.
 */
export function sugerirProveedor(
  nombreLeido: string | null,
  proveedores: { id: string; nombre: string }[]
): string | null {
  const clave = claveDeProveedor(nombreLeido);
  if (!clave) return null;

  const exacto = buscarProveedor(indicePorClave(proveedores, claveDeProveedor), nombreLeido);
  if (exacto) return exacto;

  const candidatos = new Set(
    proveedores
      .filter((p) => unoContieneAlOtro(clave, claveDeProveedor(p.nombre)))
      .map((p) => p.id)
  );
  return candidatos.size === 1 ? [...candidatos][0] : null;
}

/** Marca que protege a la ñ de que el NFD la reduzca a «n» («año» ≠ «ano»). */
const ENIE = "\uE000";

/** Las palabras de una descripción, sin acentos ni puntuación y sin las de una o dos letras. */
function palabrasDe(texto: string): Set<string> {
  const limpio = texto
    .toLowerCase()
    .replace(/ñ/g, ENIE)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return new Set(
    limpio.split(new RegExp(`[^a-z0-9${ENIE}]+`)).filter((p) => p.length > 2)
  );
}

/**
 * El índice del renglón del presupuesto que corresponde a lo que pide el
 * pedido, o `null` si ninguno se destaca. Puntúa por cuántas palabras del
 * pedido aparecen en el renglón; con dos renglones al mismo puntaje máximo no
 * sugiere ninguno.
 */
export function sugerirRenglon(
  descripcionDelPedido: string,
  renglones: RenglonDePresupuesto[]
): number | null {
  const pedidas = palabrasDe(descripcionDelPedido);
  if (pedidas.size === 0) return null;

  let mejor = 0;
  let indice: number | null = null;
  let empate = false;

  renglones.forEach((r, i) => {
    const suyas = palabrasDe(r.descripcion);
    let puntos = 0;
    for (const p of pedidas) if (suyas.has(p)) puntos++;
    if (puntos === 0) return;
    if (puntos > mejor) {
      mejor = puntos;
      indice = i;
      empate = false;
    } else if (puntos === mejor) {
      empate = true;
    }
  });

  return empate ? null : indice;
}
