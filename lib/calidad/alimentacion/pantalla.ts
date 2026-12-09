/**
 * Las decisiones de las pantallas de alimentación, como funciones puras: lo que
 * se escribe en cada renglón, cómo se arma la tabla de un molino, lo que manda
 * el formulario y qué dice la franja sobre la planilla.
 *
 * Vive acá y no en los componentes por la estrategia de siempre de este repo: la
 * pantalla dibuja y lo que decide se prueba.
 *
 * Los números no se comparan con nada y no se pintan según un umbral: gerencia
 * los lee para ver si la mezcla está bien, y lo dijo así —«no se comparan con
 * nada, solo preciso los números»—. Por eso acá no hay límites ni alertas.
 */
import { numeroTipeado } from "../ensayos/cuerpoDeLaMuestra";
import { nombreDelMolino } from "@/lib/produccion/molinos/formato";
import { fechaLegible, type EnsayoDeLaBase, type EstadoDeLaPlanilla } from "./consultas";
import { losSeis, promedioPonderado, promedioSimple } from "./promedios";
import { repartoDe } from "./reparto";
import { TAMICES } from "./tamices";
import type { Balde, Molino, Reparto } from "./tipos";

export const MOLINOS: readonly Molino[] = ["Filler 1", "Filler 2"];

/** Cuántos decimales llevan los porcentajes, en los dos molinos. */
const DECIMALES = 2;

/** Un porcentaje como lo lee una persona. Un tamiz que nadie pesó es un guión: no es un cero. */
export function porcentajeLegible(n: number | null): string {
  if (n === null) return "—";
  return n.toLocaleString("es-AR", { minimumFractionDigits: DECIMALES, maximumFractionDigits: DECIMALES });
}

/**
 * Los tres renglones de la tablita de los seis, con **los tamices nombrados**:
 * sin eso «Arena» no dice si incluye el pasante ni dónde corta «Piedra».
 * Un test los ata a lo que `TAMICES` pone en cada balde.
 */
export const RENGLONES_DE_LOS_SEIS: readonly { balde: Balde; rotulo: string }[] = [
  { balde: "piedra", rotulo: 'Piedra (1/2" y arriba)' },
  { balde: "binder", rotulo: 'Binder (3/8")' },
  { balde: "arena", rotulo: "Arena (#4 y más fino)" },
];

export type LosSeis = ReturnType<typeof losSeis>;

export function losSeisPorMolino(ensayos: EnsayoDeLaBase[]): Record<Molino, LosSeis> {
  return {
    "Filler 1": losSeis(ensayos.filter((e) => e.molino === "Filler 1")),
    "Filler 2": losSeis(ensayos.filter((e) => e.molino === "Filler 2")),
  };
}

export interface TablaDeUnMolino {
  columnas: { id: string; fecha: string; muestra_inicial_g: number; problema?: string }[];
  /** Una por tamiz, de la abertura mayor a la menor. */
  filas: {
    rotulo: string;
    balde: Balde;
    porEnsayo: (number | null)[];
    simple: number | null;
    ponderado: number | null;
  }[];
  /** Lo que pasó el último tamiz, que no se pesa. */
  pasante: { porEnsayo: number[]; simple: number | null; ponderado: number | null };
}

/** La tabla de un molino: una columna por ensayo, los dos promedios al final. */
export function tablaDeUnMolino(ensayos: EnsayoDeLaBase[]): TablaDeUnMolino {
  const repartos: Reparto[] = ensayos.map(repartoDe);
  const simple = promedioSimple(ensayos);
  const ponderado = promedioPonderado(ensayos);

  // El pasante de los promedios es lo que falta para cien de lo que se mide, igual
  // que en cada ensayo. Con cero ensayos no hay nada que promediar.
  const faltaParaCien = (p: { porcentaje: number | null }[]) =>
    ensayos.length === 0 ? null : 100 - p.reduce((a, x) => a + (x.porcentaje ?? 0), 0);

  return {
    columnas: ensayos.map((e, i) => ({
      id: e.id,
      fecha: e.fecha,
      muestra_inicial_g: e.muestra_inicial_g,
      problema: repartos[i].problema,
    })),
    filas: TAMICES.map((t, i) => ({
      rotulo: t.rotulo,
      balde: t.balde,
      porEnsayo: repartos.map((r) => r.porTamiz[i].porcentaje),
      simple: simple[i].porcentaje,
      ponderado: ponderado[i].porcentaje,
    })),
    pasante: {
      porEnsayo: repartos.map((r) => r.pasante),
      simple: faltaParaCien(simple),
      ponderado: faltaParaCien(ponderado),
    },
  };
}

/**
 * De dónde salen los seis números: cuántos de los ensayos que cada molino promedia
 * tienen algo para revisar. `null` si no hay ninguno.
 *
 * **Existe porque los seis no pueden mostrarlo solos, y eso es aritmética.** La
 * arena sale como complemento a cien, así que los tres de un molino **suman cien
 * siempre**: no pueden delatar un ensayo que devolvió más gramos de los que se le
 * dieron. Ojo, que eso NO quiere decir que un ensayo así los deje casi quietos: que
 * la suma no cambie no es que cada número no se mueva. Medido el 09/12/2026 sacando
 * de a uno contra la planilla viva (16 ensayos de Filler 1, 15 de Filler 2), el de
 * Filler 1 del 23/09 (pasante −7,95 %) mueve los tres números del molino 0,97 / 0,02
 * / 0,96 puntos y el de Filler 2 del 17/11 (pasante −0,30 %) los mueve 1,18 / 0,71 /
 * 0,47: un punto es justo lo que alguien actuaría. La tabla de cada molino sí lo
 * señala, columna por columna; la única superficie que mira gerencia era la única
 * incapaz de decirlo.
 *
 * **Es procedencia y no un límite.** No hay umbral, no hay color y no hay alerta:
 * se pidió explícitamente que los seis no se comparen con nada. Lo que se cuenta es
 * el `problema` que `repartoDe` ya calculó para la tabla, así que no hay una segunda
 * definición de «algo para revisar» que pueda desviarse de la que se dibuja abajo.
 */
export function loQueHayQueRevisarEnLosSeis(tablas: Record<Molino, TablaDeUnMolino>): string | null {
  const partes: string[] = [];
  for (const m of MOLINOS) {
    const columnas = tablas[m].columnas;
    const cuantos = columnas.filter((c) => c.problema).length;
    if (cuantos === 0) continue;
    partes.push(
      `${nombreDelMolino(m)}: ${cuantos} de ${columnas.length} ` +
        `${columnas.length === 1 ? "ensayo promediado" : "ensayos promediados"} ` +
        `${cuantos === 1 ? "tiene" : "tienen"} algo para revisar`
    );
  }
  if (partes.length === 0) return null;
  return `${partes.join(" · ")}. Cuál y por qué lo dice la tabla de cada molino, más abajo.`;
}

/**
 * El ensayo sobre el que actúan los botones de una columna, buscado **por el id que
 * la columna lleva**.
 *
 * No es una vuelta de más. La columna se dibuja desde `tabla.columnas` y hasta el
 * 09/12/2026 los botones se cableaban desde un segundo arreglo, filtrado aparte en
 * el componente, con el índice como único puente: dos listas que hoy coinciden
 * —`tablaDeUnMolino` mapea en orden y los dos filtros son el mismo— y que nada
 * obliga a coincidir. El día que se separaran no habría error ninguno: «Borrar» se
 * llevaría el ensayo de al lado del que dice el botón, y eso no se deshace.
 */
export function elEnsayoDeLaColumna(ensayos: EnsayoDeLaBase[], id: string): EnsayoDeLaBase | undefined {
  return ensayos.find((e) => e.id === id);
}

/** Lo que se tipea en el formulario: todo texto, como en cualquier input. */
export interface ValoresDelEnsayo {
  molino: string;
  fecha: string;
  muestra_inicial_g: string;
  observaciones: string;
  /** Doce, en el orden de `TAMICES`. Vacío es «no se pesó». */
  retenidos: string[];
}

export function valoresVacios(hoy: string): ValoresDelEnsayo {
  return {
    molino: "",
    fecha: hoy,
    muestra_inicial_g: "",
    observaciones: "",
    retenidos: TAMICES.map(() => ""),
  };
}

export function valoresDeUnEnsayo(e: EnsayoDeLaBase): ValoresDelEnsayo {
  return {
    molino: e.molino,
    fecha: e.fecha,
    muestra_inicial_g: String(e.muestra_inicial_g),
    observaciones: e.observaciones ?? "",
    retenidos: TAMICES.map((t) => {
      const g = e.retenidos.find((r) => r.abertura_mm === t.abertura_mm)?.retenido_g ?? null;
      return g === null ? "" : String(g);
    }),
  };
}

/**
 * Lo que va al servidor. Los gramos viajan como el texto tipeado: es
 * `validarEnsayo` quien los lee, con la misma función que usa la vista previa,
 * y un vacío llega como vacío —nunca como cero—.
 */
export function cuerpoDelEnsayo(v: ValoresDelEnsayo) {
  return {
    molino: v.molino,
    fecha: v.fecha,
    muestra_inicial_g: v.muestra_inicial_g,
    observaciones: v.observaciones,
    retenidos: TAMICES.map((t, i) => ({ abertura_mm: t.abertura_mm, retenido_g: v.retenidos[i] ?? "" })),
  };
}

/**
 * Lo que daría este ensayo mientras se tipea, con las mismas cuentas del
 * servidor. `null` hasta que haya muestra inicial: sin ella no hay porcentaje.
 * Un campo que no se lee como número no se cuenta —ya lo va a decir el guardado—.
 */
export function vistaPrevia(v: ValoresDelEnsayo): { piedra: number; binder: number; arena: number; problema?: string } | null {
  const muestra = numeroTipeado(v.muestra_inicial_g);
  if (muestra === null || muestra <= 0) return null;
  const r = repartoDe({
    id: "",
    molino: "Filler 1",
    fecha: v.fecha,
    muestra_inicial_g: muestra,
    observaciones: null,
    retenidos: TAMICES.map((t, i) => {
      const g = numeroTipeado(v.retenidos[i]);
      return { abertura_mm: t.abertura_mm, retenido_g: g !== null && g >= 0 ? g : null };
    }),
  });
  return { piedra: r.piedra, binder: r.binder, arena: r.arena, problema: r.problema };
}

export interface FranjaDeLaPlanilla {
  /**
   *  - `freno`: la planilla tiene fechas de más y se negó a redibujarse. No se cura reintentando.
   *  - `fallo`: no se pudo escribir. Casi siempre es Google, pero acá cae también lo que
   *    nunca llegó a Google —la lectura de la base, un fallo de red del navegador—, así
   *    que el texto va tal cual y la pantalla no nombra al culpable.
   *  - `pendiente`: sólo se sabe lo que quedó anotado en la base: qué ensayos no coinciden.
   *  - `a-medias`: un guardado cambió el encabezado, no pudo guardar los pesos y la vuelta
   *    atrás de alguna de las dos mitades falló, así que no se sabe con cuál se quedó.
   *    Reintentar **publicaría** ese ensayo tal como está, así que no hay botón.
   */
  tipo: "freno" | "fallo" | "pendiente" | "a-medias";
  /** Los ensayos que el sistema tiene y la planilla no, según `sheets_pendiente`. */
  pendientes: { molino: Molino; fecha: string }[];
  /**
   * El texto largo de abajo. **Lo tienen las dos variantes que lo pueden tener, y las
   * dos lo dibujan**: en el `fallo` es lo que contestó Google —o quien haya fallado—
   * sin traducir, y en el `freno` es el texto que escribió este sistema para que lo
   * lea una persona, que es el **único** lugar donde está escrito qué hacer.
   *
   * Que estén los dos no es prolijidad. El `freno` del bloque que quedaría vacío trae
   * acá el aviso de **no borrar a mano** esas columnas —un bloque sin fechas no se
   * distingue de una planilla recalculando, así que desde entonces no se podría
   * redibujar nada ni cargar un ensayo de ningún molino—, y mientras esto se calculaba
   * y no se dibujaba, lo único que la persona leía era la línea genérica, que
   * recomendaba justo esa acción. `null` sólo en `pendiente` y en `a-medias`, que no
   * tienen de dónde sacarlo.
   */
  detalle: string | null;
  fechasQueSobran: { molino: Molino; fecha: string }[];
  puedeReintentar: boolean;
  /** La primera línea de la franja. */
  titulo: string;
  /** Lo que se sabe y lo que no, sin prometer una recuperación que sólo vale para uno de los casos. */
  explicacion: string;
  /**
   * Va debajo de la lista «Marcados:» en **todas** las variantes: los marcados no son
   * necesariamente los que están mal. `null` si no hay ninguno marcado.
   */
  avisoDeLosMarcados: string | null;
  /** Sólo en la sesión: lo último que hizo la persona, que tras recargar se pierde. */
  queSeHizo: string | null;
}

/** Lo que la pantalla recuerda de la última operación **de esta sesión**; recargar lo pierde. */
export type LoQueSeHizo =
  | { tipo: "borrado"; molino: Molino; fecha: string }
  | { tipo: "a-medias"; error: string };

const AVISO_DE_LOS_MARCADOS =
  "Los marcados pueden estar bien: la marca dice que el sistema y la planilla no coinciden, no cuál de los " +
  "dos está mal. Tras un borrado cae en los ensayos que le quedan al molino, o en los del otro molino si el " +
  "borrado lo dejó vacío.";

/**
 * Lo que hay que saber antes de apretar «Probar de nuevo», y va en **todas** las
 * variantes que dibujan ese botón.
 *
 * El botón redibuja la planilla **entera** y, si sale bien, apaga `sheets_pendiente`
 * de todos los ensayos: publica también el que un guardado dejó mezclado. Y tras
 * recargar ese ensayo **no se distingue** de uno que sólo espera a la planilla —es la
 * misma columna—, así que la franja vuelve como «pendiente», con el botón, sin que
 * nada recuerde cuál era. Por eso el aviso va en condicional: es lo único cierto en
 * todos los caminos que llegan acá, el del ensayo sano incluido.
 */
const CUIDADO_ANTES_DE_REINTENTAR =
  "Antes de apretarlo: si el último guardado de un ensayo falló a medias, no uses «Probar de nuevo» y " +
  "corregí ese ensayo primero, porque redibuja la planilla entera y lo publicaría tal como está.";

/**
 * Qué dice la franja de arriba de todo sobre la planilla, o `null` si no hay nada
 * que decir.
 *
 * **Tiene dos fuentes y no son iguales.** `sheets_pendiente` es lo único que
 * sobrevive a recargar la página: dice qué ensayos están en el sistema y no en la
 * planilla, pero no *por qué* —un fallo de Google y una negativa del freno se
 * ven igual desde la base—. `ultimo` es lo que contestó la última operación de
 * esta sesión, y trae el porqué. Con las dos se arma el mensaje; con la marca
 * sola, el mensaje es el general y el botón de reintentar es quien destapa el
 * motivo.
 *
 * Son dos mensajes distintos y confundirlos es ofrecer un botón que no puede
 * funcionar: el freno nunca se cura reintentando, así que ahí no hay botón.
 */
export function laFranja(
  ensayos: EnsayoDeLaBase[],
  ultimo: EstadoDeLaPlanilla | null,
  loQueSeHizo: LoQueSeHizo | null = null
): FranjaDeLaPlanilla | null {
  const pendientes = ensayos
    .filter((e) => e.sheets_pendiente)
    .map((e) => ({ molino: e.molino, fecha: e.fecha }));
  const avisoDeLosMarcados = pendientes.length > 0 ? AVISO_DE_LOS_MARCADOS : null;

  // Un ensayo mezclado en la base gana sobre todo lo demás: es el único caso donde el botón
  // de reintentar hace daño, y la causa real no es ni Google ni fechas de más.
  if (loQueSeHizo?.tipo === "a-medias") {
    return {
      tipo: "a-medias",
      titulo: "Un ensayo quedó a medias.",
      explicacion: loQueSeHizo.error,
      pendientes,
      detalle: null,
      fechasQueSobran: [],
      puedeReintentar: false,
      // Hay un ensayo mezclado y esta pantalla **no puede decir cuál de los marcados es,
      // ni si está entre ellos**: el porqué medido está en el docstring de
      // `avisoDelEnsayoAMedias`, que existe justamente para retractar lo que este
      // comentario afirmaba —que el que la ruta acaba de marcar se sabe cuál es—.
      avisoDeLosMarcados: avisoDelEnsayoAMedias(pendientes.length),
      queSeHizo: null,
    };
  }

  if (ultimo && ultimo.ok) return null;

  // «Borraste X»: sólo si lo último que se hizo fue borrar, y se sabe porque es de esta
  // sesión. Tras recargar la dirección se pierde y queda el texto neutro.
  const queSeHizo =
    loQueSeHizo?.tipo === "borrado"
      ? `Borraste el ensayo de ${nombreDelMolino(loQueSeHizo.molino)} del ${fechaLegible(loQueSeHizo.fecha)}; la planilla todavía puede mostrarlo.`
      : null;

  if (ultimo && !ultimo.reintentable) {
    return {
      tipo: "freno",
      titulo: "La planilla no se redibujó.",
      // **Acá no va ninguna recomendación ni ningún aviso, y las dos ausencias son
      // deliberadas.** Hay dos frenos distintos que llegan a esta misma rama y desde acá
      // no se sabe cuál es; quien sí lo sabe es el escritor, y escribió en `detalle` qué
      // hacer —y, en el del bloque que quedaría sin fechas, qué no—. Aconsejar a ciegas
      // era mandar a vaciar un bloque; **advertir** a ciegas, que es lo que decía
      // después («en uno de los dos casos borrar esas columnas a mano la deja imposible
      // de redibujar»), era levantar un peligro que el lector no puede descargar, sin
      // decirle nunca cuáles son los dos casos ni cuál es el suyo — y una línea arriba
      // del detalle que sí se lo dice, que es como se consigue que no lo lea.
      //
      // Tampoco repite la lista de fechas: la trae el detalle, una sola vez y en el
      // mismo renglón donde dice qué hacer con ellas.
      explicacion:
        `La planilla y el sistema no coinciden, y la planilla quedó sin redibujar. Lo destraba una ` +
        `persona y reintentar no lo arregla; mientras tanto lo último que se cargó, corrigió o borró ` +
        `puede no estar reflejado en la planilla que lee gerencia. Qué hay que hacer lo dice el ` +
        `detalle de acá abajo, que es el único que sabe cuál de los dos frenos se activó.`,
      pendientes,
      detalle: ultimo.error,
      fechasQueSobran: ultimo.fechasQueSobran,
      puedeReintentar: false,
      avisoDeLosMarcados,
      queSeHizo,
    };
  }
  if (ultimo) {
    return {
      tipo: "fallo",
      titulo: tituloDeLosPendientes(pendientes.length),
      // **No se le echa la culpa a Google y tampoco se afirma que no se escribió nada.**
      // Acá caen cuatro caminos que no son el freno y que dejan la planilla en estados
      // distintos: un fallo de Google antes de escribir (no se escribió nada), uno **en
      // el medio** de las escrituras (`escribir.ts` contesta «quedó a medio redibujar»,
      // y hay un sub-caso donde además sobreviven celdas del resumen viejo que ninguna
      // redibujada limpia), la lectura de la base que falla sin hablar con Google, y el
      // fallo de red del propio navegador en el reintento, donde ni se sabe qué llegó a
      // hacer el servidor. «No se pudo escribir la planilla» era falso en dos de los
      // cuatro, y lo peor: iba una línea arriba del detalle que decía lo contrario, que
      // es como se consigue que nadie lo lea. La única frase cierta en los cuatro es que
      // el intento no terminó bien y que qué quedó escrito lo dice el detalle.
      explicacion:
        "Qué quedó escrito depende de dónde se cortó: puede no haberse escrito nada, puede haber " +
        "quedado a medio redibujar, o —si lo que se cortó fue la conexión del navegador— puede que " +
        "ni se sepa. Abajo está lo que contestó. Volver a probar puede alcanzar." +
        // El aviso sólo tiene sentido si hay algo marcado: sin marcas no hay ningún
        // ensayo que el redibujo pueda publicar de más.
        (pendientes.length > 0 ? ` ${CUIDADO_ANTES_DE_REINTENTAR}` : ""),
      pendientes,
      detalle: ultimo.error,
      fechasQueSobran: [],
      puedeReintentar: true,
      avisoDeLosMarcados,
      queSeHizo,
    };
  }
  if (pendientes.length === 0) return null;
  return {
    tipo: "pendiente",
    titulo: tituloDeLosPendientes(pendientes.length),
    // Desde la base no se sabe el porqué —un fallo de Google y la negativa del freno
    // dejan la misma marca—, así que se dicen las dos cosas y no se promete que
    // volver a probar la repone: eso sólo vale para la primera.
    //
    // **Y hay un tercer caso, que es el que vuelve peligroso al botón**: un ensayo que
    // un guardado dejó mezclado lleva esa misma marca, así que acá se ve igual que los
    // otros dos y el botón no puede distinguirlo —lo publicaría—. Por eso la enumeración
    // dice «esas dos» y no «los dos casos», y el aviso va al final en condicional.
    explicacion:
      "Gerencia lee la planilla, así que puede estar viendo algo distinto de lo que tiene el sistema: un " +
      "ensayo que falta en la planilla, o uno ya borrado que sigue ahí. Puede ser un fallo de Google, y " +
      "ahí volver a probar puede alcanzar; o que la planilla tenga fechas que el sistema no tiene, y ahí " +
      // **Y acá no se dice «sacarlas de la planilla», aunque sea una de las dos salidas.**
      // Desde la marca sola no se sabe si esas fechas son *todas* las de un bloque, y si lo
      // son, sacarlas lo deja sin ninguna: la planilla no se puede volver a leer ni a
      // escribir, para ningún molino. Éste es el estado que una persona ve apenas recarga
      // después de borrar el último ensayo de un molino —o sea justo el caso malo—, así
      // que la salida se nombra sin la acción y el botón es el que trae el consejo
      // correcto, que el escritor sí puede calcular.
      "volver a probar no lo arregla, pero sí dice qué pasó y qué hacer con esas fechas. " +
      // **No promete que el botón conteste una de esas dos.** Un reintento puede fallar
      // antes de hablar con Google —la lectura de la base— o ni salir del navegador, y
      // ahí lo que vuelve es una tercera cosa. Prometer la respuesta que no puede dar es
      // lo que enseña a no leer la que sí da.
      "«Probar de nuevo» vuelve a intentarlo y muestra lo que conteste, que puede ser una de esas " +
      "dos o un fallo de otro tipo —la base, o la conexión— que ni llegó a la planilla. " +
      CUIDADO_ANTES_DE_REINTENTAR,
    pendientes,
    detalle: null,
    fechasQueSobran: [],
    puedeReintentar: true,
    avisoDeLosMarcados,
    queSeHizo: null,
  };
}

/**
 * El aviso de los marcados cuando un guardado de esta sesión dejó un ensayo mezclado.
 *
 * **No nombra a ninguno, ni con uno solo marcado.** Decía «el ensayo marcado es el que
 * quedó a medias» cuando había uno, y era falso en el caso normal: `pendientes` sale de
 * la foto que la pantalla tiene, y la marca del mezclado la escribe la ruta **después**
 * de que la pantalla se dibuje —`router.refresh()` llega más tarde—, así que con un
 * marcado de antes (un fallo de Google anterior deja la misma marca) la lista nombraba
 * al sano, lo acusaba de no ser de fiar, y el mezclado no aparecía en ningún lado. Y si
 * la marca **no entró** —cosa que la ruta informa pegándolo al texto del error— eso no
 * se arregla al refrescar: la lista nunca lo va a tener. El plural decía lo mismo con
 * «uno de los marcados», que es falso por la misma razón.
 *
 * Lo que sí es cierto siempre: hay un ensayo mezclado, no es de fiar hasta corregirlo, y
 * esta pantalla no puede decir cuál de los marcados es ni si está entre ellos.
 */
function avisoDelEnsayoAMedias(cuantosMarcados: number): string | null {
  if (cuantosMarcados === 0) return null;
  return (
    "El ensayo que quedó a medias no es de fiar hasta que lo corrijas, y la pantalla no sabe cuál de " +
    "los marcados es —ni siquiera si está entre ellos: puede ser una lista de antes de guardarlo, o la " +
    "marca puede no haber entrado—. De los demás vale lo de siempre: la marca dice que el sistema y la " +
    "planilla no coinciden, no cuál de los dos está mal."
  );
}

/**
 * **No dice en qué dirección discrepan, a propósito.** `sheets_pendiente` la dejan
 * igual una carga o una corrección (al sistema le sobra algo que la planilla no
 * muestra) y un borrado (a la planilla le sobra algo que el sistema ya no tiene), y
 * en el borrado se marcan los ensayos que le *quedan* al molino, que están bien.
 * Tras recargar el porqué no está, así que afirmar una dirección le diría a
 * gerencia lo contrario de la verdad en uno de los dos casos.
 */
function tituloDeLosPendientes(n: number): string {
  // Sin ningún marcado el título es lo único que encabeza un `fallo`, y **tampoco puede
  // afirmar que no se escribió nada**: por ahí pasa también la escritura que se cortó en
  // el medio. Dice lo único cierto en los cuatro caminos, que es que el intento falló.
  if (n === 0) return "El último intento sobre la planilla falló.";
  return n === 1
    ? "En 1 ensayo el sistema y la planilla no coinciden."
    : `En ${n} ensayos el sistema y la planilla no coinciden.`;
}

/** Lo que se le pregunta a quien está por borrar un ensayo. */
export function mensajeDeBorrado(e: Pick<EnsayoDeLaBase, "molino" | "fecha">): string {
  return (
    `Se borra el ensayo de ${nombreDelMolino(e.molino)} del ${fechaLegible(e.fecha)} con sus doce pesos. ` +
    `No se puede deshacer. Queda registrado quién lo borró, el molino, la fecha y la muestra inicial, ` +
    `pero no los doce pesos: una vez borrado, lo que se pesó en cada tamiz no se puede recuperar.`
  );
}

/** Qué pasó con un guardado, a partir de lo que contestó la ruta. */
export type DesenlaceDelGuardado =
  | { tipo: "guardado"; planilla: EstadoDeLaPlanilla }
  /**
   * El encabezado cambió en la base y los retenidos no: la ruta contesta 400 **con**
   * `planilla`. El formulario se queda abierto con el error, pero lo que la pantalla
   * muestra de fondo ya no es lo que hay guardado, así que hay que refrescarla.
   */
  | { tipo: "a-medias"; error: string }
  /** Rechazo limpio: no se guardó nada. */
  | { tipo: "rechazado"; error: string };

export function desenlaceDelGuardado(
  ok: boolean,
  cuerpo: { error?: string; planilla?: EstadoDeLaPlanilla; inconsistente?: boolean }
): DesenlaceDelGuardado {
  if (ok) return { tipo: "guardado", planilla: cuerpo.planilla as EstadoDeLaPlanilla };
  const error = cuerpo.error ?? "No se pudo guardar.";
  // Sólo es «a medias» cuando la ruta no pudo devolver el encabezado. Si lo devolvió, la
  // base quedó como estaba y es un rechazo limpio.
  return cuerpo.inconsistente ? { tipo: "a-medias", error } : { tipo: "rechazado", error };
}
