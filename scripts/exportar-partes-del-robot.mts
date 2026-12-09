/**
 * Junta en un solo Excel los partes por turno que deja el PC Robot, una hoja
 * por sector.
 *
 * ──────────────────────────────────────────────────────────────────────────
 * QUÉ PUEDE Y QUÉ NO
 *
 * El robot sube **seis** carpetas y sólo **dos** tienen el dato de este
 * informe —toneladas, producto y minutos de marcha por turno—: Filler 1 y
 * Filler 2. Las otras cuatro no es que falten: no lo tienen.
 *
 * - `Planta 02` **sí es un PC Robot**, pero su CSV es una fila por hora con un
 *   horímetro acumulado y **cero kilos**. De ahí salen horas y nada más, así
 *   que su hoja lleva lo que hay y no seis columnas rellenas.
 * - `Hornos` son dieciocho planillas mensuales respaldadas a diario, `Porteria`
 *   es el escritorio de esa PC y `Pesadas Balanza` son las pesadas de los
 *   camiones, que son materia de Cantera. Ninguna es un parte de molino.
 *
 * Esto está medido y escrito en la sección «Qué se sube, y qué de eso se lee»
 * de docs/PRODUCCION-FILLERS-SUBIDA.md; acá se repite porque el que abra el
 * Excel va a contar las hojas y preguntarse por las otras cuatro.
 *
 * ──────────────────────────────────────────────────────────────────────────
 * LA COLUMNA «PRODUCTO» NO SALE DE LA ETIQUETA DEL ROBOT
 *
 * El robot escribe una columna `MATERIAL` en `DAT00000001` y sería la lectura
 * obvia. **Está mal el 11,3 % de las toneladas**: de 809 turnos, 127 molieron
 * dos materiales y la etiqueta es un índice instantáneo leído al escribir la
 * fila, así que manda el turno entero a una sola etiqueta —inflaba la caliza
 * un 21 %—. Por eso el SdG no la guarda, y por eso acá tampoco se usa.
 *
 * El producto sale del **reparto correcto**, que son los contadores separados
 * de `DAT00000003..06` (Filler 1) y los seis pares `kg;minutos` de cada
 * archivo de corte (Filler 2). Un turno que molió dos cosas dice las dos.
 * Cuando el zip no trae el desglose de ese corte, la celda queda **vacía**:
 * no se inventa un producto, que es la misma regla que deja en null el sector
 * que no se reconoce.
 *
 * Y por eso van además las columnas de toneladas por material al final: con
 * «Caliza + Membranero» en una sola celda, el 15,7 % de los turnos de Filler 1
 * perdería el reparto, y el reparto es justamente la parte que está bien.
 *
 * ──────────────────────────────────────────────────────────────────────────
 * DE DÓNDE LEE
 *
 * Del **servidor** (`\\server\EXTERIOR`) y no de Drive: es el mismo archivo
 * —el subidor sube el más nuevo tal cual— y evita depender de la credencial.
 * El zip del robot es **acumulativo**: el más nuevo trae todo desde febrero de
 * 2026, así que alcanza con uno por carpeta.
 *
 * Uso:  npx tsx scripts/exportar-partes-del-robot.mts [salida.xlsx]
 */

import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import ExcelJS from "exceljs";
import JSZip from "jszip";

import { leerCsvsDelMolino } from "../lib/produccion/molinos/importar";
import { DURACION, turnoDelCorte } from "../lib/produccion/molinos/turnos";
import type { CorteDeTurno, FilaCruda } from "../lib/produccion/molinos/types";

const BASE = process.env.CARPETA_PCROBOT ?? "//server/EXTERIOR";
const SALIDA = process.argv[2] ?? "entregas/partes-del-robot.xlsx";

/** Cómo se lee cada turno en la planilla. El turno lo decide la hora de cierre. */
const TURNO_LEGIBLE: Record<string, string> = {
  "20_00": "20 a 00",
  "00_04": "00 a 04",
  "04_12": "04 a 12",
  "12_20": "12 a 20",
};

/** `piedra_membranero` → `Piedra membranero`. */
function legible(material: string): string {
  const t = material.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * El zip más nuevo de una carpeta, por fecha de modificación.
 *
 * `ignorar` es el mismo filtro que usa el subidor y hace falta por lo mismo:
 * el robot de Planta 02 deja un zip basura de 868 bytes al arrancar, con
 * cuatro `.txt` sueltos y sin el CSV. Elegirlo da una hoja vacía sin decir por
 * qué.
 */
function zipMasNuevo(carpeta: string, ignorar?: RegExp) {
  const zips = readdirSync(carpeta)
    .filter((n) => n.toLowerCase().endsWith(".zip"))
    .filter((n) => !ignorar?.test(n))
    .map((n) => ({ ruta: join(carpeta, n), nombre: n, mtime: statSync(join(carpeta, n)).mtime }))
    .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
  if (zips.length === 0) throw new Error(`no hay ningún zip utilizable en ${carpeta}`);
  return zips[0];
}

/**
 * El zip abierto, nombre de archivo → texto.
 *
 * Los CSV vienen en **cp1252**, no en UTF-8: leerlos como UTF-8 rompe
 * cualquier acento. Es la misma decodificación que hace `bajarYDescomprimir`
 * de lib/produccion/molinos/drive.ts.
 */
async function abrirZip(ruta: string): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(readFileSync(ruta));
  const decodificador = new TextDecoder("windows-1252");
  const salida: Record<string, string> = {};
  for (const [nombre, archivo] of Object.entries(zip.files)) {
    if (archivo.dir) continue;
    salida[nombre] = decodificador.decode(await archivo.async("uint8array"));
  }
  return salida;
}

/** Las toneladas de cada material del turno, de mayor a menor, sin los ceros. */
function materialesDelTurno(fila: FilaCruda): [string, number][] {
  return Object.entries(fila.porMaterial)
    .filter(([, kg]) => kg > 0)
    .sort((a, b) => b[1] - a[1]);
}

interface Hoja {
  nombre: string;
  columnas: { header: string; key: string; width: number; formato?: string }[];
  filas: Record<string, unknown>[];
  nota?: string;
}

/**
 * Lo que hay que contar sobre los datos para poder contarlo en el «Léeme».
 *
 * Se mide acá y no se escribe a mano a propósito: un número escrito a mano
 * envejece contra el dato y el día que no coincide, quien lo lee deja de
 * mirar la hoja entera. Es lo mismo que hace fallar una cuenta de rutas en un
 * documento.
 */
function medir(nombre: string, filas: FilaCruda[]): string[] {
  let vacios = 0;
  let vaciosConKilos = 0;
  let mezclados = 0;
  let sinKilosConMarcha = 0;
  let difieren = 0;
  let peor = 0;
  for (const f of filas) {
    const conKilos = materialesDelTurno(f);
    if (conKilos.length === 0) {
      vacios++;
      if (f.kg > 0) vaciosConKilos++;
    } else {
      if (conKilos.length > 1) mezclados++;
      const d = Math.abs(conKilos.reduce((s, [, kg]) => s + kg, 0) - f.kg);
      if (d >= 1) difieren++;
      if (d > peor) peor = d;
    }
    if (f.kg === 0 && f.minutos > 0) sinKilosConMarcha++;
  }
  const lineas = [
    `${nombre}: ${filas.length} turnos, del ${filas[0]?.fecha} al ${filas.at(-1)?.fecha}.`,
    `${nombre}: ${mezclados} turnos molieron más de un producto (la celda los nombra a los dos).`,
    vaciosConKilos === 0
      ? `${nombre}: ${vacios} turnos con el producto vacío, y los ${vacios} tienen 0 toneladas — o sea que la celda vacía es "no molió", nunca un dato que se perdió.`
      : `${nombre}: ${vacios} turnos con el producto vacío, y ${vaciosConKilos} de ellos SÍ tienen toneladas: a esos el zip no les trajo el reparto y el producto no se puede saber.`,
  ];
  if (difieren > 0) {
    lineas.push(
      `${nombre}: en ${difieren} turnos la suma del reparto por material no da exactamente las toneladas ` +
        `(la peor diferencia es de ${peor} kg). Es del robot, no del armado: son contadores distintos y ` +
        `forzarlos a coincidir inventaría un número. Para totales por material, sumar las columnas de material ` +
        `entre sí y nunca contra "Toneladas".`,
    );
  }
  if (sinKilosConMarcha > 0) {
    lineas.push(`${nombre}: ${sinKilosConMarcha} turnos tienen minutos de marcha con 0 toneladas.`);
  }
  return lineas;
}

/** Una hoja de molino: las seis columnas pedidas más el reparto por material. */
function hojaDeMolino(nombre: string, filas: FilaCruda[], materiales: string[]): Hoja {
  return {
    nombre,
    columnas: [
      { header: "Fecha", key: "fecha", width: 12, formato: "dd/mm/yyyy" },
      { header: "Turno", key: "turno", width: 10 },
      { header: "Toneladas", key: "toneladas", width: 12, formato: "#,##0.000" },
      { header: "Producto", key: "producto", width: 34 },
      { header: "Horas teóricas", key: "horas", width: 14, formato: "0" },
      { header: "Minutos de marcha", key: "minutos", width: 18, formato: "#,##0" },
      ...materiales.map((m) => ({
        header: `t ${legible(m).toLowerCase()}`,
        key: `m_${m}`,
        width: 16,
        formato: "#,##0.000",
      })),
    ],
    filas: filas.map((f) => {
      const conKilos = materialesDelTurno(f);
      const [a, mes, d] = f.fecha.split("-").map(Number);
      return {
        fecha: new Date(Date.UTC(a, mes - 1, d)),
        turno: TURNO_LEGIBLE[turnoDelCorte(f.corte)],
        toneladas: f.kg / 1000,
        // Vacío y no "sin dato": el zip no trajo el desglose de ese corte y
        // una etiqueta inventada es peor que una celda vacía.
        producto: conKilos.map(([m]) => legible(m)).join(" + "),
        horas: DURACION[f.corte] / 60,
        minutos: f.minutos,
        ...Object.fromEntries(materiales.map((m) => [`m_${m}`, (f.porMaterial[m] ?? 0) / 1000])),
      };
    }),
  };
}

/**
 * Planta 02: fila por hora con un horímetro acumulado y cero kilos.
 *
 * Se vuelca tal cual, sin derivar horas por resta. El contador arranca en
 * −304 y hoy va en 566, o sea que en algún momento lo pusieron a cero con un
 * desfasaje: una resta a través de ese salto da horas que no existieron.
 */
function hojaDePlanta02(csv: string): Hoja {
  const filas: Record<string, unknown>[] = [];
  let menor = Infinity;
  let mayor = -Infinity;
  let bajadas = 0;
  let anterior: number | null = null;
  for (const linea of csv.split("\n")) {
    if (linea.trim() === "") continue;
    const partes = linea.split(";").map((p) => p.trim());
    const m = partes[0]?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const h = partes[2] === undefined || partes[2] === "" ? null : Number(partes[2]);
    if (h !== null && Number.isFinite(h)) {
      menor = Math.min(menor, h);
      mayor = Math.max(mayor, h);
      if (anterior !== null && h < anterior) bajadas++;
      anterior = h;
    }
    filas.push({
      fecha: m ? new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]))) : partes[0],
      hora: partes[1] ?? "",
      horimetro: h ?? "",
      resto: partes.slice(3).join(" ; "),
    });
  }
  return {
    nombre: "Planta 02",
    nota:
      "Planta 02 es un PC Robot, pero su CSV es una fila por hora con un horímetro y CERO kilos. No tiene " +
      "toneladas ni producto ni minutos de marcha por turno, así que no puede llenar las seis columnas de las " +
      `otras hojas; va crudo. Y el horímetro NO se resta para sacar horas: va de ${menor} a ${mayor} y ` +
      `BAJA ${bajadas} veces, o sea que no es un acumulador que sólo crece. Una resta a través de uno de esos ` +
      "saltos da horas que no existieron.",
    columnas: [
      { header: "Fecha", key: "fecha", width: 12, formato: "dd/mm/yyyy" },
      { header: "Hora", key: "hora", width: 10 },
      { header: "Horímetro", key: "horimetro", width: 14, formato: "#,##0" },
      { header: "Resto de la fila", key: "resto", width: 40 },
    ],
    filas,
  };
}

/** La hoja que explica qué hay acá y qué no, antes de que alguien cuente hojas. */
function hojaLeeme(resumen: string[], avisos: string[]): Hoja {
  const texto = [
    "Partes por turno del PC Robot, juntados de los zips del servidor.",
    "",
    "QUÉ HAY Y QUÉ NO",
    "El robot sube seis carpetas y sólo dos tienen toneladas, producto y minutos de marcha por turno:",
    "Filler 1 y Filler 2. Las otras cuatro no es que falten, es que no lo tienen:",
    "  · Planta 02 — es un PC Robot, pero su CSV es una fila por hora con horímetro y CERO kilos. Va su hoja, cruda.",
    "  · Hornos — son 18 planillas mensuales respaldadas a diario, no un parte de molino.",
    "  · Porteria — es el respaldo del escritorio de esa PC.",
    "  · Pesadas Balanza — son las pesadas de los camiones, materia de Cantera.",
    "",
    "LA COLUMNA PRODUCTO",
    "No sale de la etiqueta MATERIAL que escribe el robot: esa etiqueta está mal en el 11,3 % de las toneladas,",
    "porque es un índice instantáneo y manda a una sola etiqueta el turno entero que molió dos cosas.",
    "Sale del reparto correcto, que son los contadores separados por material. Un turno que molió dos cosas",
    "dice las dos, y al final de cada hoja están las toneladas de cada material para no perder el reparto.",
    "Si un turno no molió nada, la celda de producto queda VACÍA: no se inventa un producto. Abajo dice,",
    "medido sobre estos mismos datos, si alguna celda vacía esconde toneladas sin reparto.",
    "",
    "TURNOS",
    "Son los cuatro cortes del contador del robot (20 a 00, 00 a 04, 04 a 12, 12 a 20) y NO los dos del parte",
    "de fábrica. Las horas teóricas son la duración del bloque: 4, 4, 8 y 8.",
    "",
    "DE DÓNDE SALIÓ",
    ...resumen.map((r) => `  · ${r}`),
    "",
    ...(avisos.length
      ? ["LO QUE EL LECTOR NO PUDO LEER", ...avisos.map((a) => `  · ${a}`)]
      : ["El lector no tuvo nada que descartar."]),
  ];
  return {
    nombre: "Léeme",
    columnas: [{ header: "", key: "linea", width: 120 }],
    filas: texto.map((linea) => ({ linea })),
  };
}

async function main() {
  const resumen: string[] = [];
  const avisos: string[] = [];
  const hojas: Hoja[] = [];

  for (const [carpeta, nombre, formato, materiales] of [
    ["Filler1", "Filler 1", "filler_1", ["membranero", "dolomita", "caliza"]],
    [
      "Filler2",
      "Filler 2",
      "filler_2",
      ["piedra_membranero", "piedra_dolomita", "piedra_caliza", "arena_membranero", "arena_dolomita", "arena_caliza"],
    ],
  ] as const) {
    const zip = zipMasNuevo(join(BASE, carpeta));
    const csvs = await abrirZip(zip.ruta);
    const r = leerCsvsDelMolino(formato, csvs);
    const filas = [...r.filas].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.corte.localeCompare(b.corte));
    hojas.push(hojaDeMolino(nombre, filas, [...materiales]));
    resumen.push(`${nombre}: leído de ${zip.nombre}`, ...medir(nombre, filas));
    for (const a of r.avisos) avisos.push(`${nombre}: ${a}`);
  }

  try {
    const zip = zipMasNuevo(join(BASE, "Planta 02"), / - (INICIO|AL INICIAR) /i);
    const csvs = await abrirZip(zip.ruta);
    const clave = Object.keys(csvs).find((k) => k.toLowerCase().endsWith(".csv"));
    if (clave === undefined) throw new Error(`${zip.nombre} no trae ningún CSV`);
    const hoja = hojaDePlanta02(csvs[clave]);
    hojas.push(hoja);
    resumen.push(`Planta 02: ${zip.nombre} — ${hoja.filas.length} filas por hora, sin toneladas`);
  } catch (e) {
    // Que Planta 02 no se pueda leer no tiene que tirar el informe de los dos
    // molinos, que es lo que se pidió. Se dice y se sigue.
    resumen.push(`Planta 02: NO se pudo leer — ${(e as Error).message}`);
  }

  hojas.unshift(hojaLeeme(resumen, avisos));

  const libro = new ExcelJS.Workbook();
  libro.creator = "SdG";
  libro.created = new Date();
  for (const hoja of hojas) {
    const h = libro.addWorksheet(hoja.nombre);
    h.columns = hoja.columnas.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    h.getRow(1).font = { bold: true };
    h.views = [{ state: "frozen", ySplit: 1 }];
    for (const f of hoja.filas) h.addRow(f);
    hoja.columnas.forEach((c, i) => {
      if (c.formato) h.getColumn(i + 1).numFmt = c.formato;
    });
    if (hoja.filas.length > 0 && hoja.nombre !== "Léeme") {
      h.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: hoja.columnas.length } };
    }
    if (hoja.nota) {
      const fila = h.addRow({});
      fila.getCell(1).value = hoja.nota;
      h.insertRow(1, []);
      h.getRow(1).getCell(1).value = hoja.nota;
      h.getRow(1).font = { italic: true };
      h.getRow(2).font = { bold: true };
      h.spliceRows(h.rowCount, 1);
      h.views = [{ state: "frozen", ySplit: 2 }];
      h.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: hoja.columnas.length } };
    }
  }

  mkdirSync(dirname(SALIDA), { recursive: true });
  const buffer = await libro.xlsx.writeBuffer();
  writeFileSync(SALIDA, Buffer.from(buffer));

  for (const r of resumen) console.log(r);
  if (avisos.length) console.log(`\n${avisos.length} aviso(s) del lector, listados en la hoja «Léeme».`);
  console.log(`\nEscrito: ${SALIDA}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
