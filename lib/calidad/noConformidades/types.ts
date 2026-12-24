/**
 * No conformidades de Calidad.
 *
 * **Una no conformidad es una muestra que superó un límite. Siempre.** El
 * desvío estándar es otra cosa: es dispersión, lo tienen todas las muestras y
 * no las hace no conformes. Vive en `/calidad/ensayos/indicadores`.
 *
 * Y **una muestra es UNA no conformidad**, aunque se vayan tres tamices: lo
 * que se desvió es la granulometría de esa muestra. Lo sostiene el
 * `unique (muestra_id)` de la tabla.
 *
 * Ver docs/CALIDAD-NO-CONFORMIDADES.md.
 */

/**
 * De dónde salió.
 *
 * `interna` la detecta el laboratorio midiendo y **siempre tiene muestra**: es
 * lo que la hace medible. `externa` es la queja de un cliente —el material ya
 * se fue, no hay muestra— y la ancla la carga.
 */
export type OrigenDeNoConformidad = "interna" | "externa";

export type EstadoDeNoConformidad = "abierta" | "cerrada";

export interface NoConformidad {
  id: string;
  numero: number;
  origen: OrigenDeNoConformidad;

  /** Obligatoria en `interna`, null en `externa`. */
  muestra_id: string | null;
  /** Lo único que se cruza. Se copia de la muestra en la interna. */
  producto_id: string | null;

  /**
   * Los tres de la queja. **Texto que escribe laboratorio, sin cruzar con
   * nada**: Despacho dejó de cargarse el 01/10/2026, el remito está en 1 de
   * 1.998 órdenes y su cliente tiene 487 formas para unos cien clientes.
   */
  cliente: string | null;
  remito: string | null;
  fecha_carga: string | null;

  descripcion: string;
  /** El día del hecho, no el de la carga. */
  detectada_el: string;

  /** La intervención. Se escribe al abrir o después. */
  que_se_hizo: string | null;
  /** Que alguien le contestó al cliente. El SdG no manda ese correo. */
  respondida_el: string | null;

  estado: EstadoDeNoConformidad;
  cerrada_el: string | null;
  cerrada_por: string | null;

  cargada_por: string | null;
  cargada_en: string;
  actualizada_por: string | null;
  actualizada_en: string | null;
}
