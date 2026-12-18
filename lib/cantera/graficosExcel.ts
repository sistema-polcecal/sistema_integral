/**
 * Gráficos **nativos** de Excel dentro de un `.xlsx` que ya armó `exceljs`.
 *
 * `exceljs` no sabe escribir gráficos, y pegar una imagen no sería un gráfico:
 * sería una foto que no se puede editar ni cambia si se corrige un número. Un
 * `.xlsx` es un zip de XML, así que se le agregan a mano las tres piezas que
 * Excel necesita —el dibujo de la hoja, un XML por gráfico y las relaciones
 * entre ellos— y los gráficos quedan leyendo de las celdas, como en la planilla
 * de Google.
 *
 * Se arma el XML con cuidado de respetar el ORDEN de los elementos del esquema
 * (CT_BarChart, CT_PieChart, CT_DLbls…): Excel no es tolerante, y un elemento
 * fuera de lugar no da un error de lectura sino el cartel "encontramos un
 * problema con el contenido" y un archivo sin gráficos.
 */

import JSZip from "jszip";
import type { BloqueDeDatos, GraficoDelInforme } from "./informeTablas";

const NS_C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_XDR = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";

/** 1 px = 9525 EMU. Los gráficos de la planilla miden 430 × 285 px. */
const EMU_POR_PX = 9525;
export const ANCHO_GRAFICO_PX = 430;
export const ALTO_GRAFICO_PX = 285;

const FUENTE = "Arial";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** El número de columna (1 = A) como letras: 14 → "N". */
export function letraDeColumna(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

// ── Dónde está cada bloque de datos en la hoja ──────────────

export interface UbicacionDelBloque {
  /** Fila (1 = primera) del encabezado del bloque. */
  filaEncabezado: number;
  /** Columna (1 = A) de la primera columna del bloque: la de las canteras. */
  columna: number;
}

function refAbsoluta(hoja: string, col: number, fila: number): string {
  return `'${hoja.replace(/'/g, "''")}'!$${letraDeColumna(col)}$${fila}`;
}

function refRango(hoja: string, col: number, desde: number, hasta: number): string {
  return `${refAbsoluta(hoja, col, desde)}:$${letraDeColumna(col)}$${hasta}`;
}

// ── Piezas de XML ───────────────────────────────────────────

function relleno(color: string): string {
  return `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
}

function propiedadesDeTexto(tamanio: number, color: string, negrita = false): string {
  return `<a:defRPr sz="${tamanio}" b="${negrita ? 1 : 0}">${relleno(color)}<a:latin typeface="${FUENTE}"/></a:defRPr>`;
}

function txPr(tamanio: number, color: string, rotacion?: number): string {
  const rot = rotacion !== undefined ? ` rot="${rotacion}" vert="horz"` : "";
  return `<c:txPr><a:bodyPr${rot}/><a:lstStyle/><a:p><a:pPr>${propiedadesDeTexto(tamanio, color)}</a:pPr><a:endParaRPr lang="es-AR"/></a:p></c:txPr>`;
}

function titulo(texto: string, tamanio: number, color: string, negrita: boolean, rotacion?: number): string {
  const rot = rotacion !== undefined ? ` rot="${rotacion}" vert="horz"` : "";
  return (
    `<c:title><c:tx><c:rich><a:bodyPr${rot}/><a:lstStyle/><a:p><a:pPr>${propiedadesDeTexto(tamanio, color, negrita)}</a:pPr>` +
    `<a:r><a:rPr lang="es-AR" sz="${tamanio}" b="${negrita ? 1 : 0}">${relleno(color)}<a:latin typeface="${FUENTE}"/></a:rPr><a:t>${esc(texto)}</a:t></a:r></a:p></c:rich></c:tx>` +
    `<c:overlay val="0"/></c:title>`
  );
}

function cacheDeTextos(valores: string[]): string {
  return (
    `<c:strCache><c:ptCount val="${valores.length}"/>` +
    valores.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join("") +
    `</c:strCache>`
  );
}

function cacheDeNumeros(valores: (number | null)[]): string {
  return (
    `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${valores.length}"/>` +
    valores.map((v, i) => (v === null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join("") +
    `</c:numCache>`
  );
}

function etiquetasDeDatos(opciones: { posicion: "outEnd" | "ctr" | "bestFit"; porcentaje?: boolean; formato?: string }): string {
  return (
    `<c:dLbls>` +
    (opciones.formato ? `<c:numFmt formatCode="${esc(opciones.formato)}" sourceLinked="0"/>` : "") +
    `<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>` +
    txPr(900, "444444") +
    `<c:dLblPos val="${opciones.posicion}"/>` +
    `<c:showLegendKey val="0"/><c:showVal val="${opciones.porcentaje ? 0 : 1}"/><c:showCatName val="0"/>` +
    `<c:showSerName val="0"/><c:showPercent val="${opciones.porcentaje ? 1 : 0}"/><c:showBubbleSize val="0"/>` +
    `</c:dLbls>`
  );
}

interface Serie {
  nombre: string;
  refNombre: string;
  refCategorias: string;
  refValores: string;
  categorias: string[];
  valores: (number | null)[];
}

function seriesDelBloque(hoja: string, ubicacion: UbicacionDelBloque, datos: BloqueDeDatos): Serie[] {
  const n = datos.filas.length;
  const primera = ubicacion.filaEncabezado + 1;
  const ultima = ubicacion.filaEncabezado + n;
  const categorias = datos.filas.map((f) => String(f[0] ?? ""));
  return datos.encabezados.slice(1).map((nombre, j) => ({
    nombre,
    refNombre: refAbsoluta(hoja, ubicacion.columna + 1 + j, ubicacion.filaEncabezado),
    refCategorias: refRango(hoja, ubicacion.columna, primera, ultima),
    refValores: refRango(hoja, ubicacion.columna + 1 + j, primera, ultima),
    categorias,
    valores: datos.filas.map((f) => {
      const v = f[1 + j];
      return typeof v === "number" && isFinite(v) ? v : null;
    }),
  }));
}

function xmlDeSerie(s: Serie, i: number, color: string | null, etiquetas: string | null, esTorta: boolean, coloresTajadas: string[]): string {
  const dPt = esTorta
    ? s.categorias
        .map(
          (_, k) =>
            `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${relleno(coloresTajadas[k % coloresTajadas.length])}` +
            `<a:ln w="19050">${relleno("FFFFFF")}</a:ln></c:spPr></c:dPt>`
        )
        .join("")
    : "";
  return (
    `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>` +
    `<c:tx><c:strRef><c:f>${esc(s.refNombre)}</c:f>${cacheDeTextos([s.nombre])}</c:strRef></c:tx>` +
    (color ? `<c:spPr>${relleno(color)}</c:spPr>` : "") +
    (esTorta ? "" : `<c:invertIfNegative val="0"/>`) +
    dPt +
    (etiquetas ?? "") +
    `<c:cat><c:strRef><c:f>${esc(s.refCategorias)}</c:f>${cacheDeTextos(s.categorias)}</c:strRef></c:cat>` +
    `<c:val><c:numRef><c:f>${esc(s.refValores)}</c:f>${cacheDeNumeros(s.valores)}</c:numRef></c:val>` +
    `</c:ser>`
  );
}

const ID_EJE_CATEGORIAS = 500000001;
const ID_EJE_VALORES = 500000002;

function ejes(opciones: { horizontal: boolean; ejeTitulo?: string }): string {
  const { horizontal, ejeTitulo } = opciones;
  // En una barra horizontal las categorías van a la izquierda y los valores
  // abajo; en columnas, al revés. Google Sheets lista la primera categoría
  // ARRIBA en una barra horizontal, y Excel la pone abajo: se invierte el eje
  // de categorías y el de valores se cruza en el máximo para que siga abajo.
  const catPos = horizontal ? "l" : "b";
  const valPos = horizontal ? "b" : "l";
  const tituloValores = ejeTitulo ? titulo(ejeTitulo, 1000, "666666", false, horizontal ? undefined : -5400000) : "";
  return (
    `<c:catAx><c:axId val="${ID_EJE_CATEGORIAS}"/>` +
    `<c:scaling><c:orientation val="${horizontal ? "maxMin" : "minMax"}"/></c:scaling>` +
    `<c:delete val="0"/><c:axPos val="${catPos}"/>` +
    `<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
    `<c:spPr><a:ln w="9525">${relleno("BDBDBD")}</a:ln></c:spPr>` +
    txPr(900, "666666") +
    `<c:crossAx val="${ID_EJE_VALORES}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
    `<c:valAx><c:axId val="${ID_EJE_VALORES}"/>` +
    `<c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:delete val="0"/><c:axPos val="${valPos}"/>` +
    `<c:majorGridlines><c:spPr><a:ln w="9525">${relleno("E0E0E0")}</a:ln></c:spPr></c:majorGridlines>` +
    tituloValores +
    `<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
    `<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>` +
    txPr(900, "666666") +
    `<c:crossAx val="${ID_EJE_CATEGORIAS}"/><c:crosses val="${horizontal ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`
  );
}

/** El XML completo de un gráfico (`xl/charts/chartN.xml`). */
export function xmlDeGrafico(g: GraficoDelInforme, hoja: string, ubicacion: UbicacionDelBloque): string {
  const series = seriesDelBloque(hoja, ubicacion, g.datos);
  let area: string;
  let leyenda = "";

  if (g.tipo === "torta") {
    const etiquetas = g.etiquetas ? etiquetasDeDatos({ posicion: "bestFit", porcentaje: true, formato: "0.0%" }) : null;
    area =
      `<c:pieChart><c:varyColors val="1"/>` +
      series.map((s, i) => xmlDeSerie(s, i, null, etiquetas, true, g.colores)).join("") +
      `<c:firstSliceAng val="0"/></c:pieChart>`;
    leyenda = `<c:legend><c:legendPos val="r"/><c:overlay val="0"/>${txPr(900, "444444")}</c:legend>`;
  } else {
    const apilado = g.tipo === "columnasApiladas";
    const horizontal = g.tipo === "barras";
    // Las etiquetas de una barra van afuera; en una columna apilada, no hay
    // "afuera" (Excel rechaza `outEnd` en apiladas), así que van al centro.
    const etiquetas = g.etiquetas
      ? etiquetasDeDatos({ posicion: apilado ? "ctr" : "outEnd", formato: "#,##0.##" })
      : null;
    area =
      `<c:barChart><c:barDir val="${horizontal ? "bar" : "col"}"/><c:grouping val="${apilado ? "stacked" : "clustered"}"/><c:varyColors val="0"/>` +
      series.map((s, i) => xmlDeSerie(s, i, g.colores[i % g.colores.length], etiquetas, false, [])).join("") +
      `<c:gapWidth val="${apilado ? 80 : 60}"/>` +
      (apilado ? `<c:overlap val="100"/>` : "") +
      `<c:axId val="${ID_EJE_CATEGORIAS}"/><c:axId val="${ID_EJE_VALORES}"/></c:barChart>` +
      ejes({ horizontal, ejeTitulo: g.ejeTitulo });
    if (series.length > 1) leyenda = `<c:legend><c:legendPos val="b"/><c:overlay val="0"/>${txPr(900, "444444")}</c:legend>`;
  }

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">` +
    `<c:roundedCorners val="0"/>` +
    `<c:chart>` +
    titulo(g.titulo, 1400, "444444", true) +
    `<c:autoTitleDeleted val="0"/>` +
    `<c:plotArea><c:layout/>${area}</c:plotArea>` +
    leyenda +
    `<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>` +
    `</c:chart>` +
    `<c:spPr>${relleno("FFFFFF")}<a:ln w="9525">${relleno("D9D9D9")}</a:ln></c:spPr>` +
    txPr(900, "444444") +
    `</c:chartSpace>`
  );
}

// ── El dibujo de la hoja ────────────────────────────────────

export interface GraficoEnHoja {
  grafico: GraficoDelInforme;
  /** Dónde están sus datos en la hoja. */
  datos: UbicacionDelBloque;
  /** Esquina superior izquierda del gráfico: columna y fila en base 0. */
  columna: number;
  fila: number;
}

function xmlDeDibujo(graficos: GraficoEnHoja[]): string {
  const anclas = graficos
    .map(
      (g, i) =>
        `<xdr:oneCellAnchor>` +
        `<xdr:from><xdr:col>${g.columna}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${g.fila}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
        `<xdr:ext cx="${ANCHO_GRAFICO_PX * EMU_POR_PX}" cy="${ALTO_GRAFICO_PX * EMU_POR_PX}"/>` +
        `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="${esc(g.grafico.titulo)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
        `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
        `<a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="rId${i + 1}"/></a:graphicData></a:graphic>` +
        `</xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}">${anclas}</xdr:wsDr>`;
}

function relacionesDelDibujo(n: number): string {
  const rels = Array.from(
    { length: n },
    (_, i) => `<Relationship Id="rId${i + 1}" Type="${NS_R}/chart" Target="../charts/chart${i + 1}.xml"/>`
  ).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`;
}

/**
 * Le agrega los gráficos a un `.xlsx` ya armado (el buffer que devuelve
 * `exceljs`), en la primera hoja. No toca nada de lo que ya tiene.
 */
export async function agregarGraficos(
  xlsx: Buffer | ArrayBuffer | Uint8Array,
  nombreDeHoja: string,
  graficos: GraficoEnHoja[]
): Promise<Buffer> {
  if (graficos.length === 0) return Buffer.from(xlsx as ArrayBuffer);

  const zip = await JSZip.loadAsync(xlsx);
  const rutaHoja = "xl/worksheets/sheet1.xml";
  const hoja = zip.file(rutaHoja);
  if (!hoja) throw new Error("El .xlsx no tiene la hoja esperada (xl/worksheets/sheet1.xml).");
  if (zip.file("xl/drawings/drawing1.xml")) throw new Error("El .xlsx ya tiene un dibujo: esta función arma el primero.");

  graficos.forEach((g, i) => {
    zip.file(`xl/charts/chart${i + 1}.xml`, xmlDeGrafico(g.grafico, nombreDeHoja, g.datos));
  });
  zip.file("xl/drawings/drawing1.xml", xmlDeDibujo(graficos));
  zip.file("xl/drawings/_rels/drawing1.xml.rels", relacionesDelDibujo(graficos.length));

  // La hoja apunta a su dibujo: <drawing> va después de pageSetup y antes de
  // cualquier legacyDrawing / tableParts / extLst — acá no hay, así que va al final.
  let xmlHoja = await hoja.async("string");
  if (/<drawing\b/.test(xmlHoja)) throw new Error("La hoja ya tiene un <drawing>.");
  xmlHoja = xmlHoja.replace(/<\/worksheet>\s*$/, `<drawing r:id="rIdDibujo1"/></worksheet>`);
  zip.file(rutaHoja, xmlHoja);

  const rutaRels = "xl/worksheets/_rels/sheet1.xml.rels";
  const relDibujo = `<Relationship Id="rIdDibujo1" Type="${NS_R}/drawing" Target="../drawings/drawing1.xml"/>`;
  const relsExistentes = zip.file(rutaRels);
  if (relsExistentes) {
    const previo = await relsExistentes.async("string");
    zip.file(rutaRels, previo.replace("</Relationships>", `${relDibujo}</Relationships>`));
  } else {
    zip.file(
      rutaRels,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relDibujo}</Relationships>`
    );
  }

  const tipos = zip.file("[Content_Types].xml");
  if (!tipos) throw new Error("El .xlsx no tiene [Content_Types].xml.");
  const overrides =
    `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` +
    graficos
      .map((_, i) => `<Override PartName="/xl/charts/chart${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`)
      .join("");
  zip.file("[Content_Types].xml", (await tipos.async("string")).replace("</Types>", `${overrides}</Types>`));

  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
