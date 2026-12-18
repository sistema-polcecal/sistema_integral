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

/**
 * Las monedas que la base acepta.
 *
 * No es una lista de conveniencia: es el `check (moneda in ('ARS','USD'))` de
 * `compras_cotizaciones`, escrito también acá porque Postgres rechaza con un
 * `new row … violates check constraint` que no dice qué columna ni qué valor,
 * y eso llega tal cual a la pantalla de quien está cargando.
 */
export const MONEDAS = ["ARS", "USD"] as const;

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
  problemas.push(...problemaDeLaMoneda(body));
  return problemas;
}

/**
 * La moneda, que no sigue la regla de los numéricos y por eso va aparte.
 *
 * Ahí un campo ausente, null o "" no es un problema porque la ruta los guarda
 * como null. **La moneda no puede ser null**: la columna es `not null default
 * 'ARS'`, así que ausente está bien —vale el default— pero mandarla vacía es
 * un error que Postgres contesta en inglés y a destiempo.
 *
 * Y lo que importa de verdad: un texto como «EUR», «U$S», «DOLARES» o «PESOS»
 * es una transcripción plausible de un papel, y hasta acá llegaba entera al
 * insert para morir contra el `check`. **No se traduce ni se acomoda a la que
 * se le parece**: «U$S» se escribe como dólares en un papel argentino, pero
 * decidirlo acá es inventar la moneda de un presupuesto, que es un error de
 * un orden de magnitud. Lo elige una persona en la pantalla.
 */
function problemaDeLaMoneda(body: Record<string, unknown>): string[] {
  if (!("moneda" in body)) return [];
  const valor = body.moneda;
  if (typeof valor === "string" && (MONEDAS as readonly string[]).includes(valor)) return [];
  const comoVino =
    valor === null || valor === undefined || valor === "" ? "vacía" : `«${String(valor)}»`;
  return [
    `La moneda ${comoVino} no se puede guardar: tiene que ser ARS (pesos) o USD (dólares)`,
  ];
}
