/**
 * Temporal: qué va a encontrar la importación de los ensayos de alimentación.
 *
 * Lee los dos bloques de la pestaña y los deja planos: molino, fecha, muestra
 * inicial y los doce retenidos en gramos. Lo que interesa medir es cuántos
 * huecos hay, si alguna fecha se repite y si los gramos suman lo que deberían.
 *
 * **No escribe ninguna posición de la planilla**, y ésa es la lección: la primera
 * versión tenía `hasta: 28` y `hasta: 26`, los anchos correctos el 26/11/2026.
 * El 25/11 alguien cargó un ensayo en cada molino, la planilla creció dos
 * columnas, y el 02/12 el script seguía leyendo catorce y trece sin decir nada:
 * se salteaba justo el ensayo más nuevo. Hoy el layout sale de `leerElLayout` y
 * la hoja se lee entera, sin rango.
 */
import { readFileSync } from "node:fs";

const env = readFileSync(new URL("../../../../.env.local", import.meta.url), "utf8");
for (const linea of env.split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(linea);
  if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, "");
}

const { leerValores } = await import("../lib/core/sheets.ts");

const ID = "1T2e4oWDKBUPwx46YGKhjFAIfB_1aknS79v9vWGFLZyk";
const HOJA = "Granulometrías alimentación";

/** Los doce tamices, en el orden en que están en la columna A. */
const TAMICES = ["1", "7/8", "5/8", "1/2", "3/8", "4", "12", "20", "50", "100", "200", "325"];

const numero = (celda: unknown): number | null => {
  const t = String(celda ?? "").trim();
  if (t === "") return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

// Sin rango, a propósito: una pestaña sin `!A1:…` devuelve todas las celdas con
// datos. Un rango fijo corta el borde derecho sin avisar —una fila de fechas que
// creciera más allá terminaría ahí para `leerElLayout`, que no tiene cómo ver lo
// que no llegó— y es el mismo defecto de siempre entrando por la lectura.
const filas = await leerValores(ID, HOJA);
const celda = (fila: number, col: number) => (filas[fila - 1] as unknown[] | undefined)?.[col];

const { leerElLayout, ensayosDeLaGrilla, leerLosSeisDeLaPlanilla } = await import(
  "../lib/calidad/alimentacion/planilla/leer.ts"
);
const layout = leerElLayout(filas);
if ("problema" in layout) {
  console.error(layout.problema);
  process.exit(1);
}

/**
 * `--json`: lo que se congela como fixture. **No re-deriva nada**: el layout, los
 * ensayos y los seis de la tablita salen de `lib/calidad/alimentacion/planilla`,
 * que es donde se decide dónde está cada cosa. Dos derivaciones de «dónde están
 * las fechas» son el defecto que este trabajo existe para matar.
 */
if (process.argv.includes("--json")) {
  const seis = leerLosSeisDeLaPlanilla(filas);
  if ("problema" in seis) {
    console.error(seis.problema);
    process.exit(1);
  }
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
  console.log(
    JSON.stringify(
      { leidoEl: hoy, ensayos: ensayosDeLaGrilla(filas, layout.bloques), seisDeLaPlanilla: seis },
      null,
      2
    )
  );
  process.exit(0);
}

/** Los tres baldes, por índice en TAMICES. El pasante va con la arena. */
const PIEDRA = [0, 1, 2, 3];
const BINDER = [4];
const ARENA = [5, 6, 7, 8, 9, 10, 11];

for (const b of layout.bloques) {
  console.log(`\n=== ${b.molino} ===`);
  const vistas = new Map<string, number>();
  const reparto: { fecha: string; piedra: number; binder: number; arena: number }[] = [];

  // El ancho y las fechas salen de `leerElLayout`: este script no escribe
  // ninguna posición.
  for (const { iso: fecha, columna: c } of b.fechas) {

    const inicial = numero(celda(b.filaFecha + 1, c));
    const gramos = TAMICES.map((_, i) => numero(celda(b.filaFecha + 3 + i, c)));
    const faltan = gramos.filter((g) => g === null).length;
    const suma = gramos.reduce<number>((a, g) => a + (g ?? 0), 0);

    vistas.set(fecha, (vistas.get(fecha) ?? 0) + 1);

    if (inicial !== null && inicial > 0) {
      const pct = (i: number) => ((gramos[i] ?? 0) / inicial) * 100;
      const suman = (idx: number[]) => idx.reduce((a, i) => a + pct(i), 0);
      reparto.push({
        fecha,
        piedra: suman(PIEDRA),
        binder: suman(BINDER),
        // El pasante es lo que falta para 100 y cae en la arena, como en la planilla.
        arena: suman(ARENA) + (100 - suman([...PIEDRA, ...BINDER, ...ARENA])),
      });
    }

    const pasante = inicial === null ? null : ((inicial - suma) / inicial) * 100;
    const cuales = TAMICES.filter((_, i) => gramos[i] === null);
    const ceros = TAMICES.filter((_, i) => gramos[i] === 0);
    console.log(
      `${fecha.padEnd(11)} inicial ${String(inicial ?? "—").padStart(7)} g` +
        `   suma ${suma.toFixed(2).padStart(7)} g` +
        `   pasa #325 ${pasante === null ? "  —  " : `${pasante.toFixed(2).padStart(6)}%`}` +
        `   ${faltan === 0 ? "12/12         " : `vacías: ${cuales.join(",").padEnd(6)}`}` +
        `   ${ceros.length > 0 ? `ceros: ${ceros.join(",")}` : ""}` +
        `${pasante !== null && pasante < 0 ? "   ← NEGATIVO" : ""}`
    );
  }

  const repetidas = [...vistas].filter(([, n]) => n > 1);
  console.log(
    `${vistas.size} fechas distintas` +
      (repetidas.length > 0 ? `  ·  REPETIDAS: ${repetidas.map(([f]) => f).join(", ")}` : "")
  );

  console.log(`\n  reparto por ensayo (piedra · binder · arena)`);
  for (const r of reparto) {
    console.log(
      `  ${r.fecha.padEnd(11)} ${r.piedra.toFixed(2).padStart(6)} % ` +
        `${r.binder.toFixed(2).padStart(6)} % ${r.arena.toFixed(2).padStart(6)} %`
    );
  }
  const prom = (f: (r: (typeof reparto)[number]) => number) =>
    reparto.reduce((a, r) => a + f(r), 0) / reparto.length;
  console.log(
    `  ${"PROMEDIO".padEnd(11)} ${prom((r) => r.piedra).toFixed(2).padStart(6)} % ` +
      `${prom((r) => r.binder).toFixed(2).padStart(6)} % ${prom((r) => r.arena).toFixed(2).padStart(6)} %`
  );

  const sinRaro = reparto.filter((r) => r.arena < 40);
  if (sinRaro.length < reparto.length) {
    const p2 = (f: (r: (typeof reparto)[number]) => number) =>
      sinRaro.reduce((a, r) => a + f(r), 0) / sinRaro.length;
    console.log(
      `  ${`sin los ${reparto.length - sinRaro.length} raros`.padEnd(11)} ` +
        `${p2((r) => r.piedra).toFixed(2).padStart(6)} % ` +
        `${p2((r) => r.binder).toFixed(2).padStart(6)} % ${p2((r) => r.arena).toFixed(2).padStart(6)} %`
    );
  }
}
