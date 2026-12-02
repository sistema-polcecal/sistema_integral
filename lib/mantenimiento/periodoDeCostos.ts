/**
 * Qué período mira la pantalla de costos por máquina.
 *
 * Las dos fechas llegan por la URL, o sea de cualquiera: `?desde=hola`,
 * `?desde=2026-13-01`, `?hasta=` anterior al `desde`. Nada de eso tiene que
 * llegar a Odoo como un dominio sin sentido, así que lo que no sirve cae al
 * período por defecto en vez de dar un error — mirar costos no es una operación
 * que se pueda arruinar, y un cartel rojo por un parámetro mal copiado es peor
 * que mostrar el último año.
 *
 * **Con una sola de las dos puntas tambien cae al defecto.** Medio periodo es
 * una pregunta a medias, y completarle la otra punta seria mostrar un numero
 * que nadie pidio sin decirselo.
 *
 * ## Dos cosas que la forma de una fecha no alcanza a atajar
 *
 * **Un parametro repetido en la URL no es un texto.** `?desde=a&desde=b` le
 * llega a Next como un arreglo, y un arreglo de un solo elemento pasa un regex
 * —`test()` lo convierte a texto primero—, asi que la unica barrera era que la
 * comparacion final fuera estricta. Eso es una coincidencia y no una defensa:
 * el tipo se comprueba a proposito, porque lo que viaja de aca sale derecho al
 * dominio de Odoo.
 *
 * **Una columna por mes necesita un techo.** `?desde=0001-01-01` son 1.200
 * columnas y una consulta de contabilidad que no termina. Mas de SESENTA_MESES
 * recorta el `desde` y conserva el `hasta`, que es la punta que la persona
 * estaba mirando; caer al defecto ahi seria descartarle la pregunta entera por
 * haberla hecho grande.
 */

export interface Periodo {
  desde: string;
  hasta: string;
}

/** `"2026-02-30"` no existe aunque tenga la forma de una fecha. */
function esFechaDeVerdad(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

/** Los doce meses calendario que terminan en `hoy`: del día 1, doce meses atrás. */
function ultimosDoceMeses(hoy: string): Periodo {
  const anio = Number(hoy.slice(0, 4));
  const mes = Number(hoy.slice(5, 7));
  // Doce meses atrás es el mes siguiente del año anterior: con hoy en 2026-11,
  // el período arranca en 2025-12 y son trece columnas contando las dos puntas.
  const mesInicial = mes === 12 ? 1 : mes + 1;
  const anioInicial = mes === 12 ? anio : anio - 1;
  return {
    desde: `${anioInicial}-${String(mesInicial).padStart(2, "0")}-01`,
    hasta: hoy,
  };
}

/** Cuantas columnas de mes aguanta la grilla antes de dejar de ser una grilla. */
const SESENTA_MESES = 60;

/** `"2026-11-30"` menos sesenta meses, el dia 1: `"2021-12-01"`. */
function recortadoA(hasta: string, meses: number): string {
  const anio = Number(hasta.slice(0, 4));
  const mes = Number(hasta.slice(5, 7));
  const corridos = anio * 12 + (mes - 1) - meses;
  // Un `hasta` del ano 1 deja esto en negativo; ahi no hay nada que recortar y
  // la fecha mas temprana que se puede escribir es el tope.
  if (corridos < 0) return "0000-01-01";
  return `${String(Math.floor(corridos / 12)).padStart(4, "0")}-${String((corridos % 12) + 1).padStart(2, "0")}-01`;
}

export function periodoDeCostos(
  pedido: { desde?: string | string[]; hasta?: string | string[] },
  hoy: string
): Periodo {
  const porDefecto = ultimosDoceMeses(hoy);

  if (!esFechaDeVerdad(pedido.desde) || !esFechaDeVerdad(pedido.hasta)) return porDefecto;
  if (pedido.desde > pedido.hasta) return porDefecto;

  const tope = recortadoA(pedido.hasta, SESENTA_MESES - 1);
  return { desde: pedido.desde < tope ? tope : pedido.desde, hasta: pedido.hasta };
}
