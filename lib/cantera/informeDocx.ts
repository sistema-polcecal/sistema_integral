/**
 * El informe de cantera como documento de Word (`.docx`), con el formato del
 * informe mensual hecho a mano: encabezado con logo, vigencia y número de
 * página en cada hoja, los títulos numerados, las seis tablas con los colores
 * de la planilla, los cinco gráficos y el pie de firmas.
 *
 * CALCADO DEL DOCUMENTO ORIGINAL
 *
 * Todas las medidas salen de exportar el informe hecho a mano a `.docx` y leer
 * su XML —no de mirarlo—: la tipografía (Google Sans), el tamaño de página (A4
 * con márgenes de una pulgada), el ancho de cada tabla y de cada columna, la
 * altura de cada fila, el grosor y color de los bordes, el tamaño de cada
 * gráfico. Si el original cambia, se vuelve a medir de la misma forma.
 *
 * NO LLEVA TEXTO PROPIO
 *
 * Ni introducción, ni leyendas, ni conclusión: eso lo escribe quien edita el
 * Doc. Lo que arma el sistema es lo que sale de los datos —el encabezado, las
 * tablas y los gráficos—, más los títulos de sección para que cada cosa quede
 * bajo el suyo.
 *
 * POR QUÉ UN .DOCX Y NO LA API DE DOCS
 *
 * Drive convierte un `.docx` en un Google Doc al subirlo, y esa conversión
 * respeta lo que la API de Docs no sabe hacer: la numeración de página en el
 * encabezado, el pie repetido en cada hoja y las imágenes embebidas.
 *
 * Es una función pura sobre `InformeCompleto` + las imágenes de los gráficos:
 * no toca la base ni Google.
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeightRule,
  ImageRun,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import { COLOR, mostrar, resolverCelda, type InformeCompleto, type Tabla } from "./informeTablas";
import { periodoDelInforme, type Periodo } from "./informePeriodo";
import { LOGO_ALTO_EN_DOC_PX, LOGO_ANCHO_EN_DOC_PX, LOGO_BASE64 } from "./logoInforme";

const FUENTE = "Google Sans";

/** A4, con una pulgada de margen por los cuatro lados; el encabezado a 0,43 in del borde y el pie a 0,5 in. */
const PAGINA = { ancho: 11909, alto: 16834 };
const MARGEN = 1440;

const VERDE_TITULO = "38761D";
const VERDE_SUBTITULO = "6AA84F";
const AZUL_RAYA = "1F3A7A";
const GRIS_BORDE = "CCCCCC";
const GRIS_TEXTO = COLOR.textoDato;

/** Las medidas de letra de Word van en medios puntos. */
const pt = (puntos: number) => Math.round(puntos * 2);

const borde = (color: string, tamano: number) => ({ style: BorderStyle.SINGLE, size: tamano, color });
const BORDES_NEGROS = { top: borde("000000", 8), bottom: borde("000000", 8), left: borde("000000", 8), right: borde("000000", 8) };
const BORDES_GRISES = { top: borde(GRIS_BORDE, 8), bottom: borde(GRIS_BORDE, 8), left: borde(GRIS_BORDE, 8), right: borde(GRIS_BORDE, 8) };
const SIN_BORDE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

// ── Tablas ───────────────────────────────────────────────────

const colorDe = (c: "verde" | "ambar") => (c === "verde" ? COLOR.verde : COLOR.ambar);
const claroDe = (c: "verde" | "ambar") => (c === "verde" ? COLOR.verdeClaro : COLOR.ambarClaro);

/**
 * Cómo está dimensionada cada tabla en el original. Cada una se ajustó a mano,
 * así que no hay una regla: ancho total, cuánto sobresale del margen izquierdo
 * (sangría negativa), el ancho de cada columna y la altura mínima de cada tipo
 * de fila, todo en veinteavos de punto.
 */
interface Diseno {
  ancho: number;
  sangria: number;
  /** El ancho de cada columna. Para los KPI —que tienen una columna por cantera— sólo la primera. */
  columnas: number[];
  alturaTitulo: number;
  alturaEncabezado: number;
  alturaFila: number;
  alturaTotal: number;
  /** El margen de las celdas de la barra de título: 100 en casi todas, 40 en las dos últimas. */
  margenTitulo: number;
  /** Tamaño de letra del encabezado de columnas, en puntos. */
  letraEncabezado: number;
  /** Letra de los datos, en puntos: 10 salvo en las tablas anchas. */
  letraDatos?: number;
  /** Margen de las celdas del encabezado y los datos: 100 salvo en las tablas anchas. */
  margenCelda?: number;
  /** Cómo se alinean las celdas de datos. */
  alineacion: "centrada" | "textoIzquierdaNumerosDerecha";
}

const DISENO: Record<string, Diseno> = {
  kpis: {
    ancho: 9825, sangria: -400, columnas: [3690],
    alturaTitulo: 365, alturaEncabezado: 125, alturaFila: 500, alturaTotal: 500,
    margenTitulo: 100, letraEncabezado: 10, alineacion: "centrada",
  },
  perforaciones: {
    ancho: 9930, sangria: 0, columnas: [1170, 975, 1230, 855, 840, 975, 975, 1455, 1455],
    alturaTitulo: 270, alturaEncabezado: 530, alturaFila: 500, alturaTotal: 530,
    margenTitulo: 100, letraEncabezado: 10, alineacion: "centrada",
  },
  voladuras: {
    ancho: 10050, sangria: -435, columnas: [1170, 1035, 1290, 1380, 1230, 1110, 1440, 1395],
    alturaTitulo: 770, alturaEncabezado: 530, alturaFila: 500, alturaTotal: 530,
    margenTitulo: 100, letraEncabezado: 10, alineacion: "textoIzquierdaNumerosDerecha",
  },
  bochones: {
    ancho: 10080, sangria: -375, columnas: [1080, 990, 1245, 1155, 975, 975, 825, 1410, 1425],
    alturaTitulo: 650, alturaEncabezado: 530, alturaFila: 500, alturaTotal: 530,
    margenTitulo: 100, letraEncabezado: 10, alineacion: "textoIzquierdaNumerosDerecha",
  },
  resumen: {
    ancho: 10125, sangria: -375, columnas: [1215, 1695, 1560, 1470, 1365, 1530, 1290],
    alturaTitulo: 499, alturaEncabezado: 646, alturaFila: 606, alturaTotal: 526,
    margenTitulo: 40, letraEncabezado: 10, alineacion: "centrada",
  },
  indicadores: {
    ancho: 10395, sangria: -620, columnas: [1005, 1095, 1035, 990, 1125, 960, 990, 1095, 1005, 1095],
    alturaTitulo: 564, alturaEncabezado: 300, alturaFila: 300, alturaTotal: 300,
    margenTitulo: 40, letraEncabezado: 9, alineacion: "centrada",
  },
  // El acarreo no está en el informe hecho a mano: se dimensiona con el mismo criterio que las tablas 2 y 5.
  "acarreo-origen": {
    ancho: 9930, sangria: 0, columnas: [4630, 2800, 2500],
    alturaTitulo: 500, alturaEncabezado: 530, alturaFila: 440, alturaTotal: 530,
    margenTitulo: 100, letraEncabezado: 10, alineacion: "centrada",
  },
  "acarreo-material": {
    ancho: 9930, sangria: 0, columnas: [4630, 2800, 2500],
    alturaTitulo: 500, alturaEncabezado: 530, alturaFila: 440, alturaTotal: 530,
    margenTitulo: 100, letraEncabezado: 10, alineacion: "centrada",
  },
  // Una columna por origen (hasta nueve): igual de ancha que la tabla 6, con letra y márgenes más chicos
  "acarreo-matriz": {
    ancho: 10395, sangria: -620, columnas: [1850],
    alturaTitulo: 564, alturaEncabezado: 300, alturaFila: 360, alturaTotal: 360,
    margenTitulo: 40, letraEncabezado: 9, letraDatos: 9, margenCelda: 60, alineacion: "centrada",
  },
};

/** Los títulos largos del informe hecho a mano, que difieren de los de la planilla. */
function tituloDeTabla(tabla: Tabla, periodo: Periodo): string {
  switch (tabla.id) {
    case "resumen":
      return `Tabla 5. Presenta una matriz económica que distribuye los costos totales del ${periodo.palabra} entre las canteras clasificándolos en cuatro categorías de gasto.`;
    case "indicadores":
      return "Tabla 6. Se ve reflejado un análisis comparativo del consumo de explosivos y los costos asociados por tonelada para cada cantera.";
    default:
      return tabla.titulo;
  }
}

/** El ancho de cada columna: el del original, o, en los KPI, la primera fija y el resto repartido en partes iguales. */
function anchosDeColumna(tabla: Tabla, d: Diseno): number[] {
  const n = Math.max(tabla.columnas.length, 1);
  if (d.columnas.length === n) return d.columnas;
  const [primera] = d.columnas;
  const resto = Math.floor((d.ancho - primera) / Math.max(n - 1, 1));
  const anchos = [primera, ...Array.from({ length: n - 1 }, () => resto)];
  anchos[n - 1] += d.ancho - anchos.reduce((s, a) => s + a, 0);
  return anchos;
}

function celda(opciones: {
  texto: string;
  ancho: number;
  fondo?: string;
  color?: string;
  negrita?: boolean;
  italica?: boolean;
  /** En puntos; sin esto, los 11 de la letra por defecto del documento. */
  letra?: number;
  /** Interlineado: 276 (1,15) en las tablas del cuerpo, 240 (simple) en las del encabezado y el pie, como en el original. */
  interlineado?: number;
  alineacion?: (typeof AlignmentType)[keyof typeof AlignmentType];
  columnas?: number;
  margen?: number;
  vertical?: typeof VerticalAlign.TOP | typeof VerticalAlign.CENTER;
  bordes?: typeof BORDES_GRISES;
}): TableCell {
  const m = opciones.margen ?? 100;
  return new TableCell({
    width: { size: opciones.ancho, type: WidthType.DXA },
    columnSpan: opciones.columnas,
    verticalAlign: opciones.vertical ?? VerticalAlign.TOP,
    borders: opciones.bordes ?? BORDES_GRISES,
    margins: { top: m, bottom: m, left: m, right: m },
    shading: opciones.fondo ? { type: ShadingType.CLEAR, color: "auto", fill: opciones.fondo } : undefined,
    children: [
      new Paragraph({
        alignment: opciones.alineacion ?? AlignmentType.CENTER,
        spacing: { before: 0, after: 0, line: opciones.interlineado ?? 276 },
        children: [
          new TextRun({
            text: opciones.texto,
            font: FUENTE,
            size: pt(opciones.letra ?? 11),
            bold: opciones.negrita,
            italics: opciones.italica,
            color: opciones.color ?? GRIS_TEXTO,
          }),
        ],
      }),
    ],
  });
}

const alturaMinima = (valor: number) => ({ value: valor, rule: HeightRule.ATLEAST });

/** Una tabla del informe: barra de título, encabezado del color de su sección, cebra, y totales a todo color. */
export function tablaDelDoc(tabla: Tabla, periodo: Periodo): Table {
  const d = DISENO[tabla.id];
  const color = colorDe(tabla.color);
  const claro = claroDe(tabla.color);
  const anchos = anchosDeColumna(tabla, d);
  const n = Math.max(tabla.columnas.length, 1);

  // Los bordes están en cada celda (grises, de 1 pt); la tabla no lleva los suyos.
  const opcionesDeTabla = {
    width: { size: d.ancho, type: WidthType.DXA },
    indent: { size: d.sangria, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: { top: SIN_BORDE, bottom: SIN_BORDE, left: SIN_BORDE, right: SIN_BORDE, insideHorizontal: SIN_BORDE, insideVertical: SIN_BORDE },
  } as const;

  const filaDeTitulo = new TableRow({
    cantSplit: true,
    height: alturaMinima(d.alturaTitulo),
    children: [
      celda({
        texto: tituloDeTabla(tabla, periodo),
        ancho: d.ancho,
        columnas: n,
        fondo: color,
        color: "FFFFFF",
        negrita: true,
        margen: d.margenTitulo,
        vertical: VerticalAlign.CENTER,
      }),
    ],
  });

  if (tabla.filas.length === 0) {
    return new Table({
      ...opcionesDeTabla,
      columnWidths: [d.ancho],
      rows: [
        filaDeTitulo,
        new TableRow({
          children: [celda({ texto: tabla.vacio, ancho: d.ancho, columnas: n, italica: true, color: COLOR.textoSubtitulo, letra: 10 })],
        }),
      ],
    });
  }

  const encabezado = new TableRow({
    tableHeader: true,
    cantSplit: true,
    height: alturaMinima(d.alturaEncabezado),
    children: tabla.columnas.map((c, i) =>
      celda({ texto: c.titulo, ancho: anchos[i], fondo: color, color: "FFFFFF", negrita: true, letra: d.letraEncabezado, margen: d.margenCelda }),
    ),
  });

  let indiceDeDato = 0;
  const filas = tabla.filas.map((fila) => {
    const esTotal = fila.tipo === "total";
    const esSubtotal = fila.tipo === "subtotal";
    const fondo = esTotal ? colorDe(tabla.colorTotal) : esSubtotal ? claro : indiceDeDato % 2 === 1 ? claro : "FFFFFF";
    if (fila.tipo === "dato") indiceDeDato++;

    return new TableRow({
      cantSplit: true,
      height: alturaMinima(esTotal ? d.alturaTotal : d.alturaFila),
      children: fila.celdas.map((valor, i) => {
        const { v, f, negrita } = resolverCelda(valor, tabla.columnas[i]);
        const primera = i === 0;
        const ultima = i === fila.celdas.length - 1;

        // En los KPI el nombre del indicador va en verde y la columna TOTAL en negrita; en las
        // tablas de indicadores y de resumen, la cantera lleva el color de su tabla.
        const enNegrita =
          esTotal || esSubtotal || negrita || (primera && !!tabla.negritaPrimeraColumna) || (tabla.id === "kpis" && ultima);
        const colorTexto = esTotal
          ? "FFFFFF"
          : primera && tabla.id === "kpis"
            ? COLOR.verde
            : primera && tabla.negritaPrimeraColumna
              ? color
              : GRIS_TEXTO;

        // Voladuras y bochones: los dos primeros campos (código y cantera) a la izquierda, lo demás a la derecha.
        const alineacion =
          d.alineacion === "centrada" ? AlignmentType.CENTER : i < 2 ? AlignmentType.LEFT : AlignmentType.RIGHT;

        return celda({
          texto: mostrar(v, f),
          ancho: anchos[i],
          fondo,
          color: colorTexto,
          negrita: enNegrita,
          letra: d.letraDatos ?? 10,
          margen: d.margenCelda,
          alineacion,
        });
      }),
    });
  });

  return new Table({ ...opcionesDeTabla, columnWidths: anchos, rows: [filaDeTitulo, encabezado, ...filas] });
}

// ── Títulos de sección ───────────────────────────────────────

/** La lista numerada de los títulos: «1.», «2.»… y, un nivel más adentro, «3.1.», «3.2.»…, como en el original. */
const NUMERACION = "titulos";

/** "1.  Introducción": verde, 14 pt, en negrita, con una raya fina abajo. Es sólo el título: el texto lo escribe quien edita. */
function seccion(texto: string, saltoDeHoja: boolean): Paragraph {
  return new Paragraph({
    numbering: { reference: NUMERACION, level: 0 },
    pageBreakBefore: saltoDeHoja,
    keepNext: true,
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 200, after: 160 },
    indent: { left: 283, hanging: 360 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: AZUL_RAYA, space: 4 } },
    children: [new TextRun({ text: texto, font: FUENTE, size: pt(14), bold: true, color: VERDE_TITULO })],
  });
}

/** "3.1.  Perforaciones": el subtítulo, 12 pt, en un verde más claro. */
function subseccion(texto: string, saltoDeHoja: boolean): Paragraph {
  return new Paragraph({
    numbering: { reference: NUMERACION, level: 1 },
    pageBreakBefore: saltoDeHoja,
    keepNext: true,
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 200 },
    indent: { left: 567, hanging: 360 },
    children: [new TextRun({ text: texto, font: FUENTE, size: pt(12), bold: true, color: VERDE_SUBTITULO })],
  });
}

/** "3.3 Bochones": en el original este subtítulo está escrito a mano, sin la lista, y sin punto después del número. */
function subseccionEscrita(texto: string, saltoDeHoja: boolean): Paragraph {
  return new Paragraph({
    pageBreakBefore: saltoDeHoja,
    keepNext: true,
    alignment: AlignmentType.JUSTIFIED,
    spacing: { after: 320 },
    children: [new TextRun({ text: texto, font: FUENTE, size: pt(12), bold: true, color: VERDE_SUBTITULO })],
  });
}

// ── Gráficos ─────────────────────────────────────────────────

/**
 * Cuánto mide cada gráfico en el documento, en píxeles a 96 por pulgada: los
 * del original, que son imágenes de 860 × 570 achicadas a mano a cada tamaño.
 */
const TAMANO_DE_GRAFICO: Record<string, { ancho: number; alto: number }> = {
  "ton-por-metro": { ancho: 561, alto: 372 },
  toneladas: { ancho: 531, alto: 352 },
  "costo-total": { ancho: 463, alto: 307 },
  composicion: { ancho: 602, alto: 399 },
  "usd-por-ton": { ancho: 469, alto: 311 },
};

function imagenDelGrafico(png: Buffer, id: string, saltoDePagina: boolean): Paragraph {
  const t = TAMANO_DE_GRAFICO[id] ?? { ancho: 520, alto: 345 };
  return new Paragraph({
    pageBreakBefore: saltoDePagina,
    alignment: AlignmentType.CENTER,
    spacing: { after: 320 },
    children: [
      new ImageRun({
        type: "png",
        data: png,
        transformation: { width: t.ancho, height: t.alto },
        altText: { title: id, description: id, name: id },
      }),
    ],
  });
}

// ── Encabezado y pie ─────────────────────────────────────────

/** Un párrafo vacío: el original tiene uno antes y otro después de la tabla del encabezado. */
const parrafoVacio = () => new Paragraph({ run: { font: "Arial", size: pt(11) }, children: [] });

function celdaDelEncabezado(texto: string, ancho: number, letra?: number): TableCell {
  return celda({ texto, ancho, letra, color: "000000", bordes: BORDES_NEGROS, interlineado: 240 });
}

function encabezado(periodo: Periodo, vigencia: string): Header {
  const anchos = [2610, 1980, 2310, 3330]; // suman 10230, más ancho que el texto: la tabla sobresale a los dos lados
  const total = anchos.reduce((s, a) => s + a, 0);

  const logo = new TableCell({
    width: { size: anchos[0], type: WidthType.DXA },
    verticalAlign: VerticalAlign.TOP,
    borders: BORDES_NEGROS,
    margins: { top: 100, bottom: 100, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 0, line: 240 },
        children: [
          new ImageRun({
            type: "png",
            data: Buffer.from(LOGO_BASE64, "base64"),
            transformation: { width: LOGO_ANCHO_EN_DOC_PX, height: LOGO_ALTO_EN_DOC_PX },
            altText: { title: "Logo", description: "POLYSAN S.A. / POLCECAL S.A.", name: "logo" },
          }),
        ],
      }),
    ],
  });

  const titulo = celda({
    texto: periodo.tituloDelEncabezado,
    ancho: total - anchos[0],
    columnas: 3,
    letra: 17,
    negrita: true,
    color: "000000",
    vertical: VerticalAlign.CENTER,
    bordes: BORDES_NEGROS,
    interlineado: 240,
  });

  // "Página 1 de 8": campos de Word, que Google convierte en el número de página y el total.
  // (El original escribe el total a mano —«de 10»—; acá lo calcula el documento.)
  const pagina = new TableCell({
    width: { size: anchos[3], type: WidthType.DXA },
    verticalAlign: VerticalAlign.TOP,
    borders: BORDES_NEGROS,
    margins: { top: 100, bottom: 100, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0, line: 240 },
        children: [
          new TextRun({ children: ["Página ", PageNumber.CURRENT, " de ", PageNumber.TOTAL_PAGES], font: FUENTE, size: pt(12), color: "000000" }),
        ],
      }),
    ],
  });

  return new Header({
    children: [
      parrafoVacio(),
      new Table({
        width: { size: total, type: WidthType.DXA },
        alignment: AlignmentType.CENTER,
        columnWidths: anchos,
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({ height: alturaMinima(920), children: [logo, titulo] }),
          new TableRow({
            height: alturaMinima(180),
            children: [
              celdaDelEncabezado(`Vigencia ${vigencia}`, anchos[0], 12),
              celdaDelEncabezado("Rev. 00", anchos[1], 12),
              // Sin tamaño propio en el original: sale con los 11 pt por defecto, un punto menos que sus vecinas
              celdaDelEncabezado("Área - Cantera", anchos[2]),
              pagina,
            ],
          }),
        ],
      }),
      parrafoVacio(),
    ],
  });
}

/** El pie con las tres firmas, repetido en cada hoja: 9600 de ancho, corrido 270 a la izquierda. */
function pie(): Footer {
  const anchos = [3105, 3270, 3225];
  const firmas = ["Elaboró", "Revisó", "Aprobó"];
  return new Footer({
    children: [
      new Table({
        width: { size: 9600, type: WidthType.DXA },
        indent: { size: -270, type: WidthType.DXA },
        columnWidths: anchos,
        layout: TableLayoutType.FIXED,
        rows: [
          new TableRow({
            height: alturaMinima(900),
            children: anchos.map((a) => celda({ texto: "", ancho: a, margen: 0, bordes: BORDES_NEGROS, interlineado: 240 })),
          }),
          new TableRow({
            children: firmas.map((f, i) => celda({ texto: f, ancho: anchos[i], margen: 0, color: "000000", bordes: BORDES_NEGROS, interlineado: 240 })),
          }),
        ],
      }),
    ],
  });
}

// ── El documento ─────────────────────────────────────────────

export interface EntradaDelDocx {
  completo: InformeCompleto;
  /** Los PNG de los gráficos, por el `id` del gráfico. Los que falten se saltean. */
  graficos: Record<string, Buffer>;
  /** El día de la vigencia, "11/11/2026": el de la generación. */
  vigencia: string;
}

/** Un párrafo vacío de un punto de alto que empieza una hoja nueva (una tabla no lleva `pageBreakBefore`). */
const saltoDeHoja = () =>
  new Paragraph({
    pageBreakBefore: true,
    spacing: { before: 0, after: 0, line: 20, lineRule: "exact" },
    run: { size: 2 },
    children: [],
  });

/** La advertencia sobre datos dudosos de una tabla, en chico y en cursiva, pegada debajo de ella. */
const avisoDeTabla = (texto: string) =>
  new Paragraph({
    spacing: { before: 0, after: 160 },
    children: [new TextRun({ text: `Aviso: ${texto}`, font: FUENTE, size: pt(9), italics: true, color: "888888" })],
  });

/** Una tabla, su aviso si lo tiene, y un renglón vacío (Word pega dos tablas consecutivas en una). */
const conAire = (t: Table, aviso?: string): (Table | Paragraph)[] => [
  t,
  ...(aviso ? [avisoDeTabla(aviso)] : []),
  new Paragraph({ spacing: { after: 160 }, children: [] }),
];

type Elemento =
  | { tipo: "seccion"; texto: string; hojaNueva: boolean; lugarParaEscribir?: boolean; soloConAcarreo?: boolean }
  | { tipo: "subseccion"; texto: string; hojaNueva: boolean }
  | { tipo: "subseccionEscrita"; texto: string; hojaNueva: boolean }
  | { tipo: "tabla"; id: string; hojaNueva: boolean }
  | { tipo: "grafico"; id: string; hojaNueva: boolean };

/**
 * El orden del informe hecho a mano, con sus títulos y sus saltos de hoja.
 * Debajo de «Introducción» y de «Conclusión» queda un renglón libre para
 * escribir; las secciones con tabla o gráfico no lo necesitan.
 */
const ORDEN: Elemento[] = [
  { tipo: "seccion", texto: "Introducción", hojaNueva: false, lugarParaEscribir: true },
  { tipo: "seccion", texto: "Resumen ejecutivo (KPIs Gerenciales)", hojaNueva: false },
  { tipo: "tabla", id: "kpis", hojaNueva: false },
  { tipo: "seccion", texto: "Detalles de operaciones", hojaNueva: false },
  { tipo: "subseccion", texto: "Perforaciones", hojaNueva: false },
  { tipo: "tabla", id: "perforaciones", hojaNueva: false },
  { tipo: "subseccion", texto: "Voladuras", hojaNueva: true },
  { tipo: "tabla", id: "voladuras", hojaNueva: false },
  { tipo: "grafico", id: "ton-por-metro", hojaNueva: true },
  { tipo: "grafico", id: "toneladas", hojaNueva: true },
  { tipo: "subseccionEscrita", texto: "3.3 Bochones ", hojaNueva: true },
  { tipo: "tabla", id: "bochones", hojaNueva: false },
  { tipo: "seccion", texto: "Resumen de costos por cantera.", hojaNueva: true },
  { tipo: "tabla", id: "resumen", hojaNueva: false },
  { tipo: "grafico", id: "costo-total", hojaNueva: false },
  { tipo: "grafico", id: "composicion", hojaNueva: true },
  { tipo: "tabla", id: "indicadores", hojaNueva: true },
  { tipo: "grafico", id: "usd-por-ton", hojaNueva: false },
  { tipo: "seccion", texto: "Acarreo", hojaNueva: true, soloConAcarreo: true },
  { tipo: "tabla", id: "acarreo-origen", hojaNueva: false },
  { tipo: "tabla", id: "acarreo-material", hojaNueva: false },
  { tipo: "tabla", id: "acarreo-matriz", hojaNueva: false },
  { tipo: "seccion", texto: "Conclusión", hojaNueva: true, lugarParaEscribir: true },
];

export async function armarDocxDelInforme(entrada: EntradaDelDocx): Promise<Buffer> {
  const { completo, graficos, vigencia } = entrada;
  const periodo = periodoDelInforme(completo.desde, completo.hasta);

  const hijos: (Paragraph | Table)[] = [];
  for (const el of ORDEN) {
    // Una hoja nueva no se pide en el primer elemento del documento: dejaría una hoja en blanco.
    const salto = el.hojaNueva && hijos.length > 0;

    // Sin las tablas de acarreo no hay sección: un título solo, sin nada abajo, parecería un acarreo vacío.
    if (el.tipo === "seccion" && el.soloConAcarreo && !completo.acarreo) continue;

    if (el.tipo === "seccion") {
      hijos.push(seccion(el.texto, salto));
      // El renglón libre para escribir, donde el modelo lleva el párrafo
      if (el.lugarParaEscribir) hijos.push(new Paragraph({ spacing: { after: 240 }, children: [] }));
    } else if (el.tipo === "subseccion") {
      hijos.push(subseccion(el.texto, salto));
    } else if (el.tipo === "subseccionEscrita") {
      hijos.push(subseccionEscrita(el.texto, salto));
    } else if (el.tipo === "tabla") {
      const t = [...completo.tablas, ...(completo.acarreo ?? [])].find((x) => x.id === el.id);
      if (!t) continue;
      if (salto) hijos.push(saltoDeHoja());
      // Sólo las advertencias sobre datos dudosos viajan al Doc; las aclaraciones (`nota`) quedan en pantalla.
      hijos.push(...conAire(tablaDelDoc(t, periodo), t.filas.length > 0 ? t.aviso : undefined));
    } else {
      const png = graficos[el.id];
      if (!png) continue;
      hijos.push(imagenDelGrafico(png, el.id, salto));
    }
  }

  const doc = new Document({
    creator: "SdG",
    title: periodo.nombreDelArchivo,
    styles: {
      // El original deja la letra por defecto en Arial y se la cambia a cada texto; acá el defecto ya es
      // Google Sans, para que lo que se escriba después en el Doc salga con la misma letra.
      default: { document: { run: { font: FUENTE, size: pt(11) }, paragraph: { spacing: { line: 276 } } } },
    },
    numbering: {
      config: [
        {
          reference: NUMERACION,
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.RIGHT,
              style: {
                paragraph: { indent: { left: 283, hanging: 360 } },
                run: { font: FUENTE, size: pt(14), bold: true, color: VERDE_TITULO },
              },
            },
            {
              level: 1,
              format: LevelFormat.DECIMAL,
              text: "%1.%2.",
              alignment: AlignmentType.RIGHT,
              style: {
                paragraph: { indent: { left: 567, hanging: 360 } },
                run: { font: FUENTE, size: pt(12), bold: true, color: VERDE_SUBTITULO },
              },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGINA.ancho, height: PAGINA.alto },
            margin: { top: MARGEN, bottom: MARGEN, left: MARGEN, right: MARGEN, header: 624, footer: 720 },
          },
        },
        headers: { default: encabezado(periodo, vigencia) },
        footers: { default: pie() },
        children: hijos,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
