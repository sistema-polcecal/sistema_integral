/**
 * De los ensayos a las celdas: lo que el sistema escribe en la planilla de
 * alimentación. Puro: no toca la red, y por eso se prueba entero.
 *
 * **Todo va como valores, nunca como fórmulas.** La fórmula del promedio
 * ponderado de la planilla enumera las fechas a mano y ya le falta una en cada
 * bloque: una fórmula que hay que editar cada vez que entra una columna es
 * justo el defecto que este trabajo existe para sacar. El sistema recalcula y
 * redibuja los dos bloques enteros.
 *
 * **Los porcentajes se escriben como fracción** (`0,2291`, no `22,91`). Se midió
 * el 03/12/2026 leyendo con `UNFORMATTED_VALUE` las celdas que una fórmula de la
 * planilla ya había llenado: guardan `0.4508146…` y muestran «45,08%», porque
 * traen formato de porcentaje. Escribir `22,91` las mostraría como `2291%`. Lo
 * que devuelven `repartoDe` y `promedios` es un porcentaje de 0 a 100, así que
 * acá se divide por cien, en un solo lugar (`fraccion`).
 *
 * **Filas en base 1 y columnas en base 0**, como `escribirBloque` y
 * `letraDeColumna`. Nada va como texto que la planilla pueda reinterpretar
 * (`USER_ENTERED`): las fechas son serial y los números, números. Los rótulos
 * son constantes nuestras y no prosa de una persona, así que no necesitan
 * `textoParaLaCelda`.
 *
 * La columna A (rótulos y tamices) **no se toca**: ahí la planilla ya tiene
 * `Fecha:`, `Muestra inicial (g)` y los tamices, y los rectángulos arrancan en
 * la B.
 */
import { serialDelDia } from "@/lib/core/fechaDeSheets";
import { TAMICES } from "../tamices";
import { losSeis, promedioPonderado, promedioSimple } from "../promedios";
import { repartoDe } from "../reparto";
import type { Ensayo, Molino } from "../tipos";
import type { BloqueLeido, TablitaLeida } from "./leer";

export interface Rectangulo {
  /** En base 0. */
  columnaInicial: number;
  /** En base 1. */
  filaInicial: number;
  filas: (string | number)[][];
  /**
   * Este rectángulo **saca un ancla vieja**: tapa con vacíos la celda por la
   * que `leer.ts` encuentra hoy un resumen (su `Malla (mm)`). Quien escriba
   * tiene que ponerlo **al final**, después de que el ancla nueva esté puesta:
   * una planilla sin ninguna no se lee, y de ese estado no se vuelve solo. El
   * porqué y lo que esto **no** alcanza a cubrir están en `conLasAnclasAlFinal`.
   */
  sacaUnAnclaVieja?: true;
}

/** Los molinos, en el orden en que están apilados y en que van las columnas de la tablita. */
const MOLINOS: Molino[] = ["Filler 1", "Filler 2"];

/**
 * Los rótulos de la tablita, tal como los trae la planilla. Los rangos se leen
 * raro —«Arena (0 a 6mm)» contra «Binder (6 a 10mm)» y «Piedra (mayor a 12)»—
 * pero son las palabras que gerencia ya reconoce, decididas por el usuario el
 * 02/12/2026: no se emprolijan.
 */
const ROTULOS = {
  arena: "Arena (0 a 6mm)",
  binder: "Binder (6 a 10mm)",
  piedra: "Piedra (mayor a 12)",
} as const;

/** El par en blanco que separa el cuerpo de un bloque de su resumen. */
const COLUMNAS_DE_SEPARACION = 2;

/** Cuánto después del resumen arranca la tablita, que es donde ya está en la planilla. */
const COLUMNAS_HASTA_LA_TABLITA = 6;

/** La única conversión de escala: un porcentaje de 0 a 100 a la fracción que guarda la celda. */
const fraccion = (porcentaje: number): number => porcentaje / 100;

const enBlanco = (n: number): string[] => Array.from({ length: n }, () => "");

/**
 * El rectángulo partido en los pedazos que de verdad hay que escribir: las
 * celdas que las filas marcan como sobrantes quedan afuera, y las de al lado se
 * juntan en el pedazo más grande que se pueda. Un rectángulo sin nada sobrante
 * vuelve igual —lo comprueba quien llama—, así que el caso de todos los días no
 * cambia de forma.
 */
function enPedazos(r: Rectangulo, sobra: (fila: number, columna: number) => boolean): Rectangulo[] {
  const ancho = r.filas[0].length;
  const tramosDe = (i: number): [number, number][] => {
    const tramos: [number, number][] = [];
    let desde: number | null = null;
    for (let j = 0; j <= ancho; j++) {
      const entra = j < ancho && !sobra(i, j);
      if (entra && desde === null) desde = j;
      if (!entra && desde !== null) {
        tramos.push([desde, j]);
        desde = null;
      }
    }
    return tramos;
  };

  const pedazos: Rectangulo[] = [];
  for (let i = 0; i < r.filas.length; ) {
    const tramos = tramosDe(i);
    const clave = JSON.stringify(tramos);
    // Las filas de abajo que se cortan igual entran en el mismo pedazo: si no,
    // un resumen de quince filas serían quince escrituras a la planilla.
    let hasta = i + 1;
    while (hasta < r.filas.length && JSON.stringify(tramosDe(hasta)) === clave) hasta++;
    for (const [desde, fin] of tramos) {
      pedazos.push({
        columnaInicial: r.columnaInicial + desde,
        filaInicial: r.filaInicial + i,
        filas: r.filas.slice(i, hasta).map((fila) => fila.slice(desde, fin)),
      });
    }
    i = hasta;
  }
  return pedazos;
}

/**
 * Los mismos rectángulos pero sin que **una celda vacía pise una con
 * contenido**, partiendo en pedazos al que haga falta.
 *
 * Es la última pasada y existe para volver cierta la frase «el estado final no
 * depende del orden en que se escriban». Ojo con lo que eso **no** dice: dos
 * rectángulos pueden seguir solapándose mientras los dos pongan vacío en la
 * celda compartida —pasa cuando el relleno de un resumen pasa de largo una
 * tablita a la que le falta la columna de un molino sin ensayos— y eso no
 * cambia el resultado ni el orden. Lo que no puede pasar es un vacío sobre
 * contenido, y era lo que pasaba en un caso concreto y caro: cuando
 * el bloque se achica varios ensayos, el relleno del resumen —que llega hasta
 * el borde del resumen viejo— alcanza las columnas de la tablita nueva, y en
 * las mismas filas, porque la tablita va a la altura del primer bloque. Con el
 * orden viejo la tablita se escribía última y ganaba; escribiendo de derecha a
 * izquierda, el relleno la borraba **después** y la corrida terminaba bien con
 * los seis números de gerencia destruidos.
 *
 * El criterio es el mismo que ya protegía a la tablita vieja (`cubierta`),
 * generalizado a cualquier celda vacía: blanquear es decir «acá no va nada», y
 * no vale contra algo que otro rectángulo está poniendo.
 *
 * Partir un rectángulo vuelve el estado **final** independiente del orden; de
 * los estados del medio se ocupa `conLasAnclasAlFinal`, acá abajo.
 */
function sinPisarse(rectangulos: Rectangulo[]): Rectangulo[] {
  const conContenido = new Set<string>();
  for (const r of rectangulos) {
    r.filas.forEach((fila, i) =>
      fila.forEach((valor, j) => {
        if (valor !== "") conContenido.add(`${r.filaInicial + i},${r.columnaInicial + j}`);
      })
    );
  }

  return rectangulos.flatMap((r) => {
    const sobra = (i: number, j: number) =>
      r.filas[i][j] === "" && conContenido.has(`${r.filaInicial + i},${r.columnaInicial + j}`);
    const hayQueCortar = r.filas.some((fila, i) => fila.some((_, j) => sobra(i, j)));
    return hayQueCortar ? enPedazos(r, sobra) : [r];
  });
}

/**
 * Marca los rectángulos de puros vacíos que **tapan un ancla vieja**, para que
 * quien escriba los deje para el final.
 *
 * El ancla es la celda por la que `leer.ts` encuentra un resumen: su
 * `Malla (mm)`. Una planilla sin ninguna no se puede leer, y de ese estado no
 * se vuelve solo —la redibujada siguiente se niega en el paso 2 y hace falta
 * una persona—, así que la regla es *la escritura que saca el ancla vieja es la
 * que pone la nueva, y si no puede ser la misma, va después*.
 *
 * Esto hace falta porque `sinPisarse` puede separar esas dos mitades. Con el
 * bloque achicado cinco ensayos o más sobre el layout que dibuja el sistema
 * (seis sobre el pegado), el resumen se parte en el contenido (que
 * trae el `Malla` nuevo) y un pedazo de puros vacíos **a su derecha** que tapa
 * el `Malla` viejo. Mirando sólo sus celdas, ese pedazo es indistinguible del
 * borrado de la tablita vieja, que sí va primero y por una razón medida.
 *
 * **Y se corta por filas, que es la mitad que no es obvia.** Ese mismo pedazo
 * suele tapar también fechas viejas que quedaron a la derecha, y ésas hay que
 * sacarlas **temprano**: en cuanto otra escritura abre un hueco en el renglón
 * de fechas, una fecha suelta más a la derecha hace que `leerElLayout` se niegue
 * igual que si faltara el ancla. Son dos obligaciones opuestas en un solo
 * rectángulo, así que se parte: la fila del ancla va al final y las demás,
 * temprano. Medido el 03/12/2026 contra la planilla real, borrando k ensayos de
 * cada molino: sin este corte, k = 7 y k = 8 dejaban **seis de once** estados
 * intermedios ilegibles; con él, ninguno.
 *
 * **Lo que esto no arregla, y conviene saberlo antes de confiar de más.** Sólo
 * mira los rectángulos de puros vacíos. Cuando el ancla vieja la tapa
 * **contenido** —la tablita nueva cae justo encima del `Malla` viejo— no se
 * puede mandar al final sin romper otra cosa: la tablita se lee por su propio
 * rótulo y partirla dejaría los seis números viejos abajo del rótulo nuevo, que
 * es el engaño que el orden de `escribir.ts` existe para evitar. Esos achiques
 * dejan **un** estado intermedio ilegible, medido, y se aceptan así.
 *
 * **En qué k pasa depende del layout del que se parte**, y es lo que hay que
 * leer antes de fiarse del número. Sobre el layout que **dibuja el sistema**
 * (resumen dos columnas después de la última fecha, el de toda redibujada
 * posterior a la primera) es con k = 3 y k = 4 ensayos de menos por molino: un
 * achique de **tres** ya lo toca. Sobre el layout anterior a la primera
 * redibujada (resumen pegado a la última fecha, que es el que arma el helper
 * `bloque()` de los tests) es con k = 4 y k = 5. Medido el 03/12/2026 con
 * `medir-k-dos-layouts.mts`; el detalle, en `escribir.ts`.
 */
function conLasAnclasAlFinal(rectangulos: Rectangulo[], anclas: Set<string>): Rectangulo[] {
  return rectangulos.flatMap((r) => {
    if (r.filas.some((fila) => fila.some((v) => v !== ""))) return [r];
    const saca = (i: number) =>
      r.filas[i].some((_, j) => anclas.has(`${r.filaInicial + i},${r.columnaInicial + j}`));
    if (!r.filas.some((_, i) => saca(i))) return [r];

    const pedazos: Rectangulo[] = [];
    for (let i = 0; i < r.filas.length; ) {
      const marca = saca(i);
      let hasta = i + 1;
      while (hasta < r.filas.length && saca(hasta) === marca) hasta++;
      pedazos.push({
        columnaInicial: r.columnaInicial,
        filaInicial: r.filaInicial + i,
        filas: r.filas.slice(i, hasta),
        ...(marca ? { sacaUnAnclaVieja: true as const } : {}),
      });
      i = hasta;
    }
    return pedazos;
  });
}

/**
 * Dónde están hoy las anclas de los resúmenes: el `Malla (mm)` de cada bloque,
 * que es por donde `leerElLayout` los encuentra (`filaPrimerTamiz - 1`, que es
 * el renglón de encabezados, y `columnaResumen`).
 */
function anclasDeLosBloques(bloques: BloqueLeido[]): Set<string> {
  return new Set(bloques.map((b) => `${b.filaPrimerTamiz - 1},${b.columnaResumen}`));
}

/**
 * Los bloques de la planilla —cuerpo y resumen de cada molino— y la tablita.
 *
 * Un molino sin ensayos **no se dibuja**: no hay nada que escribir y pisarlo con
 * vacíos borraría lo que la planilla tiene. Si ninguno tiene, no devuelve nada.
 *
 * Los dos resúmenes arrancan en la **misma columna**, `1 + 2 × (fechas del más
 * largo) + 2`, con un par de columnas en blanco antes: así crecer un molino no
 * desacomoda al otro, y el cuerpo del más corto se rellena hasta ahí.
 *
 * `bloques` es la planilla **tal como estaba**. Sirve para una sola cosa: si un
 * bloque se achicó (un ensayo borrado), el resumen viejo quedaba a la derecha de
 * donde cae el nuevo y sus celdas sobrevivirían junto a las nuevas sin que nada
 * dijera cuáles son de cuándo. Por eso el resumen se rellena con vacíos hasta el
 * borde que tenía —el ancho viejo lo trae `bloques` (`anchoResumen`, leído del
 * encabezado)—. `tablitaVieja` es lo mismo para la tablita de los seis números:
 * donde estaba y no queda cubierta, se blanquea.
 *
 * Lo último que pasa es `sinPisarse`, que garantiza que **ningún rectángulo
 * pise a otro**: una celda vacía nunca se escribe donde otra pone contenido.
 * Eso es lo que hace cierto que el estado final no dependa del orden en que se
 * escriban, y no es teórico — el relleno del resumen alcanzaba a la tablita
 * nueva en cuanto el bloque se achicaba tres ensayos.
 */
export function dibujarLaPlanilla(
  ensayos: Ensayo[],
  bloques: BloqueLeido[],
  tablitaVieja: TablitaLeida | null = null
): Rectangulo[] {
  const porMolino = MOLINOS.map((molino) => ({
    molino,
    bloque: bloques.find((b) => b.molino === molino),
    // Cronológico: la planilla los muestra de izquierda a derecha por fecha.
    ensayos: ensayos.filter((e) => e.molino === molino).sort((a, b) => a.fecha.localeCompare(b.fecha)),
  }));

  const aDibujar = porMolino.filter((m) => m.ensayos.length > 0 && m.bloque !== undefined);
  if (aDibujar.length === 0) return [];

  const columnaResumen = 1 + 2 * Math.max(...aDibujar.map((m) => m.ensayos.length)) + COLUMNAS_DE_SEPARACION;
  const rectangulos: Rectangulo[] = [];

  for (const { bloque, ensayos: delMolino } of aDibujar) {
    const { filaFecha } = bloque!;
    const repartos = delMolino.map(repartoDe);

    // Cuerpo: de la columna B hasta la anterior al resumen.
    const cuerpo: (string | number)[][] = [[], [], []];
    for (const e of delMolino) {
      // `serialDelDia` sólo devuelve null con una fecha mal formada, y un ensayo
      // con una así no debería haber llegado hasta acá: mejor un hueco visible
      // que un texto que la planilla reinterprete.
      cuerpo[0].push(serialDelDia(e.fecha) ?? "", "");
      cuerpo[1].push(e.muestra_inicial_g, "");
      cuerpo[2].push("Retenido (g)", "Retenido (%)");
    }
    TAMICES.forEach((t, k) => {
      const fila: (string | number)[] = [];
      delMolino.forEach((e, i) => {
        // «No se pesó» llega vacío y «pesó cero» llega 0: confundirlos
        // corrompe todos los promedios.
        const gramos = e.retenidos.find((r) => r.abertura_mm === t.abertura_mm)?.retenido_g ?? null;
        const porcentaje = repartos[i].porTamiz[k].porcentaje;
        fila.push(gramos === null ? "" : gramos, porcentaje === null ? "" : fraccion(porcentaje));
      });
      cuerpo.push(fila);
    });
    const anchoDelCuerpo = columnaResumen - 1;
    for (const fila of cuerpo) fila.push(...enBlanco(anchoDelCuerpo - fila.length));
    rectangulos.push({ columnaInicial: 1, filaInicial: filaFecha, filas: cuerpo });

    // Resumen, rellenado hasta el borde del que había si el bloque se achicó.
    const simple = promedioSimple(delMolino);
    const ponderado = promedioPonderado(delMolino);
    const resumen: (string | number)[][] = [
      ["", "Promedio", "Promedio"],
      ["", "Simple", "Ponderado"],
      ["Malla (mm)", "Retenido (%)", "Retenido (%)"],
      // Un tamiz que ningún ensayo pesó va vacío y no cero: el cero afirmaría una medición.
      ...TAMICES.map((t, k): (string | number)[] => [
        t.abertura_mm,
        simple[k].porcentaje === null ? "" : fraccion(simple[k].porcentaje),
        ponderado[k].porcentaje === null ? "" : fraccion(ponderado[k].porcentaje),
      ]),
    ];
    // El ancho nuevo es el de lo que se escribe; el viejo, el que se leyó. Nada
    // de la geometría de la planilla está escrito acá.
    const anchoNuevo = resumen[0].length;
    const bordeViejo = bloque!.columnaResumen + bloque!.anchoResumen - 1;
    const relleno = Math.max(0, bordeViejo - (columnaResumen + anchoNuevo - 1));
    rectangulos.push({
      columnaInicial: columnaResumen,
      filaInicial: filaFecha,
      filas: resumen.map((fila) => [...fila, ...enBlanco(relleno)]),
    });
  }

  // La tablita con los seis números, a la altura del primer bloque. Un molino
  // sin ensayos deja su columna en blanco y no en cero: seis ceros se leerían
  // como una planilla vacía.
  const seis = new Map(aDibujar.map((m) => [m.molino, losSeis(m.ensayos)]));
  const celdaDe = (molino: Molino, balde: keyof typeof ROTULOS): string | number => {
    const s = seis.get(molino);
    return s === undefined ? "" : fraccion(s[balde]);
  };
  rectangulos.push({
    columnaInicial: columnaResumen + COLUMNAS_HASTA_LA_TABLITA,
    filaInicial: aDibujar[0].bloque!.filaFecha,
    filas: [
      ["Tamaño aproximado", ...MOLINOS],
      ...(Object.keys(ROTULOS) as (keyof typeof ROTULOS)[]).map((balde) => [
        ROTULOS[balde],
        ...MOLINOS.map((m) => celdaDe(m, balde)),
      ]),
    ],
  });

  // La tablita de antes, si quedó en otro lado, se blanquea. Cada ensayo nuevo
  // la empuja dos columnas a la derecha y la copia vieja sobreviviría a la
  // izquierda: `leerLosSeisDeLaPlanilla` la encuentra por su rótulo en la columna
  // que sea, así que podría leer los seis números de antes y no los nuevos. Sólo
  // se blanquea lo que ningún otro rectángulo cubre: pisar con vacíos una celda
  // que otro escribe depende del orden en que se escriban, y eso no se declara.
  if (tablitaVieja !== null) {
    const cubierta = (fila: number, columna: number) =>
      rectangulos.some(
        (r) =>
          fila >= r.filaInicial &&
          fila < r.filaInicial + r.filas.length &&
          columna >= r.columnaInicial &&
          columna < r.columnaInicial + r.filas[0].length
      );
    for (let fila = tablitaVieja.fila; fila < tablitaVieja.fila + tablitaVieja.alto; fila++) {
      let tramo: number | null = null;
      for (let columna = tablitaVieja.columna; columna <= tablitaVieja.columna + tablitaVieja.ancho; columna++) {
        const libre = columna < tablitaVieja.columna + tablitaVieja.ancho && !cubierta(fila, columna);
        if (libre && tramo === null) tramo = columna;
        if (!libre && tramo !== null) {
          rectangulos.push({ columnaInicial: tramo, filaInicial: fila, filas: [enBlanco(columna - tramo)] });
          tramo = null;
        }
      }
    }
  }

  return conLasAnclasAlFinal(sinPisarse(rectangulos), anclasDeLosBloques(bloques));
}
