/**
 * El `.xlsx` del informe de cantera: **la misma hoja** `INFORME <MES> <AÑO>` de
 * la planilla "CONTROL DE CANTERAS" —las siete tablas apiladas con sus
 * colores, los bloques de datos a la derecha y los seis gráficos debajo—,
 * armada a partir de `InformeCompleto`, o sea de lo mismo que dibuja la
 * pantalla.
 *
 * Se escribe con `exceljs` (la `xlsx`/SheetJS gratuita del resto del repo no
 * pinta celdas al escribir) y los gráficos se agregan después con
 * `graficosExcel.ts`, porque `exceljs` no los sabe hacer.
 *
 * Los números van como números —no como el texto "USD $422,73"—, con el formato
 * de celda de la planilla, así que se pueden sumar y graficar.
 */

import ExcelJS from "exceljs";
import {
  COLOR,
  resolverCelda,
  type Formato,
  type InformeCompleto,
  type Tabla,
} from "./informeTablas";
import {
  agregarGraficos,
  ALTO_GRAFICO_PX,
  type GraficoEnHoja,
} from "./graficosExcel";

const argb = (rgb: string) => `FF${rgb}`;
const BLANCO = "FFFFFFFF";
const FUENTE = "Arial";

/** Los formatos de celda de la planilla. Los códigos son los de Excel (con punto decimal): cada uno los muestra según su idioma. */
const FORMATO_EXCEL: Record<Formato, string> = {
  texto: "@",
  fecha: "dd/mm/yyyy",
  entero: "#,##0",
  dec1: "#,##0.0",
  dec2: "#,##0.00",
  dec3: "#,##0.000",
  usd: '[<1000]"USD $"#,##0.00;"USD $"#,##0',
  ars: '"$ "#,##0',
  pct: "0.0%",
  general: "General",
};

/** El ancho de la planilla (145 px la primera columna, 120 px hasta la K, 100 después) en la unidad de Excel. */
const ANCHO_PRIMERA = 20.5;
const ANCHO_NORMAL = 16.5;
const ANCHO_ESTRECHA = 13.5;
const COLUMNAS_DEL_TITULO = 11; // A..K, como los títulos combinados de la planilla

/** Los bloques de datos de los gráficos arrancan en la columna N, como en la planilla. */
const COLUMNA_DE_BLOQUES = 14;

function rellenar(color: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb: argb(color) } };
}

function colorDe(c: "verde" | "ambar"): string {
  return c === "verde" ? COLOR.verde : COLOR.ambar;
}
function colorClaroDe(c: "verde" | "ambar"): string {
  return c === "verde" ? COLOR.verdeClaro : COLOR.ambarClaro;
}

/** "2026-11-06" → la fecha como valor de Excel (medianoche UTC: exceljs la pasa a serial sin correrla un día). */
function aFecha(iso: string): Date | string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : iso;
}

function escribirTitulo(ws: ExcelJS.Worksheet, fila: number, texto: string, color: string, columnas: number, tamanio = 10) {
  ws.mergeCells(fila, 1, fila, columnas);
  for (let c = 1; c <= columnas; c++) ws.getCell(fila, c).fill = rellenar(color);
  const celda = ws.getCell(fila, 1);
  celda.value = texto;
  celda.font = { name: FUENTE, size: tamanio, bold: true, color: { argb: BLANCO } };
  celda.alignment = { vertical: "middle", wrapText: true };
  // Un título combinado no se auto-ajusta: los largos (la Tabla 3) necesitan
  // una segunda línea.
  if (texto.length > 100) ws.getRow(fila).height = 28;
}

/** Escribe una tabla desde la fila `fila`; devuelve la primera fila libre después de ella. */
function escribirTabla(ws: ExcelJS.Worksheet, fila: number, tabla: Tabla): number {
  const color = colorDe(tabla.color);
  const claro = colorClaroDe(tabla.color);
  const ancho = Math.max(tabla.columnas.length, 1);

  escribirTitulo(ws, fila, tabla.titulo, color, ancho);
  fila++;

  if (tabla.filas.length === 0) {
    const c = ws.getCell(fila, 1);
    c.value = tabla.vacio;
    c.font = { name: FUENTE, size: 10, italic: true, color: { argb: argb(COLOR.textoSubtitulo) } };
    return fila + 1;
  }

  // Encabezado
  tabla.columnas.forEach((col, i) => {
    const c = ws.getCell(fila, i + 1);
    c.value = col.titulo;
    c.fill = rellenar(color);
    c.font = { name: FUENTE, size: 10, bold: true, color: { argb: BLANCO } };
    c.alignment = { horizontal: i === 0 ? "left" : "center", vertical: "middle", wrapText: true };
  });
  fila++;

  let indiceDeDato = 0;
  for (const f of tabla.filas) {
    const esDato = f.tipo === "dato";
    const colorFondo =
      f.tipo === "total" ? colorDe(tabla.colorTotal) : f.tipo === "subtotal" ? colorClaroDe(tabla.color) : indiceDeDato % 2 === 1 ? claro : "FFFFFF";
    f.celdas.forEach((valor, i) => {
      const { v, f: formato, negrita } = resolverCelda(valor, tabla.columnas[i]);
      const c = ws.getCell(fila, i + 1);
      if (v !== null && v !== "") c.value = formato === "fecha" && typeof v === "string" ? aFecha(v) : v;
      c.numFmt = FORMATO_EXCEL[formato];
      c.fill = rellenar(colorFondo);
      const enNegrita = f.tipo !== "dato" || negrita || (i === 0 && !!tabla.negritaPrimeraColumna);
      c.font = {
        name: FUENTE,
        size: 10,
        bold: enNegrita,
        color: { argb: f.tipo === "total" ? BLANCO : argb(COLOR.textoDato) },
      };
      c.alignment = { horizontal: i === 0 ? "left" : typeof v === "string" && formato === "texto" ? "center" : "right", vertical: "middle" };
    });
    if (esDato) indiceDeDato++;
    fila++;
  }

  if (tabla.nota) {
    ws.mergeCells(fila, 1, fila, COLUMNAS_DEL_TITULO);
    const c = ws.getCell(fila, 1);
    c.value = tabla.nota;
    c.font = { name: FUENTE, size: 9, italic: true, color: { argb: argb(COLOR.textoSubtitulo) } };
    c.alignment = { wrapText: true, vertical: "top" };
    ws.getRow(fila).height = 38;
    fila++;
  }
  return fila;
}

export async function armarExcelDelInforme(informe: InformeCompleto): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SdG";
  const ws = wb.addWorksheet(informe.nombreDeHoja);
  ws.views = [{ showGridLines: true }];

  ws.getColumn(1).width = ANCHO_PRIMERA;
  for (let c = 2; c <= COLUMNAS_DEL_TITULO; c++) ws.getColumn(c).width = ANCHO_NORMAL;
  for (let c = COLUMNAS_DEL_TITULO + 1; c <= COLUMNA_DE_BLOQUES + 6; c++) ws.getColumn(c).width = ANCHO_ESTRECHA;

  // Título y subtítulo
  escribirTitulo(ws, 1, informe.titulo, COLOR.verde, COLUMNAS_DEL_TITULO, 12);
  ws.mergeCells(2, 1, 2, COLUMNAS_DEL_TITULO);
  for (let c = 1; c <= COLUMNAS_DEL_TITULO; c++) ws.getCell(2, c).fill = rellenar(COLOR.verdeClaro);
  const sub = ws.getCell(2, 1);
  sub.value = informe.subtitulo;
  sub.font = { name: FUENTE, size: 9, color: { argb: argb(COLOR.textoSubtitulo) } };

  // Las tablas, apiladas, con dos filas en blanco entre una y otra
  let fila = 4;
  for (const tabla of informe.tablas) {
    fila = escribirTabla(ws, fila, tabla) + 2;
  }
  const ultimaFila = fila - 2;

  // Los bloques de datos de los gráficos, a la derecha (columna N en adelante).
  // Cada uno es un encabezado más una fila por cantera; entre uno y otro queda
  // lugar para el bloque más largo, sea cual sea la cantidad de canteras.
  // Sin canteras no hay nada que graficar: los bloques saldrían vacíos.
  const graficos = informe.graficos.filter((g) => g.datos.filas.length > 0);
  const alto = Math.max(...graficos.map((g) => g.datos.filas.length), 0) + 3;
  const ubicaciones = graficos.map((g, i) => {
    const filaEncabezado = 2 + i * alto;
    g.datos.encabezados.forEach((texto, j) => {
      const c = ws.getCell(filaEncabezado, COLUMNA_DE_BLOQUES + j);
      c.value = texto;
      c.font = { name: FUENTE, size: 10, bold: true };
    });
    g.datos.filas.forEach((datos, k) => {
      datos.forEach((valor, j) => {
        const c = ws.getCell(filaEncabezado + 1 + k, COLUMNA_DE_BLOQUES + j);
        if (valor !== null) c.value = valor;
        c.font = { name: FUENTE, size: 10 };
      });
    });
    return { filaEncabezado, columna: COLUMNA_DE_BLOQUES };
  });

  // Los seis gráficos, de a dos por renglón, debajo de las tablas: el de la
  // izquierda en la columna A y el de la derecha en la G, como en la planilla.
  const filasPorGrafico = Math.ceil(ALTO_GRAFICO_PX / 20) + 4; // 20 px por fila por defecto, y aire
  const primeraFila = ultimaFila + 3; // base 0
  const enHoja: GraficoEnHoja[] = graficos.map((grafico, i) => ({
    grafico,
    datos: ubicaciones[i],
    columna: i % 2 === 0 ? 0 : 6,
    fila: primeraFila + Math.floor(i / 2) * filasPorGrafico,
  }));

  const buffer = await wb.xlsx.writeBuffer();
  return agregarGraficos(buffer as ArrayBuffer, informe.nombreDeHoja, enHoja);
}
