/**
 * Qué cuenta analítica de Odoo le corresponde a un equipo del SdG.
 *
 * ## Es una llave dura, no un parecido
 *
 * El grupo le puso a cada equipo un código —`PO-A1-01`, `PY-B1-01`, `EM6`— y ese
 * mismo código **está escrito en el nombre de la analítica de Odoo**:
 * `PO-A1-01 - ACARREADOR DE PLACAS`. No es que los nombres se parezcan: es el
 * mismo identificador de los dos lados, que es la diferencia entre emparejar y
 * adivinar.
 *
 * Remedido el 01/12/2026 contra la copia de producción, y el número de antes
 * —«239 equipos, 236 resuelven, 3 ambiguos, ninguno sin analítica»— había
 * quedado viejo en las dos puntas: hoy son **269 equipos activos, 244 resuelven
 * a una sola analítica por empresa, 10 quedan ambiguos y 15 no tienen ninguna
 * analítica en ninguna empresa**.
 *
 * ## La exacta gana, y eso rescata a C1, C2 y C3
 *
 * En Odoo hay una analítica llamada `C1` en el plan CANTERA y otra
 * `C1 - COMPRESOR 1` en COMPRESORES. Hasta el 01/12/2026 las dos eran
 * candidatas y no se elegía ninguna. Ahora, si una se llama **exactamente**
 * como el código, es ésa — y los medibles pasaron de 241 a 244.
 *
 * ## Los diez que siguen ambiguos son un prefijo que se traga a los suyos
 *
 * `PO-A1`, `PO-A2`, `PO-A3`, `PO-B1`, `PO-C1`, `PO-D1`, `PY-A2`, `PY-B2`,
 * `PY-C1` y `PY-D1`: cada uno es prefijo-con-guión de otros códigos del propio
 * catálogo. Medido, **`PO-A1` matchea 46 analíticas** —todas las `PO-A1-NN`—,
 * `PO-C1` veinte y `PY-D1` ocho, y ninguna se llama exactamente como el
 * prefijo, así que no hay con qué elegir.
 *
 * Esto **no** es una lentitud ni un detalle: es la diferencia entre no medir
 * diez máquinas y medirlas mal. Una regla que ante varias candidatas eligiera
 * una le acreditaría a la planta la suma de sus propias máquinas, **y además**
 * contaría cada máquina aparte. Medido el 01/12/2026 sobre doce meses, esa
 * regla suelta daba 66 máquinas y $465,7 M donde la estricta da 117 y
 * $419,1 M. Si alguien remide esto y le dan 66, es ese bug.
 *
 * ## El borde importa
 *
 * `EM1` **no** puede matchear `EM10`. Se exige que el código termine ahí: o el
 * nombre es exactamente el código, o sigue con un espacio o un guión. Sin ese
 * borde, el equipo EM1 se llevaba dieciséis analíticas por delante — pasó al
 * escribir esto.
 */

export interface AnaliticaDeOdoo {
  id: number;
  nombre: string;
  /** `res.company`, o `null` si es compartida. */
  empresa: number | null;
}

export type EleccionDeAnalitica =
  | { analitica: AnaliticaDeOdoo; motivo: null }
  | { analitica: null; motivo: string; candidatas: AnaliticaDeOdoo[] };

function normalizar(texto: string): string {
  return texto.toUpperCase().trim();
}

/** El nombre empieza con el código **y ahí termina el código**. */
function nombraAlEquipo(nombre: string, codigo: string): boolean {
  const n = normalizar(nombre);
  return n === codigo || n.startsWith(`${codigo} `) || n.startsWith(`${codigo}-`);
}

/**
 * La analítica del equipo en esa empresa, o por qué no se pudo.
 *
 * La empresa manda igual que en todo el resto del enlace: cada analítica
 * pertenece a una, y repartirle el gasto a la de la otra sería un asiento en la
 * contabilidad equivocada.
 */
export function analiticaDelEquipo(
  codigoDelEquipo: string | null | undefined,
  analiticas: AnaliticaDeOdoo[],
  companyId: number
): EleccionDeAnalitica {
  if (!codigoDelEquipo?.trim()) {
    return { analitica: null, motivo: "El equipo no tiene código.", candidatas: [] };
  }

  const codigo = normalizar(codigoDelEquipo);
  const nombradas = analiticas.filter((a) => nombraAlEquipo(a.nombre, codigo));

  if (!nombradas.length) {
    return {
      analitica: null,
      motivo: `Odoo no tiene ninguna cuenta analítica que empiece con ${codigo}.`,
      candidatas: [],
    };
  }

  const propias = nombradas.filter((a) => a.empresa === companyId);
  const elegibles = propias.length ? propias : nombradas.filter((a) => a.empresa === null);

  /*
   * La que se llama **exactamente** como el código gana.
   *
   * `C1` existe a secas en el plan CANTERA y además como `C1 - COMPRESOR 1` en
   * COMPRESORES. Sin esto las dos son candidatas y no se elige ninguna, que es
   * perder un equipo que Odoo nombra sin ninguna ambigüedad. Con dos exactas
   * sigue sin haber con qué elegir, así que cae al camino de abajo.
   */
  const exactas = elegibles.filter((a) => normalizar(a.nombre) === codigo);
  if (exactas.length === 1) return { analitica: exactas[0], motivo: null };

  if (elegibles.length === 1) return { analitica: elegibles[0], motivo: null };

  if (!elegibles.length) {
    return {
      analitica: null,
      motivo: `La analítica de ${codigo} existe en Odoo pero en la otra empresa.`,
      candidatas: nombradas,
    };
  }

  return {
    analitica: null,
    motivo: `Hay ${elegibles.length} cuentas analíticas que empiezan con ${codigo}: hay que elegir cuál.`,
    candidatas: elegibles,
  };
}

/**
 * La analítica que se llama **exactamente** como lo que contestó quien pidió.
 *
 * ## Por qué esto es mejor que pasar por el equipo
 *
 * El desplegable de EQUIPO QUE SOLICITA del formulario no usa un vocabulario
 * propio: usa el del grupo, `PO-A1-01 - ACARREADOR DE PLACAS`, que es palabra
 * por palabra el nombre de la cuenta analítica de Odoo. Medido sobre las 255
 * opciones del desplegable, **241 son una única cuenta analítica en cada
 * empresa y ninguna es ambigua**.
 *
 * Y cubre lo que el equipo no puede: catorce de esas opciones —PAÑOL, GALPON 1,
 * TALLER ELÉCTRICO, CONTRATISTA— no son máquinas y no existen en el catálogo de
 * equipos, pero **sí** son cuentas analíticas. Por el nombre llegan; por el
 * equipo no llegarían nunca.
 *
 * ## Exacto, o nada
 *
 * La comparación es por igualdad del nombre completo, sin acentos y sin
 * espacios de más. No hay "empieza con" ni "se parece": si la respuesta no es
 * una analítica, no se propone ninguna y queda el camino del código.
 */
export function analiticaPorNombre(
  texto: string | null | undefined,
  analiticas: AnaliticaDeOdoo[],
  companyId: number
): AnaliticaDeOdoo | null {
  const buscado = sinAcentos(texto ?? "");
  if (!buscado) return null;

  const iguales = analiticas.filter((a) => sinAcentos(a.nombre) === buscado);
  if (!iguales.length) return null;

  const propias = iguales.filter((a) => a.empresa === companyId);
  const elegibles = propias.length ? propias : iguales.filter((a) => a.empresa === null);

  return elegibles.length === 1 ? elegibles[0] : null;
}

/**
 * El texto listo para comparar: sin acentos, sin mayúsculas y **sin importar
 * qué guión se usó**.
 *
 * Lo del guión no es cosmética. El desplegable del formulario de Google escribe
 * los equipos de dos formas distintas, y no por áreas ni por épocas: medido el
 * 16/10/2026 sobre el PDF del formulario, **185 opciones llevan guión largo
 * (`–`) y 61 guión corto (`-`)**, y conviven dentro de la misma sección —
 * `PO-A1-01 – Acarreador de placas` al lado de `PO-A1-24 - Cinta transportadora
 * 16`—. Nadie va a poder sostener una convención que la fuente no tiene.
 *
 * Sin esto, una comparación exacta falla por un carácter que nadie ve. Para un
 * equipo con código eso se nota poco, porque `analiticaDelEquipo` lo resuelve
 * igual por el código; pero las opciones que **no** son equipos —`PO-A1 -
 * Edificio`, `PAÑOL`— no tienen código, así que esta comparación por nombre es
 * su única vía y un guión distinto las deja sin analítica, en silencio.
 *
 * Se normaliza al comparar y no al guardar: lo que se guarda es lo que la
 * persona eligió, y reescribirlo para que entre en una comparación es perder el
 * original para siempre.
 */
function sinAcentos(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}
