/**
 * Lo que la ruta de corregir un ensayo le dice a la persona cuando un guardado falla
 * a medias **y además no se pudo devolver todo a como estaba**.
 *
 * Vive acá y no en la ruta porque el texto tiene que decir **lo que de verdad pasó**
 * —qué campos cambiaron, qué se pudo devolver y qué no— y esa cuenta se prueba. Un
 * texto que afirma de más («cambió la fecha», «los porcentajes son falsos») cuando
 * no es cierto enseña a no leerlo la vez que sí importaba.
 *
 * El caso base —se devolvió todo— no pasa por acá: ahí la ruta dice «No se cambió
 * nada».
 */

export interface EncabezadoDelEnsayo {
  molino: string;
  fecha: string;
  muestra_inicial_g: number | string;
  observaciones: string | null;
}

/** Los campos del encabezado que cambiaron de valor, con el nombre con que los lee una persona. */
export function camposQueCambiaron(antes: EncabezadoDelEnsayo, despues: EncabezadoDelEnsayo): string[] {
  const cambios: string[] = [];
  if (antes.molino !== despues.molino) cambios.push("molino");
  if (antes.fecha !== despues.fecha) cambios.push("fecha");
  // Un `numeric` puede llegar como texto: se compara como número.
  if (Number(antes.muestra_inicial_g) !== Number(despues.muestra_inicial_g)) cambios.push("muestra inicial");
  if ((antes.observaciones ?? "") !== (despues.observaciones ?? "")) cambios.push("observaciones");
  return cambios;
}

export interface LoQueSalioMal {
  /** Los campos del encabezado que **cambiaron de valor** (`camposQueCambiaron`). */
  cambios: string[];
  /** Si el encabezado se pudo devolver a como estaba. Irrelevante si no cambió nada. */
  encabezadoDevuelto: boolean;
  /** Si los doce pesos se pudieron devolver a como estaban. */
  pesosDevueltos: boolean;
  /** Lo que dijo la base al guardar los pesos, sin traducir. */
  errorDeLosPesos: string;
  errorAlDevolverElEncabezado: string | null;
  errorAlDevolverLosPesos: string | null;
}

/**
 * El texto de un ensayo que quedó a medias. **Dice sólo lo que se sabe:**
 *
 *  - El encabezado queda **en duda** si no se pudo devolver y algún campo cambió. No
 *    se afirma que quedó cambiado: un error al devolverlo **no prueba** que el
 *    `update` no se haya confirmado, que es el mismo razonamiento por el que la ruta
 *    devuelve siempre las dos mitades. Afirmarlo de los pesos y no del encabezado era
 *    aplicar la regla a una sola de las dos.
 *  - Los pesos quedan en duda si no se pudieron devolver, por lo mismo: pueden ser
 *    los nuevos o los de antes.
 *  - «Los porcentajes pueden ser falsos» se dice sólo si la muestra inicial cambió.
 *    Con las dos mitades en duda ya no hay ningún caso donde la falsedad sea segura.
 *  - **«Inconsistente» se reserva para cuando los números pueden no cerrar**, o sea
 *    cuando la muestra inicial —el divisor de los doce porcentajes— pudo quedar de
 *    una tanda y los pesos de la otra. Si lo único en duda es el texto de
 *    `observaciones`, los doce porcentajes están bien y decir «inconsistente» afirma
 *    de más; eso es un guardado a medias y nada más.
 */
export function textoDeLoInconsistente(s: LoQueSalioMal): string {
  const muestraCambio = s.cambios.includes("muestra inicial");
  const encabezadoEnDuda = s.cambios.length > 0 && !s.encabezadoDevuelto;
  // Los porcentajes son gramos sobre la muestra inicial: sólo pueden salir mal si esa
  // muestra pudo quedar de una tanda y los pesos de la otra.
  const numerosEnDuda = muestraCambio && (encabezadoEnDuda || !s.pesosDevueltos);
  const partes: string[] = [
    numerosEnDuda ? "El ensayo quedó inconsistente." : "Este ensayo quedó a medias.",
  ];

  // **Lo que se sabe es que el `upsert` contestó un error, no que no se haya guardado.**
  // «No se pudieron guardar los doce pesos» afirmaba lo segundo, y dos frases después el
  // mismo texto decía que pueden ser los nuevos: las dos no pueden ser ciertas.
  partes.push(`El guardado de los doce pesos falló (${s.errorDeLosPesos}).`);

  if (encabezadoEnDuda) {
    partes.push(
      `No se pudo devolver el encabezado a como estaba` +
        (s.errorAlDevolverElEncabezado ? ` (${s.errorAlDevolverElEncabezado})` : "") +
        `: ${s.cambios.join(", ")} ` +
        (s.cambios.length === 1
          ? `puede tener el valor nuevo o el de antes`
          : `pueden tener los valores nuevos o los de antes`) +
        `, según si la vuelta atrás llegó a confirmarse.`
    );
  }
  if (!s.pesosDevueltos) {
    // «Tampoco» necesita una negativa antes sobre otra devolución. Sin la del
    // encabezado queda colgado, nombrando algo que el texto nunca dijo.
    partes.push(
      (encabezadoEnDuda ? `Tampoco se pudieron` : `Y no se pudieron`) +
        ` devolver los pesos anteriores` +
        (s.errorAlDevolverLosPesos ? ` (${s.errorAlDevolverLosPesos})` : "") +
        `: pueden ser los nuevos o los de antes, según si el guardado llegó a confirmarse.`
    );
  }

  if (muestraCambio) {
    partes.push(`Los porcentajes de este ensayo, calculados sobre la muestra inicial, pueden ser falsos.`);
  }

  // El botón **no está a la vista** mientras se lee esto: la franja «a medias» no lo
  // dibuja. Mandar a no apretar algo que no se ve deja a la persona buscándolo; lo
  // peligroso es que vuelve al recargar, cuando la marca de este ensayo ya no se
  // distingue de la de cualquier otro pendiente.
  //
  // **Y «vuelve» va condicionado, porque depende de la marca.** Tras recargar, la franja
  // sale entera de `sheets_pendiente`: con la marca puesta vuelve como «pendiente» y con
  // su botón, y sin ella no vuelve nada —la franja sale `null` y la pantalla no dice una
  // palabra de este ensayo—. Que la marca entre no está garantizado y es justo lo que la
  // ruta agrega **al final de este texto** (`anotarLaPlanilla`), así que acá se nombra
  // ese agregado en vez de prometer una recuperación que en ese caso no existe: ahí la
  // única memoria de cuál ensayo es la persona que está leyendo esto.
  partes.push(
    `Corregilo de nuevo desde «Corregir» y volvé a guardarlo con sus pesos. Hasta que lo hagas no uses ` +
      `«Probar de nuevo» —ahora no aparece, y vuelve al recargar la página si este ensayo quedó ` +
      `marcado—, porque redibuja la planilla entera y publicaría este ensayo tal como está. Y si acá ` +
      `abajo dice que no se pudo anotar que quedó pendiente, al recargar la pantalla no va a decir nada ` +
      `de este ensayo: anotá cuál es antes de irte.`
  );
  return partes.join(" ");
}
