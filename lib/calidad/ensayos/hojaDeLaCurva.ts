import { comoSeLee } from "@/lib/core/fechas";
import { curvaDeLaMuestra } from "./curva";
import {
  etiquetaDelPromedio,
  etiquetasDeMuestras,
  hayVariosProductos,
  type GrupoParaPromediar,
  type MuestraParaComparar,
} from "./comparacion";
import { promediarCurvas } from "./promedioDeCurvas";

/**
 * Las filas del Excel de la curva granulométrica, tal cual van al `.xlsx`.
 *
 * **Formato largo: una fila por cada par (muestra, malla), y no una columna por
 * muestra.** El motivo es el mismo hueco que la pantalla se cuida de no
 * dibujar: las muestras del mismo producto no siempre miden los mismos tamices
 * —pasa en 4 de los 8 productos con granulometría—, y en formato ancho una
 * malla que **esa** muestra no midió sería una celda vacía al lado de números
 * reales. **Una celda vacía en una planilla se lee como cero**, que es
 * exactamente la medición falsa que no se quiso inventar. En formato largo esa
 * fila sencillamente no existe, que es lo que pasó. De paso la hoja no se
 * ensancha: con seis muestras mide lo mismo que con una.
 *
 * **La malla apagada va igual, con sus números medidos, y marcada.** Esta hoja
 * termina dentro de un informe, lejos de la pantalla que explicaba las cosas.
 * Sacar la fila deja un Excel sin rastro de que esa malla se midió; dejarla sin
 * marcar produce un informe con una fila que el dibujo no tiene, y nadie sabe
 * por qué. Por eso viaja la fila entera y una columna dice si entra al gráfico.
 *
 * Por lo mismo viaja **la nota del acumulado** —sólo si alguna muestra midió
 * alguna de las apagadas— y **el problema de cada muestra tal cual lo escribe
 * `granulometria()`**: reescribirlo sería tener dos textos para una misma cosa.
 * Con más de una muestra, el problema lleva adelante de qué muestra habla.
 *
 * No recibe las mallas que declara el producto y no avisa de las que faltan:
 * se decidió así, igual que en la pantalla.
 */

const DENTRO = "Dentro";
const FUERA = "Fuera";

/** Lo que va donde no hay número. Ver el porqué donde se usa. */
const SIN_DATO = "—";

/** «#20», «#20 y #50», «#20, #50 y #100»: la enumeración como se lee, con su «y». */
function enumerar(mallas: number[]): string {
  const nombres = mallas.map((m) => `#${m}`);
  if (nombres.length <= 1) return nombres.join("");
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/**
 * La nota que explica el riesgo asumido de apagar un tamiz. Es la única
 * explicación de todo el cuadro y viaja dentro de un documento que lee alguien
 * de afuera, así que concuerda: «está… ésa retuvo» con una malla, «están…
 * ésas retuvieron» con varias.
 */
function notaDelAcumulado(apagadas: number[]): string {
  const una = apagadas.length === 1;
  return (
    `Nota: ${enumerar(apagadas)} ${una ? "está" : "están"} fuera del gráfico, pero las mallas que ` +
    `le${una ? "" : "s"} siguen ya incluyen lo que ${una ? "ésa retuvo" : "ésas retuvieron"}. ` +
    "El acumulado no se recalcula al apagar un tamiz."
  );
}

/**
 * Los tamices apagados que llegan del navegador en el formulario: un array JSON
 * de números. Cualquier otra cosa, un problema que dice cuál.
 */
export function leerApagadas(crudo: FormDataEntryValue | null): number[] | { problema: string } {
  if (crudo === null || crudo === "") return [];
  if (typeof crudo !== "string") return { problema: "Las mallas apagadas tienen que ir como texto JSON." };

  let valor: unknown;
  try {
    valor = JSON.parse(crudo);
  } catch {
    return { problema: "Las mallas apagadas no son un JSON válido." };
  }
  if (!Array.isArray(valor) || valor.length > 100) {
    return { problema: "Las mallas apagadas tienen que ser una lista de números." };
  }
  if (!valor.every((m) => typeof m === "number" && Number.isFinite(m))) {
    return { problema: "Las mallas apagadas tienen que ser números." };
  }
  return valor as number[];
}

/**
 * @param promedios Los grupos que la pantalla dibuja como una sola curva.
 * Van **después** de las muestras sueltas, con el mismo criterio que las
 * series del gráfico, y cada uno declara en el encabezado sobre cuántas
 * muestras se calculó: un promedio en una tabla sin ese número se lee como
 * una medición más.
 */
export function filasDeLaHoja(
  muestras: MuestraParaComparar[],
  apagadas: number[],
  promedios: GrupoParaPromediar[] = []
): unknown[][] {
  const conProducto = hayVariosProductos([...muestras, ...promedios.flatMap((g) => g.de)]);
  const etiquetasSueltas = etiquetasDeMuestras(muestras, conProducto);
  const etiquetasPromedio = promedios.map((g) => etiquetaDelPromedio(g.de));
  const etiquetas = [...etiquetasSueltas, ...etiquetasPromedio];

  // Sin apagar nada, para tener todas las mallas con sus números; `apagadas`
  // sólo sirve para marcar. El promedio se calcula igual que en la pantalla:
  // sobre las curvas enteras de sus muestras.
  const curvas = [
    ...muestras.map((m) => curvaDeLaMuestra(m, [])),
    ...promedios.map((g) => {
      const { puntos, mallas } = promediarCurvas(
        g.de.map((m) => curvaDeLaMuestra(m, [])),
        []
      );
      return { mallas, puntos, problema: undefined as string | undefined };
    }),
  ];

  const filas: unknown[][] = [
    ["Muestra", "Producto", "Fecha", "Peso tamizado (g)", "Observaciones"],
  ];
  muestras.forEach((m, i) => {
    // El peso que falta va como raya y no como celda vacía: una celda numérica
    // en blanco al lado de números reales se lee como cero, que es lo mismo que
    // el formato largo de abajo existe para no decir.
    filas.push([
      etiquetas[i],
      m.producto,
      comoSeLee(m.fecha),
      m.pesoMuestraG ?? SIN_DATO,
      m.observaciones ?? "",
    ]);
  });

  // Un promedio no tiene peso tamizado ni observaciones propias: son de sus
  // muestras y escribir las de alguna sería elegir una por las demás. En su
  // lugar, la fecha es el rango que cubre y el peso dice cuántas lo componen.
  promedios.forEach((g, i) => {
    const fechas = g.de.map((m) => m.fecha).sort();
    const desde = comoSeLee(fechas[0]);
    const hasta = comoSeLee(fechas[fechas.length - 1]);
    filas.push([
      etiquetasPromedio[i],
      [...new Set(g.de.map((m) => m.producto))].join(" · "),
      desde === hasta ? desde : `${desde} a ${hasta}`,
      SIN_DATO,
      `Promedio de ${g.de.length} ${g.de.length === 1 ? "muestra" : "muestras"}`,
    ]);
  });

  filas.push([], ["Muestra", "Malla", "Retenido (%)", "Acumulado (%)", "Pasante (%)", "En el gráfico"]);

  const apagadasMedidas = new Set<number>();
  curvas.forEach((curva, i) => {
    for (const p of curva.puntos) {
      const apagada = apagadas.includes(p.malla);
      if (apagada) apagadasMedidas.add(p.malla);
      filas.push([etiquetas[i], p.malla, p.retenido, p.acumulado, p.pasante, apagada ? FUERA : DENTRO]);
    }
  });

  if (apagadasMedidas.size > 0) {
    filas.push([], [notaDelAcumulado([...apagadasMedidas].sort((a, b) => a - b))]);
  }

  // Una muestra elegida que no aportó ni una fila tiene que decirlo. Si no, el
  // encabezado promete N muestras, la tabla entrega menos, y nada explica la
  // diferencia: es la misma celda muda que el formato largo vino a evitar, por
  // la otra puerta. Pasa seguido, porque el listado del producto trae también
  // las muestras cargadas sólo con humedad o peso volumétrico.
  //
  // Una sin peso tamizado no entra acá: ésa sí midió y ya tiene su `problema`.
  const avisos = curvas
    .map((curva, i) => {
      if (curva.problema !== undefined) return curva.problema;
      if (curva.puntos.length === 0) return "sin granulometría cargada.";
      return null;
    })
    .map((aviso, i) =>
      aviso === null ? null : curvas.length > 1 ? `${etiquetas[i]}: ${aviso}` : aviso
    )
    .filter((p): p is string => p !== null);

  if (avisos.length > 0) {
    filas.push([]);
    for (const a of avisos) filas.push([a]);
  }

  return filas;
}
