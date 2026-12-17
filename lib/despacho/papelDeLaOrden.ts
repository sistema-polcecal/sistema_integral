/**
 * Las dos decisiones de traer el papel de la orden de una recepción.
 *
 * Spec: docs/superpowers/specs/2026-12-01-despacho-ver-y-bajar-la-orden-design.md
 *
 * Viven acá y no adentro de la pantalla por lo de siempre en este repo: las
 * pantallas no tienen tests —`vitest` corre con `environment: "node"` y no hay
 * un solo `.test.tsx`—, así que lo que decide algo se saca a `lib/` para poder
 * probarlo. Las dos de abajo salieron de una revisión, y las dos tenían la
 * misma forma: el caso raro terminaba pareciéndose al normal.
 */

/** Qué se le pidió al botón. */
export type QueSePidio = "ver" | "bajar";

/**
 * Cuál de los dos papeles de una recepción.
 *
 * La `orden` es el PDF de la orden de compra y el `recibo` es el recibo de
 * entrega del remito de entrada. Son dos documentos distintos de Odoo que se
 * bajan desde la misma fila.
 */
export type QuePapel = "orden" | "recibo";

/** Lo único que nos importa de una ventana abierta: si sigue ahí. */
export interface Ventana {
  closed: boolean;
}

/**
 * Cuál botón de cuál fila está trabajando.
 *
 * **El documento es parte de la clave y no un dato de adorno.** La orden y el
 * recibo de entrega se bajan los dos con `que: "bajar"` desde la misma
 * recepción, así que sin él los dos botones son el mismo para `sigueSiendoMio`.
 */
export interface PdfEnCurso {
  id: string;
  que: QueSePidio;
  doc: QuePapel;
}

export interface DestinoDelPdf {
  /** `pestana` lo muestra; `descargar` lo guarda como archivo. */
  accion: "pestana" | "descargar";
  /** Qué hay que decirle a quien apretó, o null si no hay nada que explicar. */
  aviso: string | null;
}

/**
 * Qué hacer con el PDF cuando llega, y qué avisar.
 *
 * **Descargar no es el plan B silencioso de «ver».** La pestaña se abre en el
 * clic, antes del `await`, justamente para que el bloqueador no la frene; pero
 * si igual la frena —Chrome en Android con pop-ups bloqueados, Firefox
 * estricto, una extensión— o si quien esperó los ocho segundos de pantalla en
 * blanco la cerró, el archivo igual llegó y tirarlo sería peor. Entonces se
 * descarga **y se dice**, porque un «Ver orden» que deja el PDF en la carpeta
 * de Descargas sin avisar es, con un camión esperando, un archivo que hay que
 * ir a buscar sin saber que está.
 */
export function destinoDelPdf(que: QueSePidio, pestana: Ventana | null): DestinoDelPdf {
  if (que === "bajar") return { accion: "descargar", aviso: null };

  if (!pestana) {
    return {
      accion: "descargar",
      aviso: "El navegador bloqueó la pestaña, así que la orden se descargó en vez de abrirse.",
    };
  }

  if (pestana.closed) {
    return {
      accion: "descargar",
      aviso: "La pestaña se cerró antes de que el PDF estuviera listo, así que la orden se descargó.",
    };
  }

  return { accion: "pestana", aviso: null };
}

/**
 * Si el «Generando…» que está puesto es el que yo puse.
 *
 * El estado es uno solo para toda la pantalla, y sin esto el primero que
 * termina apaga el cartel del que todavía está corriendo: se aprietan dos
 * filas, la primera vuelve a los ocho segundos y la segunda queda diciendo
 * «Descargar» con su pedido en vuelo. Quien mira lee «no pasó nada» y aprieta
 * de nuevo — otro render de ocho segundos en el Odoo del grupo, disparado por
 * un botón que alcanza con permiso de lectura.
 *
 * Lo mismo pasa entre los dos botones de descarga de **una sola** fila, que es
 * por lo que la comparación mira también el documento: la orden y el recibo
 * comparten fila y comparten `que`.
 */
export function sigueSiendoMio(actual: PdfEnCurso | null, mio: PdfEnCurso): boolean {
  return (
    actual !== null && actual.id === mio.id && actual.que === mio.que && actual.doc === mio.doc
  );
}
