/**
 * Redibujar la planilla de alimentación con lo que tiene el sistema.
 *
 * Es la única parte del módulo que toca la red y la única que puede destruir
 * algo. Todo lo que **decide** —dónde está cada cosa en la planilla, qué número
 * va en cada celda— vive en `leer.ts` y `dibujar.ts`, que son puros y tienen sus
 * tests; acá se los enhebra y se manda el resultado a una planilla **de
 * producción**, la que mira gerencia. No hay deshacer, así que el orden de los
 * pasos no es prolijidad: cada uno está donde está para que lo que se pierda sea
 * nada.
 *
 * ── EL ORDEN, Y POR QUÉ CADA PASO ESTÁ DONDE ESTÁ ───────────────────────────
 *
 * 1. **Se lee la pestaña entera, por su nombre pelado y sin rango.** Una
 *    pestaña sin `!A1:…` devuelve todas las celdas con datos. Un rango acotado
 *    corta el borde derecho **sin avisar**: las columnas de más allá
 *    sencillamente no llegan, así que la fila de fechas parece terminar ahí y
 *    `leerElLayout` devuelve un bloque truncado con cara de sano — y redibujar
 *    sobre eso pisa ensayos de verdad que el freno nunca vio.
 *    Se lee **con formato**, que es el modo por omisión y contra el que está
 *    escrito el lector: `numeroDeCelda` espera el `1.234,5` de es-AR y
 *    `fechaDeSheets`, el `8/7/2026` d/m. `leerValores` ofrece `sinFormato`, que
 *    traería seriales y números crudos y sería inmune al locale; no se usa
 *    porque **todo lo medido de esta planilla salió del modo con formato** —el
 *    relevamiento del 02/12/2026 y el ensayo en seco del 03/12— y cambiarlo
 *    mueve de una vez la forma de todas las celdas que el lector interpreta.
 *    El riesgo asumido, dicho: si alguien le cambia el locale a la planilla,
 *    las fechas pasarían a leerse m/d y los números con el punto y la coma al
 *    revés, los dos en silencio.
 * 2. **Una planilla que está recalculando no se lee ni se escribe.** Devuelve
 *    `Cargando…` en unas celdas y vacías las demás, que es indistinguible de
 *    una planilla sin datos; en este repo eso puso una OT nueva encima de la
 *    fila 623, con la cuenta bien hecha sobre datos que no eran datos. La
 *    comprobación no se repite acá: la hace `leerValores`, que tira
 *    `errorDeCalculo` antes de devolver nada, y su texto es el que sale por el
 *    `catch` de la lectura. Llamar a `estaCalculando` de nuevo sobre una grilla
 *    que ya pasó por ahí sería una rama que no puede ser verdadera, o sea una
 *    defensa de mentira.
 * 3. **El freno**: las fechas que la planilla tiene y el sistema no son las que
 *    una redibujada borraría. Si hay alguna, no se escribe nada y se las nombra.
 * 4. Recién entonces se dibuja, se asegura que la pestaña tenga las columnas
 *    que se van a escribir —Google rechaza el `batchUpdate` **entero** si una
 *    celda cae fuera de la grilla— y se escribe rectángulo por rectángulo.
 * 5. **Un fallo de Google vuelve con su texto sin traducir.** Un diagnóstico
 *    que no se distingue de otro no es un diagnóstico: eso costó una tarde
 *    entera en este repo.
 *
 * ── UN FALLO SE CURA SOLO; UNA NEGATIVA DEL FRENO, NO ───────────────────────
 *
 * Lo que se escribe es el **dibujo completo**: los dos bloques enteros, sus dos
 * resúmenes y la tablita, nunca un delta. Así que una escritura que falla a la
 * mitad no deja un estado que haya que reparar a mano — la próxima que salga
 * bien vuelve a escribir todo, incluido lo que la anterior dejó por la mitad. Es
 * la estrategia `cola` del registro de `scripts/revisar-exportaciones.mjs`: lo
 * que no llegó queda marcado en `calidad_alimentacion_ensayos.sheets_pendiente`
 * —lo anota la ruta, que es la que tiene la fila delante— y el reintento no
 * necesita saber qué falló.
 *
 * **La negativa del freno es lo contrario y por eso se devuelve distinta.** No
 * se cura reintentando: mientras la planilla tenga una fecha que el sistema no
 * tiene, todas las corridas van a negarse igual. Lo destraba una persona, de una
 * de dos maneras —importando esos ensayos al sistema o sacándolos de la
 * planilla—, y por eso el mensaje dice eso y no «volvé a intentar». Un cartel
 * que invita a reintentar donde reintentar no sirve enseña a apretar sin leer, y
 * lo que hay del otro lado de este freno es el borrado de un ensayo que nadie
 * cargó en ningún otro lado.
 *
 * ── LA PRIMERA REDIBUJADA MUEVE COSAS, Y ESTÁ BIEN ──────────────────────────
 *
 * Los dos resúmenes de la planilla están hoy en columnas distintas —el de
 * Filler 1 en la 31 (`AF`) y el de Filler 2 en la 29 (`AD`), porque cada uno se
 * corrió solo con los ensayos que le fueron entrando—. La regla nueva los
 * alinea: los dos arrancan en la misma columna, calculada sobre el bloque más
 * largo. Medido contra la planilla real el 03/12/2026 —15 ensayos de Filler 1 y
 * 14 de Filler 2—, **la primera corrida mueve los dos resúmenes a la 33
 * (`AH`)**; la tablita de los seis números cae justo donde ya está (la 39,
 * `AN`), que es casualidad de este tamaño y no algo que vaya a repetirse. Lo que
 * cada resumen deja vacío lo tapa el cuerpo de su bloque, que se rellena con
 * blancos hasta ahí. Eso es lo esperado y no una señal de que algo salió mal:
 * quien la corra la primera vez no tiene que frenarla por la mitad, que es el
 * único modo de dejar la planilla en un estado que ninguna de las dos reglas
 * describe.
 */
import { hayCredencialesGoogle } from "@/lib/core/google";
import { letraDeColumna } from "@/lib/core/columnaDeSheets";
import { asegurarColumnas, escribirBloque, leerValores } from "@/lib/core/sheets";
import { dibujarLaPlanilla } from "./dibujar";
import { leerElLayout, loQueLaPlanillaTieneDeMas } from "./leer";
import type { Ensayo, Molino } from "../tipos";

/**
 * La planilla, leída en cada llamada y no al importar el módulo: un script que
 * carga el `.env.local` después del import se quedaría con la de antes.
 */
const planillaDeAlimentacion = (): string => process.env.GOOGLE_SHEETS_ALIMENTACION_ID ?? "";

/**
 * La pestaña, que es una constante y no una variable de entorno: el libro tiene
 * una sola hoja de datos y todo este módulo está escrito contra su forma. Una
 * variable prometería que apuntarla a otra pestaña funciona.
 */
const PESTANA = "Granulometrías alimentación";

export type ResultadoDeLaRedibujada =
  | { ok: true }
  | {
      ok: false;
      error: string;
      /** Sólo cuando el que se negó fue el freno: las que se perderían. */
      fechasQueSobran?: { molino: Molino; fecha: string }[];
    };

/** Lo que dijo Google —o quien haya fallado—, sin traducir. */
const texto = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Escribe en la planilla los dos bloques, sus resúmenes y la tablita, a partir
 * de los ensayos que tiene el sistema.
 *
 * `confirmarEncogimiento` levanta el freno del paso 3, y es lo único de esta
 * función que destruye algo a propósito: con él, las fechas que la planilla
 * tiene y el sistema no se borran. Va sólo donde una persona haya visto la lista
 * que devuelve la negativa.
 */
export async function redibujarLaPlanilla(
  ensayos: Ensayo[],
  opciones: { confirmarEncogimiento?: boolean } = {}
): Promise<ResultadoDeLaRedibujada> {
  const planilla = planillaDeAlimentacion();
  if (!planilla || !hayCredencialesGoogle()) {
    // Sin esto el pedido sale igual y Google contesta un 404 sobre una URL con
    // el id vacío: el motivo de verdad no aparece en ningún lado.
    const falta = !planilla ? "GOOGLE_SHEETS_ALIMENTACION_ID" : "GOOGLE_SERVICE_ACCOUNT_JSON";
    return { ok: false, error: `No se redibujó la planilla de alimentación: falta ${falta}.` };
  }

  let grilla: string[][];
  try {
    grilla = await leerValores(planilla, PESTANA);
  } catch (e) {
    return {
      ok: false,
      error: `No se pudo leer la pestaña «${PESTANA}», así que no se escribió nada. ${texto(e)}`,
    };
  }

  // El `problema` del lector ya nombra el molino y la columna; se le antepone de
  // qué pestaña habla, que es lo único que él no puede saber. Quien se tope con
  // esto tiene sólo este texto para encontrar la celda.
  const layout = leerElLayout(grilla);
  if ("problema" in layout) {
    return {
      ok: false,
      error: `No se redibujó la pestaña «${PESTANA}» porque no se pudo ubicar lo que ya tiene. ${layout.problema}`,
    };
  }

  const sobran = loQueLaPlanillaTieneDeMas(layout.bloques, ensayos);
  if (sobran.length > 0 && !opciones.confirmarEncogimiento) {
    return {
      ok: false,
      fechasQueSobran: sobran,
      error:
        `La planilla tiene ensayos que el sistema no, y redibujarla los borraría: ` +
        `${sobran.map((f) => `${f.molino} ${f.fecha}`).join(", ")}. No se escribió nada. ` +
        `Hay que cargarlos en el sistema o sacarlos de la planilla —volver a intentar ` +
        `tal cual está no lo arregla nunca—.`,
    };
  }

  // `tablita` va sí o sí: es cómo el dibujo sabe dónde estaba la tablita vieja
  // para blanquearla. Sin ella sobreviviría una copia de los seis números a la
  // izquierda de la nueva, y `leerLosSeisDeLaPlanilla` —que la busca por su
  // rótulo, en la columna que esté— leería la vieja.
  const rectangulos = dibujarLaPlanilla(ensayos, layout.bloques, layout.tablita);
  if (rectangulos.length === 0) {
    return {
      ok: false,
      error:
        `No hay ningún ensayo en el sistema para dibujar, así que la planilla quedó como ` +
        `estaba: escribirla vacía borraría lo que todavía tiene.`,
    };
  }

  // Una celda fuera de la grilla hace que Google rechace la escritura **entera**
  // y no la celda que sobra. Las columnas van en base 0, así que la cantidad que
  // hace falta es la última más uno.
  const columnas = Math.max(
    ...rectangulos.map((r) => r.columnaInicial + Math.max(...r.filas.map((f) => f.length)))
  );
  try {
    await asegurarColumnas(planilla, PESTANA, columnas);
  } catch (e) {
    return {
      ok: false,
      error:
        `No se pudo llevar la pestaña «${PESTANA}» a ${columnas} columnas, que son las que ` +
        `hace falta escribir. No se escribió nada. ${texto(e)}`,
    };
  }

  for (const [i, rectangulo] of rectangulos.entries()) {
    try {
      await escribirBloque(
        planilla,
        PESTANA,
        rectangulo.columnaInicial,
        rectangulo.filaInicial,
        rectangulo.filas
      );
    } catch (e) {
      // Decir en cuál se cortó es lo que separa «no se escribió nada» de «quedó
      // a medias»: son dos estados distintos de la planilla y el segundo se ve
      // raro hasta la próxima redibujada, que lo arregla sola.
      const celda = `${letraDeColumna(rectangulo.columnaInicial)}${rectangulo.filaInicial}`;
      return {
        ok: false,
        error:
          `La planilla quedó a medio redibujar: de ${rectangulos.length} bloques falló el ` +
          `${i + 1}, el que arranca en ${celda}. La próxima redibujada que salga bien la deja ` +
          `completa. ${texto(e)}`,
      };
    }
  }

  return { ok: true };
}
