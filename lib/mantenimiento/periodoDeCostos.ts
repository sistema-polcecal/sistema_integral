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
 * **Con una sola de las dos puntas también cae al defecto.** Medio período es
 * una pregunta a medias, y completarle la otra punta sería mostrar un número
 * que nadie pidió sin decírselo.
 */

export interface Periodo {
  desde: string;
  hasta: string;
}

/** `"2026-02-30"` no existe aunque tenga la forma de una fecha. */
function esFechaDeVerdad(valor: string | undefined): valor is string {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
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

export function periodoDeCostos(
  pedido: { desde?: string; hasta?: string },
  hoy: string
): Periodo {
  const porDefecto = ultimosDoceMeses(hoy);

  if (!esFechaDeVerdad(pedido.desde) || !esFechaDeVerdad(pedido.hasta)) return porDefecto;
  if (pedido.desde > pedido.hasta) return porDefecto;

  return { desde: pedido.desde, hasta: pedido.hasta };
}
