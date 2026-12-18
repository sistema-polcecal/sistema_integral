import { comoSeLee, esFechaIso, esMesValido, mesComoSeLee, rangoDelMes, sumarDias } from "@/lib/core/fechas";

/**
 * Qué ventana de tiempo miran los indicadores del laboratorio.
 *
 * Hasta el 17/12/2026 la pantalla tenía la ventana clavada en 365 días y no se
 * podía acotar: para mirar noviembre había que leer el promedio de todo el año
 * y descontarlo de memoria. Esto la abre.
 *
 * **La ventana vive en la URL y no en un estado del cliente**, porque los
 * promedios y la tabla por producto se calculan en el servidor sobre lo que se
 * trajo. Un filtro del lado del cliente obligaría a traer siempre el historial
 * entero para después tirarlo, que es justo lo que `traerMuestras()` evita. Y
 * de paso el enlace se puede mandar por chat y el otro ve el mismo número.
 *
 * **Nada de esto devuelve un error.** Lo que llega por la URL puede estar roto
 * —un enlace viejo, un recorte a mano— y esta pantalla sólo lee: un 400 por un
 * `?desde=noviembre` dejaría sin indicadores a quien no escribió esa URL. Un
 * valor que no se entiende se descarta y se cae al período por omisión, que es
 * el que la pantalla ya tenía.
 */

/** Lo que miraba la pantalla antes de que la ventana se pudiera elegir. */
export const DIAS_POR_OMISION = 365;

export interface Periodo {
  /** `null` es «sin piso»: el historial entero. */
  desde: string | null;
  /** `null` es «sin techo». */
  hasta: string | null;
  /**
   * Con qué se eligió, para que el selector se vuelva a dibujar igual al
   * volver por el enlace: `"doce-meses"`, `"todo"`, `"entre"` o un mes
   * `"AAAA-MM"`.
   */
  clave: string;
}

/**
 * El período que pide la URL.
 *
 * Tres cosas que no se deducen leyéndola:
 *
 * - **`mes` le gana a `desde`/`hasta`.** Pueden llegar los dos cuando alguien
 *   edita el enlace a mano, y hay que elegir uno: gana el más específico, que
 *   es el que nombra un mes entero.
 * - **Dos fechas al revés se dan vuelta en vez de no mostrar nada.** Un rango
 *   con el piso más alto que el techo no devuelve ninguna fila, y una pantalla
 *   vacía se lee como «no se ensayó nada» y no como «escribiste las fechas al
 *   revés». El orden de un rango no es ambiguo, así que darlo vuelta no inventa
 *   nada.
 * - **Por omisión `hasta` queda en `null` y no en hoy.** Una muestra cargada
 *   con la fecha de mañana —un dedazo— desaparecería de la pantalla donde se la
 *   podría ver y corregir.
 */
export function periodoDeLaUrl(
  params: { periodo?: string; mes?: string; desde?: string; hasta?: string },
  hoy: string
): Periodo {
  if (params.periodo === "todo") return { desde: null, hasta: null, clave: "todo" };

  if (esMesValido(params.mes)) {
    const { primerDia, ultimoDia } = rangoDelMes(params.mes);
    return { desde: primerDia, hasta: ultimoDia, clave: params.mes };
  }

  const desde = esFechaIso(params.desde) ? params.desde : null;
  const hasta = esFechaIso(params.hasta) ? params.hasta : null;

  if (desde !== null && hasta !== null) {
    return desde <= hasta
      ? { desde, hasta, clave: "entre" }
      : { desde: hasta, hasta: desde, clave: "entre" };
  }
  if (desde !== null || hasta !== null) return { desde, hasta, clave: "entre" };

  return { desde: sumarDias(hoy, -DIAS_POR_OMISION), hasta: null, clave: "doce-meses" };
}

/**
 * El período escrito como lo diría una persona, para el encabezado.
 *
 * Va al lado de la cantidad de muestras, y ése es el motivo de que exista: un
 * «47 muestras» suelto no dice si son las de noviembre o las del año.
 */
export function comoSeLeeElPeriodo(periodo: Periodo): string {
  if (periodo.clave === "todo") return "todo el historial";
  if (periodo.clave === "doce-meses") return `los últimos ${DIAS_POR_OMISION} días`;
  if (esMesValido(periodo.clave)) return mesComoSeLee(periodo.clave);

  const { desde, hasta } = periodo;
  if (desde !== null && hasta !== null) return `del ${comoSeLee(desde)} al ${comoSeLee(hasta)}`;
  if (desde !== null) return `desde el ${comoSeLee(desde)}`;
  if (hasta !== null) return `hasta el ${comoSeLee(hasta)}`;
  return "todo el historial";
}

/**
 * Los meses que el selector ofrece: del mes de la primera muestra al de hoy,
 * del más nuevo al más viejo.
 *
 * **Van todos los meses del tramo y no sólo los que tienen muestras**, aunque
 * eso haga aparecer alguno en cero. Que un mes no tenga ninguna muestra es
 * exactamente lo que la pantalla sirve para descubrir —«¿y en septiembre qué
 * ensayamos?»—, y un mes que no está en la lista no se puede preguntar.
 *
 * Sin muestras cargadas no hay tramo y la lista queda vacía: el selector
 * ofrece el período por omisión y «todo», que es lo mismo.
 */
export function mesesParaElegir(primeraFecha: string | null, hoy: string): string[] {
  if (primeraFecha === null) return [];

  const primero = primeraFecha.slice(0, 7);
  const ultimo = hoy.slice(0, 7);
  if (primero > ultimo) return [ultimo];

  const meses: string[] = [];
  let mes = ultimo;
  // Hacia atrás: el mes de arriba del desplegable tiene que ser el actual.
  while (mes >= primero) {
    meses.push(mes);
    const [anio, m] = mes.split("-").map(Number);
    mes =
      m === 1
        ? `${anio - 1}-12`
        : `${anio}-${String(m - 1).padStart(2, "0")}`;
  }
  return meses;
}
