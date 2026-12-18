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
import { nombreDelMolino } from "@/lib/produccion/molinos/formato";
import { fechaLegible } from "./consultas";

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
  /**
   * Cómo se llamaba el ensayo antes del guardado. Molino y fecha son su clave y es
   * como lo busca una persona en la pantalla; la ruta los tiene leídos dos líneas
   * antes —se los pasa a `camposQueCambiaron`—, así que pedirle a alguien que los
   * anote era pedirle un dato que el servidor estaba sosteniendo.
   */
  antes: { molino: string; fecha: string };
  /** Cómo quedaría si el `update` del encabezado se hubiera confirmado. */
  despues: { molino: string; fecha: string };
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
  // **«Vuelve si este ensayo quedó marcado» era suficiente y no necesaria, y por eso ya
  // no se dice así.** Tras recargar, la franja sale entera de `sheets_pendiente` y le
  // alcanza **cualquier** ensayo marcado: con otro pendiente —el caso normal, el que
  // esta pantalla entera existe para atender— el botón vuelve aunque la marca de éste no
  // haya entrado. Quien leyera el condicional y después viera el botón concluiría que
  // entró, justo antes de saltearse la frase que le dice cuál era el ensayo.
  partes.push(
    `Corregilo de nuevo desde «Corregir» y volvé a guardarlo con sus pesos: es ${comoSeLlama(s)}. ` +
      `Hasta que lo hagas no uses «Probar de nuevo» —ahora no aparece, y vuelve al recargar en cuanto ` +
      `haya cualquier ensayo marcado, que puede ser otro: verlo no quiere decir que éste haya quedado ` +
      `anotado—, porque redibuja la planilla entera y publicaría este ensayo tal como está.`
  );
  // **Y si la marca no entró, el nombre de arriba es lo único que queda.** Que entre no
  // está garantizado, y la ruta lo cuenta pegando una frase al final de este texto
  // (`anotarLaPlanilla`). Acá no se cita esa frase: son **dos**, según si el `update`
  // falló o si no quedó ningún ensayo donde anotar, y la anterior nombraba una sola —la
  // otra significa lo mismo y no contenía las palabras que esta frase mandaba buscar—.
  partes.push(
    `Si acá abajo se dice que no quedó anotado que la planilla está desactualizada, al recargar la ` +
      `pantalla no va a decir nada de este ensayo y el nombre de arriba es lo único que queda de cuál es.`
  );
  return partes.join(" ");
}

/**
 * Cómo nombrar el ensayo que quedó a medias, que es lo que la pantalla no va a poder
 * decir después.
 *
 * **Cuando la clave misma quedó en duda se imprimen las dos.** Si lo que cambió fue el
 * molino o la fecha y el encabezado no se pudo devolver, este mismo texto dice dos
 * frases antes que esos campos «pueden tener el valor nuevo o el de antes»: nombrar uno
 * solo sería contradecirlo, y no nombrar ninguno sería lo de antes —pedirle a la persona
 * que anote un dato que la pantalla acaba de declarar que no sabe—. Las dos claves son
 * dos lugares donde mirar, que es poco y es cierto.
 *
 * **La cláusula del final nombra los campos que de verdad cambiaron y no los dos
 * siempre.** La clave son dos campos pero se corrige uno solo casi siempre, y decir
 * «el molino y la fecha» de una corrección de fecha afirma de más —el molino es el
 * mismo en las dos claves impresas— **y se contradice con la frase de dos antes**, que
 * ahí dice «: fecha puede tener el valor nuevo o el de antes». Las dos claves que se
 * imprimen siguen siendo las correctas: lo que se angosta es la explicación.
 */
function comoSeLlama(s: LoQueSalioMal): string {
  const nombre = (k: { molino: string; fecha: string }) =>
    `${nombreDelMolino(k.molino)} del ${fechaLegible(k.fecha)}`;
  const deLaClaveEnDuda = [
    s.antes.molino !== s.despues.molino ? "el molino" : null,
    s.antes.fecha !== s.despues.fecha ? "la fecha" : null,
  ].filter((c): c is string => c !== null);
  if (deLaClaveEnDuda.length > 0 && !s.encabezadoDevuelto) {
    return (
      `el de ${nombre(s.antes)} o el de ${nombre(s.despues)} —${deLaClaveEnDuda.join(" y ")} ` +
      `${deLaClaveEnDuda.length === 1 ? "es" : "son"} de lo que quedó ` +
      `en duda, así que puede figurar con cualquiera de las dos—`
    );
  }
  // Sin cambio de clave, o con el encabezado devuelto, la clave es la de antes.
  return `el de ${nombre(s.antes)}`;
}
