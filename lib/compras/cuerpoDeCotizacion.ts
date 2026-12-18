/**
 * Lo que la ruta de cargar un presupuesto puede decidir sobre el cuerpo sin
 * tocar la base.
 *
 * Hasta ahora el precio lo escribía una persona en un formulario que ya lo
 * convertía en número, así que la ruta sólo comprobaba que estuviera presente.
 * Ahora una fila puede venir de un modelo que leyó una foto, y un precio que no
 * se pudo leer llega como null o como texto. La pantalla no lo ofrece para
 * guardar, pero la ruta se puede llamar directo: ésta es la guarda de verdad.
 */

const CAMPOS_NUMERICOS: ReadonlyArray<readonly [string, string]> = [
  ["precio_unitario", "Precio unitario"],
  ["cantidad", "Cantidad"],
  ["descuento", "Descuento"],
  ["iva", "IVA"],
  ["costo_envio", "Costo de envío"],
];

/**
 * Los campos numéricos que vienen y no son un número finito, uno por problema.
 *
 * Un campo ausente, null o "" no se nombra: la ruta ya guarda los opcionales
 * vacíos como null, y que el precio esté presente lo comprueba ella aparte, con
 * su propio mensaje. Un texto como "100" tampoco pasa: el formulario manda
 * números, y adivinar cómo se lee un texto es lo que ya salió mal con "12.500".
 */
export function problemasDelCuerpo(body: Record<string, unknown>): string[] {
  const problemas: string[] = [];
  for (const [campo, rotulo] of CAMPOS_NUMERICOS) {
    const valor = body[campo];
    if (valor === undefined || valor === null || valor === "") continue;
    if (typeof valor !== "number" || !Number.isFinite(valor)) {
      problemas.push(`${rotulo} no es un número`);
    }
  }
  return problemas;
}
