/**
 * Importación de UNA SOLA VEZ: trae a `calidad_alimentacion_ensayos` y
 * `calidad_alimentacion_retenidos` el historial de la planilla «Granulometrías
 * alimentación», para que la sección Alimentación F1 y F2 no arranque vacía.
 *
 * QUÉ HACE
 *   Lee la pestaña entera (sin rango), deriva el layout con `leerElLayout`, saca
 *   los ensayos con `ensayosDeLaGrilla` y, antes de tocar nada, compara los seis
 *   números que saldrían de lo que se importaría con los seis que la planilla
 *   muestra en su tablita. Si difieren en más de 0,05 sale con código 1 y dice
 *   «algo se leyó mal: no sigas». Esa tolerancia no se ajusta para que pase.
 *
 * QUÉ NO HACE
 *   - No escribe la planilla. Nunca: sólo usa `leerValores`.
 *   - No escribe la base si no se le pasa `--escribir`. Sin flag (o con
 *     `--simular`) es una corrida en seco: lee la planilla, lee la base para
 *     saber qué ya está, imprime y se va.
 *   - No pisa lo que ya está: un (molino, fecha) existente se deja como está.
 *   - No adivina: un bloque con rótulos de tamiz dudosos, una fecha repetida,
 *     una fecha sin muestra inicial o con un retenido negativo NO entra y se
 *     imprime el motivo.
 *
 * CÓMO SE CORRE
 *   En seco (lo que hay que mirar primero):
 *     npx tsx scripts/importar-alimentacion.mts --simular
 *   De verdad (un acto deliberado de una persona, igual que la migración):
 *     npx tsx scripts/importar-alimentacion.mts --escribir
 *   Necesita `.env.local` en el directorio actual (o `ENV_PATH=ruta`) con
 *   `GOOGLE_SERVICE_ACCOUNT_JSON`, `NEXT_PUBLIC_SUPABASE_URL` y
 *   `SUPABASE_SERVICE_ROLE_KEY`; el id de la planilla sale de
 *   `GOOGLE_SHEETS_ALIMENTACION_ID` y, si falta, del que ya usa
 *   `scripts/medir-la-planilla-de-alimentacion.mts`.
 *
 * ES IDEMPOTENTE
 *   `upsert` con `onConflict: "molino,fecha"` e `ignoreDuplicates: true`: correrlo
 *   dos veces no duplica. Cada ensayo se inserta con sus doce retenidos; si los
 *   retenidos fallan se borra el ensayo recién creado (el `cascade` se lleva lo
 *   que haya entrado), así que no queda un ensayo sin retenidos.
 *
 * CÓMO SE DESHACE
 *   Al escribir, el script imprime la hora de arranque. Todo lo que cargó tiene
 *   `cargado_por` en null y `cargado_en` desde esa hora:
 *     delete from public.calidad_alimentacion_ensayos
 *      where cargado_por is null and cargado_en >= '<la hora impresa>';
 *   El `on delete cascade` se lleva los retenidos. Mientras nadie cargue desde
 *   la pantalla, `delete from public.calidad_alimentacion_ensayos;` también
 *   alcanza (las dos tablas estaban vacías antes de importar).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const argumentos = process.argv.slice(2);
const escribir = argumentos.includes("--escribir");
if (escribir && argumentos.includes("--simular")) {
  console.error("Pasaste --escribir y --simular juntos: elegí uno.");
  process.exit(2);
}
const desconocidos = argumentos.filter((a) => a !== "--escribir" && a !== "--simular");
if (desconocidos.length > 0) {
  console.error(`Argumento desconocido: ${desconocidos.join(" ")}. Usá --simular o --escribir.`);
  process.exit(2);
}

// `.env.local` se lee a mano y no pasa por el shell: exportarlo con `source` rompe el JSON de Google.
const rutaEnv = process.env.ENV_PATH ?? resolve(process.cwd(), ".env.local");
for (const linea of readFileSync(rutaEnv, "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(linea);
  if (m) process.env[m[1]] ??= m[2].replace(/^"|"$/g, "");
}

const { leerValores } = await import("../lib/core/sheets.ts");
const { leerElLayout, leerLosSeisDeLaPlanilla } = await import("../lib/calidad/alimentacion/planilla/leer.ts");
const { prepararLaImportacion, compararLosSeis, TOLERANCIA_DE_LOS_SEIS } = await import(
  "../lib/calidad/alimentacion/importacion.ts"
);
const { traerTodo } = await import("../lib/core/paginado.ts");

const ID_DE_RESPALDO = "1T2e4oWDKBUPwx46YGKhjFAIfB_1aknS79v9vWGFLZyk";
const ID = process.env.GOOGLE_SHEETS_ALIMENTACION_ID || ID_DE_RESPALDO;
const HOJA = "Granulometrías alimentación";

const f2 = (n: number) => n.toFixed(2);

console.log(escribir ? "MODO: ESCRIBIR (va a insertar en la base)" : "MODO: EN SECO (no escribe nada)");
if (!process.env.GOOGLE_SHEETS_ALIMENTACION_ID) {
  console.log("Nota: GOOGLE_SHEETS_ALIMENTACION_ID no está en el entorno; se usa el id de medir-la-planilla-de-alimentacion.mts.");
}

// Sin rango, a propósito: un rango fijo corta el borde derecho sin avisar.
const grilla = await leerValores(ID, HOJA);
const layout = leerElLayout(grilla);
if ("problema" in layout) {
  console.error(layout.problema);
  process.exit(1);
}
const seisDeLaPlanilla = leerLosSeisDeLaPlanilla(grilla);
if ("problema" in seisDeLaPlanilla) {
  console.error(seisDeLaPlanilla.problema);
  process.exit(1);
}

const plan = prepararLaImportacion(grilla, layout.bloques);

console.log("\n== Qué hay en la planilla ==");
for (const b of layout.bloques) {
  const lista = plan.aInsertar.filter((e) => e.molino === b.molino).map((e) => e.fecha).sort();
  console.log(
    `${b.molino}: ${b.fechas.length} columnas de fecha, ${lista.length} ensayos a importar` +
      (lista.length > 0 ? `, de ${lista[0]} a ${lista[lista.length - 1]}` : "")
  );
}

console.log("\n== Lo que se deja afuera ==");
if (plan.omitidos.length === 0) console.log("nada");
for (const o of plan.omitidos) console.log(`- ${o.molino} ${o.fecha ?? "(bloque entero)"}: ${o.motivo}`);

console.log("\n== Fechas repetidas ==");
if (plan.repetidas.length === 0) console.log("ninguna");
for (const r of plan.repetidas) console.log(`- ${r.molino} ${r.fecha}: ${r.veces} veces`);

console.log("\n== Ensayos cuyo retenido no suma cerca de la muestra inicial (pasante < 0 o > 10 %) ==");
if (plan.sumaRara.length === 0) console.log("ninguno");
for (const s of plan.sumaRara) {
  console.log(
    `- ${s.molino} ${s.fecha}: muestra ${f2(s.inicial)} g, retenido ${f2(s.suma)} g, pasante ${f2(s.pasantePorciento)} %` +
      " (entra igual: es para mirar)"
  );
}
if (plan.sinTamicesPesados.length > 0) {
  console.log("\n== Sin ningún tamiz pesado (entran igual) ==");
  for (const s of plan.sinTamicesPesados) console.log(`- ${s.molino} ${s.fecha}`);
}

// ── El control: los seis calculados contra los seis de la planilla ──────────
const comparacion = compararLosSeis(plan.aInsertar, seisDeLaPlanilla);
console.log(`\n== Los seis: lo que saldría de lo importado, contra las celdas de la planilla (tolerancia ${TOLERANCIA_DE_LOS_SEIS}) ==`);
for (const f of comparacion.filas) {
  console.log(
    `${f.molino.padEnd(9)} ${f.balde.padEnd(7)} calculado ${f2(f.calculado).padStart(6)}  planilla ${f2(f.planilla).padStart(6)}` +
      `  diferencia ${f.diferencia.toFixed(3)}  ${f.ok ? "ok" : "<<< DIFIERE"}`
  );
}
console.log(`Diferencia máxima: ${comparacion.diferenciaMaxima.toFixed(3)}`);
if (!comparacion.coincide) {
  console.error("\nALGO SE LEYÓ MAL: NO SIGAS. Los seis no coinciden con los de la planilla; no se escribe nada.");
  process.exit(1);
}
console.log("Los seis coinciden.");

// ── La base ─────────────────────────────────────────────────────────────────
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

let yaEstan = new Set<string>();
try {
  const filas = await traerTodo((desde, hasta) =>
    db.from("calidad_alimentacion_ensayos").select("molino, fecha").range(desde, hasta)
  );
  yaEstan = new Set(filas.map((r) => `${r.molino}|${r.fecha}`));
} catch (e) {
  if (escribir) {
    console.error(`No pude leer la base: ${(e as Error).message}. No se escribe.`);
    process.exit(1);
  }
  console.log(`\n(No pude leer la base para ver qué ya está: ${(e as Error).message}. Se muestra como si estuviera vacía.)`);
}

const nuevos = plan.aInsertar.filter((e) => !yaEstan.has(`${e.molino}|${e.fecha}`));
console.log("\n== La base ==");
console.log(`Ya están: ${plan.aInsertar.length - nuevos.length} · entraría a insertar: ${nuevos.length} ensayos (${nuevos.length * 12} retenidos)`);
for (const molino of ["Filler 1", "Filler 2"]) {
  console.log(`  ${molino}: ${nuevos.filter((e) => e.molino === molino).length}`);
}

if (!escribir) {
  console.log("\nEn seco: no se escribió nada. Para importar de verdad, correrlo con --escribir.");
  process.exit(0);
}

// ── Escribir ────────────────────────────────────────────────────────────────
const arranque = new Date().toISOString();
console.log(`\nEscribiendo. Hora de arranque (para deshacer): ${arranque}`);
let insertados = 0;
let salteados = 0;

for (const e of nuevos) {
  const { data, error } = await db
    .from("calidad_alimentacion_ensayos")
    .upsert(
      { molino: e.molino, fecha: e.fecha, muestra_inicial_g: e.muestra_inicial_g, observaciones: e.observaciones },
      { onConflict: "molino,fecha", ignoreDuplicates: true }
    )
    .select("id");
  if (error) {
    console.error(`${e.molino} ${e.fecha}: no se pudo crear el ensayo: ${error.message}. Me detengo.`);
    process.exit(1);
  }
  if (!data || data.length === 0) {
    salteados++; // lo creó otro entre la lectura y ahora: se respeta
    continue;
  }
  const id = data[0].id as string;
  const { error: eRet } = await db
    .from("calidad_alimentacion_retenidos")
    .insert(e.retenidos.map((r) => ({ ensayo_id: id, abertura_mm: r.abertura_mm, retenido_g: r.retenido_g })));
  if (eRet) {
    await db.from("calidad_alimentacion_ensayos").delete().eq("id", id);
    console.error(`${e.molino} ${e.fecha}: fallaron los retenidos (${eRet.message}); se borró el ensayo. Me detengo.`);
    process.exit(1);
  }
  insertados++;
}
console.log(`Insertados: ${insertados} · ya existían: ${salteados}`);

// ── Y se vuelve a medir, ahora desde la base ────────────────────────────────
const { data: ens, error: eLeer } = await db
  .from("calidad_alimentacion_ensayos")
  .select("id, molino, fecha, muestra_inicial_g, observaciones");
const filasRet = await traerTodo((desde, hasta) =>
  db.from("calidad_alimentacion_retenidos").select("ensayo_id, abertura_mm, retenido_g").order("ensayo_id").order("abertura_mm").range(desde, hasta)
);
if (eLeer || !ens) {
  console.error(`No pude volver a leer la base para comprobar: ${eLeer?.message}`);
  process.exit(1);
}
const delaBase = ens.map((e) => ({
  id: e.id as string,
  molino: e.molino as "Filler 1" | "Filler 2",
  fecha: e.fecha as string,
  muestra_inicial_g: Number(e.muestra_inicial_g),
  observaciones: (e.observaciones as string | null) ?? null,
  retenidos: filasRet
    .filter((r) => r.ensayo_id === e.id)
    .map((r) => ({ abertura_mm: Number(r.abertura_mm), retenido_g: r.retenido_g === null ? null : Number(r.retenido_g) })),
}));
const despues = compararLosSeis(delaBase, seisDeLaPlanilla);
console.log("\n== Los seis, ahora leídos de la base ==");
for (const f of despues.filas) {
  console.log(`${f.molino.padEnd(9)} ${f.balde.padEnd(7)} base ${f2(f.calculado).padStart(6)}  planilla ${f2(f.planilla).padStart(6)}  ${f.ok ? "ok" : "<<< DIFIERE"}`);
}
if (!despues.coincide) {
  console.error("\nLo que quedó en la base NO coincide con la planilla. Revisalo; para deshacer, mirá el encabezado del script.");
  process.exit(1);
}
console.log("Coinciden.");
