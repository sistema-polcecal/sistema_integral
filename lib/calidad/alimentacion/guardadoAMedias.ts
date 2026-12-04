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
 * El texto de un ensayo que quedó inconsistente. **Dice sólo lo que se sabe:**
 *
 *  - El encabezado queda cambiado si no se pudo devolver y algún campo cambió.
 *  - Los pesos quedan en duda si no se pudieron devolver: el `upsert` pudo haberse
 *    confirmado aunque la respuesta se perdiera, así que pueden ser los nuevos o los
 *    de antes.
 *  - «Los porcentajes son falsos» sólo se afirma cuando es seguro: la muestra inicial
 *    nueva con los pesos viejos. Si la muestra no cambió, no hay falsedad que afirmar.
 */
export function textoDeLoInconsistente(s: LoQueSalioMal): string {
  const muestraCambio = s.cambios.includes("muestra inicial");
  const encabezadoQuedoCambiado = s.cambios.length > 0 && !s.encabezadoDevuelto;
  const partes: string[] = ["El ensayo quedó inconsistente."];

  partes.push(`No se pudieron guardar los doce pesos (${s.errorDeLosPesos}).`);

  if (encabezadoQuedoCambiado) {
    partes.push(
      `Quedaron cambiados: ${s.cambios.join(", ")}, y no se pudo devolver lo anterior` +
        (s.errorAlDevolverElEncabezado ? ` (${s.errorAlDevolverElEncabezado})` : "") +
        `.`
    );
  }
  if (!s.pesosDevueltos) {
    partes.push(
      `Tampoco se pudieron devolver los pesos anteriores` +
        (s.errorAlDevolverLosPesos ? ` (${s.errorAlDevolverLosPesos})` : "") +
        `: pueden ser los nuevos o los de antes, según si el guardado llegó a confirmarse.`
    );
  }

  if (muestraCambio) {
    // Falso con certeza sólo si la muestra nueva sigue y los pesos son los viejos.
    const seguro = encabezadoQuedoCambiado && s.pesosDevueltos;
    partes.push(
      seguro
        ? `Los porcentajes de este ensayo, calculados sobre la muestra inicial, son falsos.`
        : `Los porcentajes de este ensayo, calculados sobre la muestra inicial, pueden ser falsos.`
    );
  }

  partes.push(
    `Corregilo de nuevo desde «Corregir» y volvé a guardarlo con sus pesos; no uses «Probar de nuevo», ` +
      `que publicaría este ensayo tal como está.`
  );
  return partes.join(" ");
}
