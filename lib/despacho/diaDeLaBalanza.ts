import { fechaDeTexto } from "@/lib/core/fechas";

/**
 * Qué día mira la balanza, y qué se puede hacer en él.
 *
 * Spec: docs/superpowers/specs/2026-12-01-despacho-ver-y-bajar-la-orden-design.md
 *
 * La pantalla nació siendo «hoy» y nada más, porque es la pantalla de alguien
 * parado al lado de un camión. Desde el 01/12/2026 también se puede mirar un
 * día pasado, para volver a sacar el papel de una orden — que era lo único que
 * no se podía al día siguiente.
 *
 * **Lo que esta función existe para impedir es fechar mal un camión.** La
 * pantalla le pasaba su fecha al alta, así que con un selector de día, apretar
 * «Llegó un camión» mirando el martes pasado habría creado la recepción con esa
 * fecha — y detrás de una recepción hay una orden de compra confirmada en la
 * contabilidad del grupo, que no se deshace desde acá. Por eso mirar otro día
 * **apaga el alta** en vez de corregirle la fecha por abajo: que el botón no
 * esté se ve; que el botón haga algo distinto de lo que dice, no.
 */
export interface DiaDeLaBalanza {
  /** El día que se lista, siempre `YYYY-MM-DD`. */
  fecha: string;
  esHoy: boolean;
  /** Sólo hoy: ver abajo. */
  puedeDarDeAlta: boolean;
  /**
   * Las de días anteriores que quedaron sin cerrar.
   *
   * Son «lo que falta cerrar», o sea una cola de hoy, no historia: mirando un
   * día pasado no vienen, porque mezclarlas haría ver camiones que no tienen
   * nada que ver con el día que se está mirando.
   */
  muestraAtrasadas: boolean;
}

export function diaDeLaBalanza(pedida: unknown, hoy: string): DiaDeLaBalanza {
  // `fechaDeTexto` acepta ISO y d/m —nunca m/d— y devuelve null si no entiende.
  const leida = fechaDeTexto(pedida);

  // Una fecha futura no es un día de camiones: se trae a hoy en vez de mostrar
  // una pantalla vacía en la que además no se puede hacer nada.
  const fecha = leida === null || leida > hoy ? hoy : leida;
  const esHoy = fecha === hoy;

  return { fecha, esHoy, puedeDarDeAlta: esHoy, muestraAtrasadas: esHoy };
}
