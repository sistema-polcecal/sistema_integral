import { z } from "zod";
import { leerCampo, numerosDelRenglon, type CamposTipeados } from "./numeroDeCampo";

/**
 * Lo que se le pide al modelo que lea de un presupuesto tal como lo mandó el
 * proveedor (PDF, foto o texto pegado de WhatsApp), y cómo lo que contesta se
 * vuelve un renglón que la pantalla puede mostrar.
 *
 * Es el contrato y la traducción, y es puro: no llama a ningún modelo. La ruta
 * usa `esquemaDelPresupuesto` y `PROMPT_DEL_PRESUPUESTO` con `generateObject` y
 * le pasa a `normalizarRenglones` lo que vuelve. Mismo molde que
 * `lib/mantenimiento/cuadernoLectura.ts`.
 *
 * POR QUÉ LOS NÚMEROS VIAJAN COMO TEXTO
 *
 * El modelo transcribe lo que dice el papel y no lo interpreta: «16.809,03» es
 * un texto. Si se le pidiera un `number`, tendría que decidir si el punto es de
 * miles o decimal, y decidiría sin avisar —«12.500» como 12,5 es mil veces
 * menos—. Esa decisión la toma `numerosDelRenglon()`, la misma que ya usan las
 * pantallas de carga, y no se reescribe acá.
 *
 * QUÉ QUIERE DECIR `dudoso`
 *
 * Una sola cosa: **no se pudo leer un número**. Un presupuesto en dólares es
 * legítimo y su número se leyó bien, así que no es dudoso: la `moneda` viaja
 * con el renglón y la pantalla la muestra al lado del precio.
 *
 * NO HAY TOPE DE PLAUSIBILIDAD, A DIFERENCIA DEL CUADERNO
 *
 * El cuaderno marca dudoso un renglón de más de 200 horas porque una quincena
 * tiene techo. **Un precio no tiene techo**, y un umbral inventado marcaría
 * dudosa la compra cara de verdad. El único criterio es si el número se leyó.
 *
 * NADA SE TIRA EN SILENCIO
 *
 * `generateObject` valida la lista entera y, si un solo renglón no cumple, la
 * descarta toda. Por eso existe `rescatarDelTexto`: el renglón que el modelo no
 * entendió pasa igual, marcado dudoso y con lo que dijo, en vez de perderse.
 */

/** Un renglón tal como se lo pedimos al modelo: todo lo numérico, como texto. */
const renglonPedido = z.object({
  descripcion: z.string().describe("El artículo cotizado, tal como está escrito en el presupuesto."),
  marca: z.string().nullish().describe("La marca si el presupuesto la dice. null si no."),
  cantidad: z.string().nullish().describe("La cantidad, copiada tal como está escrita. null si no figura."),
  precio_unitario: z.string().nullish().describe(
    "El precio de UNA unidad, copiado tal como está escrito, con sus puntos y comas, sin $ ni letras. null si no se ve."
  ),
  descuento: z.string().nullish().describe("El descuento en porcentaje, sólo el número y sin el signo %. null si no hay."),
  iva: z.string().nullish().describe("El IVA en porcentaje, sólo el número y sin el signo %. null si el papel no lo dice."),
  moneda: z.string().nullish().describe("La moneda que figura en el papel («ARS», «USD»). null si no dice."),
});

/** Lo que se le pide al modelo: la lista de renglones del presupuesto. */
export const esquemaDelPresupuesto = z.object({
  proveedor: z.string().nullish().describe(
    "El nombre del proveedor que emite el presupuesto, tal como figura (razón social o nombre comercial). null si no se ve."
  ),
  renglones: z.array(renglonPedido).describe("Un renglón por cada artículo cotizado, en el orden en que están escritos."),
});

/** Un renglón del presupuesto ya traducido a lo que muestra la pantalla. */
export type RenglonDePresupuesto = {
  descripcion: string;
  marca: string | null;
  cantidad: number | null;
  precio_unitario: number | null;
  /** Fracción, no porcentaje: 10 → 0,1. `null` si el papel lo decía y no se pudo leer. */
  descuento: number | null;
  /**
   * Fracción, no porcentaje: 21 → 0,21. `null` si el papel lo decía y no se
   * pudo leer.
   *
   * **Un IVA que no se pudo leer no vale cero**, y por eso esto es `number |
   * null` y no `number`. Vacío sí vale cero —es lo que quiere decir un papel
   * que no nombra el IVA—, pero «21%» con el signo pegado, o «IVA incluido»,
   * son lecturas fallidas: guardarlas como 0 baja el total un 21% y en una
   * comparativa donde gana el más barato eso elige proveedor. El `null` es lo
   * que deja a la pantalla mostrar el campo vacío para que lo escriba una
   * persona, en vez de un cero que parece leído.
   */
  iva: number | null;
  /** Como la dijo el papel; ausente o vacía se asume ARS. */
  moneda: string;
  /** No se pudo leer algún número (o el renglón no validó). Nada más. */
  dudoso: boolean;
  /** Los textos crudos de lo que no se pudo leer: lo que la pantalla muestra en ámbar. */
  loQueDecia: string[];
};

/** Tope de lo que se transcribe de la respuesta del modelo en un problema. */
const TOPE_DE_LO_QUE_DIJO = 2000;

/** Lo que dijo el modelo, para citarlo tal cual. */
function loQueDijo(crudo: unknown): string {
  let texto: string;
  if (typeof crudo === "string") texto = crudo;
  else {
    try { texto = JSON.stringify(crudo) ?? String(crudo); } catch { texto = String(crudo); }
  }
  return texto.length > TOPE_DE_LO_QUE_DIJO
    ? `${texto.slice(0, TOPE_DE_LO_QUE_DIJO)}… (se cortó, eran ${texto.length} caracteres)`
    : texto;
}

/** Lo que dijo zod, sin traducir: ruta y mensaje de cada problema. */
function loQueDijoZod(error: z.ZodError): string {
  return error.issues
    .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
    .join("; ");
}

/**
 * El texto de un campo que pudo venir con otro tipo. El esquema pide texto, pero
 * un modelo que devuelve `100` en vez de `"100"` no dijo nada ilegible: el número
 * se pasa a texto y lo lee `numerosDelRenglon` como a cualquier otro. Ojo que el
 * renglón igual entra **dudoso** (no valida contra el esquema) y lleva en
 * `loQueDecia` todo el JSON de ese renglón; lo que se salva es el número, no la
 * marca de dudoso.
 */
function textoDe(valor: unknown): string {
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" && Number.isFinite(valor)) return String(valor);
  return "";
}

const soloLaLista = z.object({ renglones: z.array(z.unknown()) });

/**
 * Traduce lo que contestó el modelo a renglones.
 *
 * - Si la respuesta no es la lista esperada, **se denuncia entera**: ningún
 *   renglón y un problema con lo que dijo.
 * - Si un renglón suelto no valida, **entra dudoso** con lo que dijo el modelo y
 *   con lo que sí se pudo leer de él.
 * - Los números pasan por `numerosDelRenglon`; si ésa informa un problema, el
 *   renglón es dudoso y el campo ilegible queda sin número.
 */
export function normalizarRenglones(
  leido: unknown
): { renglones: RenglonDePresupuesto[]; problemas: string[] } {
  const lista = soloLaLista.safeParse(leido);
  if (!lista.success) {
    return {
      renglones: [],
      problemas: [
        `La respuesta del modelo no es la lista de renglones esperada (${loQueDijoZod(lista.error)}). El modelo dijo: ${loQueDijo(leido)}`,
      ],
    };
  }

  const renglones: RenglonDePresupuesto[] = [];
  const problemas: string[] = [];

  if (lista.data.renglones.length === 0) {
    problemas.push("No se encontró ningún renglón en lo que mandó el proveedor.");
  }

  lista.data.renglones.forEach((item, i) => {
    const donde = `Renglón ${i + 1}`;
    const origen = item !== null && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const loQueDecia: string[] = [];
    let dudoso = false;

    // Un renglón que no valida entra igual: se rescatan los campos que sí se
    // pueden leer y se deja dicho lo que dijo el modelo y lo que dijo zod.
    const valido = renglonPedido.safeParse(item);
    if (!valido.success) {
      dudoso = true;
      loQueDecia.push(loQueDijo(item));
      problemas.push(
        `${donde} con formato inesperado (${loQueDijoZod(valido.error)}). Entra dudoso con lo que sí se pudo leer. El modelo dijo: ${loQueDijo(item)}`
      );
    }

    const tipeados: CamposTipeados = {
      precio: textoDe(origen.precio_unitario),
      cantidad: textoDe(origen.cantidad),
      descuento: textoDe(origen.descuento),
      iva: textoDe(origen.iva),
      envio: "",
    };
    const { campos, problemas: deLosNumeros } = numerosDelRenglon(tipeados, donde);
    const ilegible = (campo: keyof CamposTipeados) => leerCampo(tipeados[campo]).estado === "ilegible";
    if (deLosNumeros.length > 0) {
      dudoso = true;
      problemas.push(...deLosNumeros);
      // Lo que no se pudo leer, tal como venía, para mostrarlo en ámbar.
      for (const campo of ["precio", "cantidad", "descuento", "iva"] as const) {
        if (ilegible(campo)) loQueDecia.push(tipeados[campo].trim());
      }
    }

    const marca = textoDe(origen.marca).trim();
    const moneda = textoDe(origen.moneda).trim();

    renglones.push({
      descripcion: textoDe(origen.descripcion).trim(),
      marca: marca === "" ? null : marca,
      cantidad: campos.cantidad,
      precio_unitario: campos.precio_unitario,
      // El porcentaje que no se pudo leer viaja en null y no en el 0 que
      // `numerosDelRenglon` pone cuando el campo viene vacío: son dos cosas
      // distintas —«el papel no dice IVA» y «el papel lo dice y no se
      // entendió»— y taparlas con el mismo cero es lo que guardaba un
      // presupuesto a IVA 0 sin que nadie pudiera corregirlo.
      descuento: ilegible("descuento") ? null : campos.descuento,
      iva: ilegible("iva") ? null : campos.iva,
      moneda: moneda === "" ? "ARS" : moneda,
      dudoso,
      loQueDecia,
    });
  });

  return { renglones, problemas };
}

/**
 * Rescata lo que dijo el modelo cuando `generateObject` lo rechazó.
 *
 * `generateObject` valida la lista entera contra `esquemaDelPresupuesto` y, si
 * **un solo** renglón no cumple, lanza `NoObjectGeneratedError` y no devuelve
 * ninguno. El error trae lo que el modelo dijo en `text`: esa es la entrada, y
 * se la pasa por `normalizarRenglones`, que sabe dejar pasar al renglón raro.
 *
 * - **No es JSON** (prosa, un rechazo, una respuesta cortada): no hay nada que
 *   rescatar y `esJson` es false.
 * - **Es JSON pero no valida**: se rescata lo que se pueda, y lo que no queda
 *   dicho en `problemas`.
 *
 * Tolera la valla de código (```json ... ```) que algunos modelos agregan.
 */
export function rescatarDelTexto(
  texto: string
): { esJson: boolean; crudo: unknown; renglones: RenglonDePresupuesto[]; problemas: string[] } {
  const limpio = texto.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  let crudo: unknown;
  try {
    crudo = JSON.parse(limpio);
  } catch {
    return {
      esJson: false,
      crudo: { texto_sin_validar: texto },
      renglones: [],
      problemas: [
        `El modelo no devolvió una lista en JSON (prosa o respuesta cortada). El modelo dijo: ${loQueDijo(texto)}`,
      ],
    };
  }
  return { esJson: true, crudo, ...normalizarRenglones(crudo) };
}

/**
 * Lo que se le dice al modelo junto con el archivo o el texto del presupuesto.
 */
export const PROMPT_DEL_PRESUPUESTO = `Sos quien carga en el sistema los presupuestos que mandan los proveedores de una planta de cal y yeso. Te paso un presupuesto tal como llegó —un PDF, una foto o un texto pegado de WhatsApp— y devolvés la lista de lo que cotizó.

Lo que tenés que hacer:

1. Devolvé un renglón por cada artículo cotizado, en el orden en que están escritos. Los encabezados, los datos del proveedor, los subtotales, el total general y las condiciones de pago no son renglones.

2. Copiá los números tal como están escritos. No normalices los separadores ni los conviertas: si el papel dice «16.809,03» devolvés "16.809,03", y si dice «1.200» devolvés "1.200". Los puntos y las comas son decisión de otro paso, que sabe cómo se escribe en Argentina; vos transcribís. Sin signo $ ni letras pegadas al número. Si el descuento o el IVA vienen como porcentaje, devolvé sólo el número, sin el signo %.

3. El precio es el de UNA unidad. Si el papel sólo trae el importe total del renglón, no lo dividas ni lo adivines: no lo pongas como precio unitario: devolvé null en precio_unitario, porque el esquema no tiene un campo para el total del renglón. Si el papel dice expresamente que ese importe es por unidad, ahí sí es el precio unitario.

4. No inventes. Si un precio, una cantidad o un IVA no se ven o no están escritos, devolvé null en ese campo. Un campo vacío es una respuesta correcta; un número inventado no lo es.

5. Indicá la moneda que figura en el papel («ARS» para pesos, «USD» para dólares). Si el papel no la dice, devolvé null.

6. La marca va sólo si el presupuesto la nombra; si no, null.

7. En "proveedor" va el nombre de quien emite el presupuesto, tal como figura. No es la planta a la que se cotiza. Si no se ve, null.

Si algo no se lee bien —una cifra borrosa, una palabra cortada— devolvé el renglón con lo que sí leíste y copiá lo dudoso tal como lo ves: no lo saltees ni lo corrijas. Si lo que te paso no es un presupuesto, devolvé la lista vacía.`;
