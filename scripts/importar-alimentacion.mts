/**
 * Importación de UNA SOLA VEZ: trae a `calidad_alimentacion_ensayos` y
 * `calidad_alimentacion_retenidos` el historial de la planilla «Granulometrías
 * alimentación», para que la sección Alimentación F1 y F2 no arranque vacía.
 *
 * QUÉ HACE
 *   Lee la pestaña entera (sin rango), deriva el layout con `leerElLayout`, saca
 *   los ensayos con `ensayosDeLaGrilla` y, antes de tocar nada, compara los seis
 *   números que saldrían de lo que se importaría con los seis de la tablita de la
 *   planilla **leídos sin formato**. Si difieren en más de 0,01 sale con código 1
 *   y dice «algo se leyó mal: no sigas». Esa tolerancia no se ajusta para que pase.
 *
 *   **La comparación contra las celdas tal como se ven quedó de informativa**, y
 *   el cambio no es cosmético: la tablita de Filler 2 muestra un decimal y la de
 *   Filler 1 dos, así que el redondeo de la pantalla **solo** puede valer 0,05 —la
 *   tolerancia entera de esa comparación—. Medido el 09/12/2026: el binder de
 *   Filler 2 daba 0,046 contra lo que se ve y 0,0000 contra la celda cruda. Con la
 *   compuerta ahí, un ensayo más la cruzaba y la corrida abortaba por un motivo de
 *   formato, indistinguible de una lectura mal hecha y sin nada que lo levante; y
 *   por el otro lado, 0,05 dejaba pasar sin nombrarlo un error real de 0,04 puntos
 *   en piedra o binder.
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
 *   Al escribir, el script anota el id de cada ensayo que crea y, al terminar (o
 *   al cortarse por un error), imprime un `delete ... where id in (...)` con
 *   esos ids. No usa una hora a propósito: `cargado_en` lo escribe el `now()` de
 *   la base y un reloj de esta máquina adelantado haría que un `cargado_en >=
 *   '<hora local>'` no borre nada y no avise. Un id no depende de ningún reloj.
 *   El `on delete cascade` se lleva los retenidos. Si un alta falla sin respuesta
 *   (timeout) la fila pudo haberse creado sin que su id llegue: entonces el
 *   script lo dice en vez de afirmar que no hay nada, y la próxima corrida la
 *   nombra por el control de ensayos a medio cargar.
 *   Si el proceso muere, no imprime nada: por eso, antes de escribir, imprime junto
 *   a la base a la que apunta el respaldo
 *   `delete from public.calidad_alimentacion_ensayos where cargado_por is null;`
 *   (el script nunca llena `cargado_por`; la pantalla siempre lo llena).
 *
 * UN ENSAYO A MEDIO CARGAR NO SE ESCONDE
 *   Antes de escribir se leen también los retenidos: un ensayo de la base que no
 *   tenga sus doce (una corrida interrumpida entre los dos inserts, o un rollback
 *   que falló) se nombra con el `delete` a mano y el script se niega a seguir,
 *   en seco o no. No se repara solo: borrar filas de producción lo decide una
 *   persona.
 *
 * LO QUE EL CONTROL DE LOS SEIS NO VE
 *   Compara el promedio simple, que es lo que la planilla calcula (la tablita es
 *   un SUM de la columna AVERAGE). Pero la arena sale como complemento a cien, así
 *   que el control sólo vigila de verdad piedra y binder: un error en los siete
 *   tamices finos no lo mueve. Por eso se imprime también el promedio tamiz por
 *   tamiz contra el de la planilla; ahí un tamiz sin pesar en alguna fecha difiere
 *   a propósito (la planilla lo cuenta como cero, nosotros lo dejamos afuera).
 *
 *   Y la compuerta **tampoco da cero**, ni tiene que darlo: la planilla arrastra
 *   mal una fórmula —las celdas `G7:G18`, el 13/07/2026 de Filler 1, dicen
 *   `=F7/$D$5` y dividen por la muestra de la fecha anterior—, lo que deja 0,0070
 *   en la piedra de Filler 1 y su espejo en la arena. Ahí el número del sistema es
 *   el correcto. Por eso la tolerancia es 0,01 y no 1e-6: el porqué medido está en
 *   `TOLERANCIA_SIN_REDONDEAR`, en `lib/calidad/alimentacion/importacion.ts`.
 *
 * VALIDACIÓN PROPIA
 *   Este script valida un subconjunto por su cuenta (`prepararLaImportacion`) en
 *   vez de reusar `validarEnsayo` de `lib/calidad/alimentacion/cuerpo.ts`: las dos
 *   pueden desviarse. Si cambian las reglas de un ensayo, mirar las dos.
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
// La decisión del 22/12/2026 sobre el tamiz que nadie pesó. Va como flag y no
// como valor fijo porque cambia lo que queda guardado: con él, el historial dice
// lo mismo que la planilla (cero); sin él, un tamiz en blanco queda en null. El
// porqué medido está en `OpcionesDeImportacion`, en lib/calidad/alimentacion.
const tamizSinPesarEnCero = argumentos.includes("--tamiz-sin-pesar=cero");

const desconocidos = argumentos.filter(
  (a) => a !== "--escribir" && a !== "--simular" && a !== "--tamiz-sin-pesar=cero"
);
if (desconocidos.length > 0) {
  console.error(
    `Argumento desconocido: ${desconocidos.join(" ")}. Usá --simular o --escribir, ` +
      `y opcionalmente --tamiz-sin-pesar=cero.`
  );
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
const {
  prepararLaImportacion,
  compararLosSeis,
  compararRetenidos,
  compararPromediosPorTamiz,
  ensayosIncompletos,
  ensayosQueLaPlanillaAporta,
  enPorcentaje,
  lineasParaDeshacer,
  RETENIDOS_POR_ENSAYO,
  TOLERANCIA_DE_LOS_SEIS,
  TOLERANCIA_SIN_REDONDEAR,
} = await import(
  "../lib/calidad/alimentacion/importacion.ts"
);
const { traerTodo } = await import("../lib/core/paginado.ts");

const ID_DE_RESPALDO = "1T2e4oWDKBUPwx46YGKhjFAIfB_1aknS79v9vWGFLZyk";
const ID = process.env.GOOGLE_SHEETS_ALIMENTACION_ID || ID_DE_RESPALDO;
const HOJA = "Granulometrías alimentación";

const f2 = (n: number) => n.toFixed(2);

console.log(escribir ? "MODO: ESCRIBIR (va a insertar en la base)" : "MODO: EN SECO (no escribe nada)");
console.log(
  tamizSinPesarEnCero
    ? "TAMIZ SIN PESAR: entra como CERO, igual que la planilla (--tamiz-sin-pesar=cero)."
    : "TAMIZ SIN PESAR: queda en null («no se midió»), que es lo que hace la pantalla."
);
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

// **Los gramos salen de la grilla CON formato, y es a propósito y no un descuido.** La compuerta de
// más abajo lee la misma pestaña sin formato, así que la pregunta de por qué no se importa desde ahí
// se la hace cualquiera. Medido el 09/12/2026 corriendo `prepararLaImportacion` sobre las dos grillas:
// con formato entran los 31 ensayos y con la cruda entran **cero**. Sin formato los rótulos de tamiz de
// la columna A llegan como seriales —la fila del `7/8` dice `46241`, porque Google los guardó como fecha—
// y `problemaDeRotulos` descarta los dos bloques enteros, que es justo lo que tiene que hacer: asignar
// las doce aberturas por posición con los rótulos ilegibles sería inventar. Los gramos en sí coinciden
// a cuatro decimales (Filler 2 da 0,0000 en los tres de la compuerta), así que no se gana nada y se
// pierde la importación entera.
const plan = prepararLaImportacion(grilla, layout.bloques, {
  tamizSinPesar: tamizSinPesarEnCero ? "cero" : "no-medido",
});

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
/** Lo raro otra vez, al final: en medio de la salida se pasa por alto. */
function cierre() {
  if (plan.sumaRara.length === 0 && plan.omitidos.length === 0) return;
  console.log("\n== RESUMEN FINAL: para mirar ==");
  for (const s of plan.sumaRara) {
    console.log(`- ENTRA, pero revisar: ${s.molino} ${s.fecha}: pasante ${f2(s.pasantePorciento)} % (muestra ${f2(s.inicial)} g, retenido ${f2(s.suma)} g)`);
  }
  for (const o of plan.omitidos) console.log(`- NO ENTRA: ${o.molino} ${o.fecha ?? "(bloque entero)"}: ${o.motivo}`);
}

// La misma pestaña sin formato: los números tal como los guarda la planilla, sin el redondeo de lo que se ve.
// **Ésta es la compuerta, y la de las celdas formateadas quedó de informativa**: el formato de la tablita
// no es el mismo en los dos molinos —Filler 2 muestra un decimal y Filler 1 dos—, así que comparar contra
// lo que se ve puede diferir 0,05 por el redondeo solo, que es exactamente la tolerancia de esa comparación.
// Medido el 09/12/2026: el binder de Filler 2 daba 0,046 formateado y 0,0000 crudo. Con la compuerta ahí,
// un ensayo más la cruzaba y el script abortaba por un motivo de formato, sin modo de distinguirlo de una
// lectura mal hecha y sin nada que levantarlo.
const grillaCruda = await leerValores(ID, HOJA, { sinFormato: true });
const layoutCrudo = leerElLayout(grillaCruda);
if ("problema" in layoutCrudo) {
  console.error(`La lectura sin formato no se pudo interpretar: ${layoutCrudo.problema}`);
  console.error("Es la compuerta de esta corrida: sin ella no hay con qué comparar. No se escribe nada.");
  cierre();
  process.exit(1);
}
const seisCrudos = leerLosSeisDeLaPlanilla(grillaCruda);
// Sin `else` esto era un `if` suelto y la única comparación exacta desaparecía **sin una línea**: una
// tablita que no se pudo leer salía igual que una que coincide. Ahora que es la compuerta, callar sería
// escribir en la base sin haber comparado nada.
if ("problema" in seisCrudos) {
  console.error(`\nNO SE PUDO LEER LA TABLITA SIN FORMATO: ${seisCrudos.problema}`);
  console.error("Es contra lo que se controla lo que se va a importar. NO SIGAS; no se escribe nada.");
  cierre();
  process.exit(1);
}

const comparacion = compararLosSeis(plan.aInsertar, enPorcentaje(seisCrudos), TOLERANCIA_SIN_REDONDEAR);
console.log(`\n== LA COMPUERTA: los seis contra las celdas SIN redondear (tolerancia ${TOLERANCIA_SIN_REDONDEAR}) ==`);
for (const f of comparacion.filas) {
  console.log(
    `${f.molino.padEnd(9)} ${f.balde.padEnd(7)} calculado ${f.calculado.toFixed(4).padStart(8)}  planilla ${f.planilla.toFixed(4).padStart(8)}` +
      `  diferencia ${f.diferencia.toFixed(4)}  ${f.ok ? "ok" : "<<< DIFIERE"}`
  );
}
console.log(`Diferencia máxima: ${comparacion.diferenciaMaxima.toFixed(4)}`);
if (!comparacion.coincide) {
  console.error("\nALGO SE LEYÓ MAL: NO SIGAS. Los seis no coinciden con los de la planilla; no se escribe nada.");
  cierre();
  process.exit(1);
}
console.log("Los seis coinciden.");
console.log(
  "Lo que queda de diferencia en Filler 1 es la fórmula `=F7/$D$5` de la columna del 13/07/2026, que divide " +
    "por la muestra inicial de la fecha anterior: ahí el número del sistema es el correcto. Ver docs/CALIDAD-ENSAYOS.md."
);

console.log(`\n== Los mismos seis contra las celdas TAL COMO SE VEN (informativo, tolerancia ${TOLERANCIA_DE_LOS_SEIS}) ==`);
console.log("No es compuerta: la tablita redondea distinto en cada molino, así que acá el redondeo de la pantalla cuenta.");
for (const f of compararLosSeis(plan.aInsertar, seisDeLaPlanilla, TOLERANCIA_DE_LOS_SEIS).filas) {
  console.log(
    `${f.molino.padEnd(9)} ${f.balde.padEnd(7)} calculado ${f2(f.calculado).padStart(6)}  planilla ${f2(f.planilla).padStart(6)}` +
      `  diferencia ${f.diferencia.toFixed(3)}${f.ok ? "" : "  <- más que el redondeo: mirar"}`
  );
}

// El plan contra la cuenta de las columnas de fecha de la planilla: si el plan perdió un ensayo sin decirlo,
// todo lo que sigue compararía lo que quedó contra sí mismo y se leería como éxito.
const ensayosEsperados = ensayosQueLaPlanillaAporta(layout.bloques, plan);
const retenidosEsperados = ensayosEsperados * RETENIDOS_POR_ENSAYO;
console.log(
  `\nEnsayos que el plan va a importar: ${plan.aInsertar.length} · los que salen de contar las columnas de fecha de la planilla menos lo omitido: ${ensayosEsperados} (${retenidosEsperados} retenidos)`
);
if (plan.aInsertar.length !== ensayosEsperados) {
  console.error(
    `\nEL PLAN NO TIENE LOS ENSAYOS QUE DEBERÍA: tiene ${plan.aInsertar.length} y la planilla aporta ${ensayosEsperados}. ` +
      "Se perdió o sobra un ensayo sin figurar en «Lo que se deja afuera». NO SIGAS; no se escribe nada."
  );
  cierre();
  process.exit(1);
}

console.log("\n== Promedio tamiz por tamiz: planilla contra nuestro (informativo, no es una compuerta) ==");
console.log("La arena sale como complemento a cien, así que los seis sólo vigilan piedra y binder; esto mira los doce.");
for (const f of compararPromediosPorTamiz(plan.aInsertar, grillaCruda, layoutCrudo.bloques)) {
  const nota =
    f.diferencia <= 0.0005
      ? ""
      : f.sinPesar > 0
        ? `  <- ${f.sinPesar} fecha(s) sin pesar: la planilla las cuenta como cero, nosotros no`
        : "  <- no se debe a un tamiz sin pesar: mirar las celdas de % de la planilla (ver el informe)";
  console.log(
    `${f.molino.padEnd(9)} ${f.rotulo.padEnd(5)} planilla ${f.planilla.toFixed(4).padStart(8)}  nuestro ${f.nuestro.toFixed(4).padStart(8)}  dif ${f.diferencia.toFixed(4)}${nota}`
  );
}

// ── La base ─────────────────────────────────────────────────────────────────
const urlDeLaBase = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const db = createClient(urlDeLaBase, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const hostDeLaBase = new URL(urlDeLaBase).host;
console.log(`\nBase: ${hostDeLaBase}`);
// Antes de cualquier escritura, para que esté en pantalla aunque la corrida muera (Ctrl+C, tapa cerrada, conexión caída):
// los ids que se anotan viven sólo en memoria y un proceso muerto no imprime nada.
// (La lectura de abajo es de sólo lectura; el texto se imprime apenas se sabe cuántas filas había, y antes de escribir.)
let yaEstan = new Set<string>();
let filasAlEmpezar: number | null = null; // null = no se pudo leer
try {
  const filas = await traerTodo((desde, hasta) =>
    db.from("calidad_alimentacion_ensayos").select("id, molino, fecha").order("id").range(desde, hasta)
  );
  const retenidos = await traerTodo((desde, hasta) =>
    db.from("calidad_alimentacion_retenidos").select("ensayo_id, abertura_mm").order("ensayo_id").order("abertura_mm").range(desde, hasta)
  );
  const incompletos = ensayosIncompletos(
    filas.map((r) => ({ id: r.id as string, molino: r.molino as "Filler 1" | "Filler 2", fecha: r.fecha as string })),
    retenidos.map((r) => ({ ensayo_id: r.ensayo_id as string }))
  );
  if (incompletos.length > 0) {
    console.error("\n== ENSAYOS A MEDIO CARGAR EN LA BASE (no tienen sus 12 retenidos) ==");
    for (const i of incompletos) {
      console.error(`- ${i.molino} ${i.fecha} (id ${i.id}): tiene ${i.tiene} de 12. Para borrarlo a mano:`);
      console.error(`    delete from public.calidad_alimentacion_ensayos where id = '${i.id}';`);
    }
    console.error("No sigo: borralos (decide una persona) y volvé a correr. Quedaría un 'ya está' que esconde un ensayo roto.");
    cierre();
    process.exit(1);
  }
  yaEstan = new Set(filas.map((r) => `${r.molino}|${r.fecha}`));
  filasAlEmpezar = filas.length;
} catch (e) {
  if (escribir) {
    console.error(`No pude leer la base: ${(e as Error).message}. No se escribe.`);
    process.exit(1);
  }
  console.log(`\n(No pude leer la base para ver qué ya está: ${(e as Error).message}. Se muestra como si estuviera vacía.)`);
}

// Antes de cualquier escritura, para que esté en pantalla aunque la corrida muera (Ctrl+C, tapa cerrada, conexión caída):
// los ids que se anotan viven sólo en memoria y un proceso muerto no imprime nada.
// Lo que se promete depende de cuántas filas había al empezar: el delete por `cargado_por is null` sólo "deja como estaba"
// si las tablas estaban vacías; con filas previas se llevaría también la importación anterior.
const cuandoSeCorta =
  filasAlEmpezar === 0
    ? "Al empezar esta corrida las dos tablas estaban VACÍAS (leído recién), así que este delete las deja como estaban:\n" +
      "  delete from public.calidad_alimentacion_ensayos where cargado_por is null;\n" +
      "(el cascade se lleva los retenidos). Es seguro porque este script nunca llena `cargado_por` y la pantalla siempre lo llena con quien carga.\n" +
      "Una salvedad: un ensayo importado y luego corregido desde la pantalla sigue con `cargado_por` en null y también se borraría.\n" +
      "Antes de borrar, contar: select count(*) from public.calidad_alimentacion_ensayos where cargado_por is null;"
    : filasAlEmpezar === null
      ? "NO se pudo leer cuántas filas había al empezar, así que NO se puede prometer que un delete deje las tablas como estaban.\n" +
        "Si las tablas estaban vacías, `delete from public.calidad_alimentacion_ensayos where cargado_por is null;` las deja así; si no, también borraría lo importado antes.\n" +
        "Antes de borrar, contar: select count(*) from public.calidad_alimentacion_ensayos where cargado_por is null;"
      : `Al empezar esta corrida las tablas YA TENÍAN ${filasAlEmpezar} ensayo(s): NO hay un delete que las deje como estaban sin llevarse también esas filas.\n` +
        "`delete ... where cargado_por is null` borraría lo de esta corrida Y lo importado antes por el script; no lo corras por reflejo.\n" +
        "Lo de esta corrida son los ensayos de la planilla que NO figuraban entre esas filas (molino y fecha); los ids que alcanzó a anotar se imprimen\n" +
        "al fallar. Si el proceso muere sin imprimir, comparar contra la lista de arriba y borrar por id sólo los que no estaban.";
console.log(
  `\n== SI ESTA CORRIDA SE CORTA A MEDIAS (${escribir ? "va a escribir en" : "si la corrieras con --escribir, escribiría en"} ${hostDeLaBase}) ==\n` +
    "Los ids de lo creado sólo existen en memoria: si el proceso muere, no se imprime ningún delete por id.\n" +
    cuandoSeCorta
);

const nuevos = plan.aInsertar.filter((e) => !yaEstan.has(`${e.molino}|${e.fecha}`));
console.log("\n== La base ==");
console.log(`Ya están: ${plan.aInsertar.length - nuevos.length} · entraría a insertar: ${nuevos.length} ensayos (${nuevos.length * 12} retenidos)`);
for (const molino of ["Filler 1", "Filler 2"]) {
  console.log(`  ${molino}: ${nuevos.filter((e) => e.molino === molino).length}`);
}

if (!escribir) {
  console.log("\nEn seco: no se escribió nada. Para importar de verdad, correrlo con --escribir.");
  cierre();
  process.exit(0);
}

// ── Escribir ────────────────────────────────────────────────────────────────
console.log(`\nEscribiendo en ${hostDeLaBase}.`);
// Se deshace por id y no por hora: ver «CÓMO SE DESHACE» arriba.
const creados: string[] = [];
// El alta que se mandó y todavía no volvió con respuesta: si el upsert falla por un timeout, el servidor pudo
// haber confirmado la fila y su id no llega nunca a `creados`. Se limpia sólo cuando hay respuesta.
let dudoso: { molino: "Filler 1" | "Filler 2"; fecha: string; motivo: string } | null = null;
function deshacer() {
  for (const l of lineasParaDeshacer(creados, dudoso)) console.log(l);
}
let insertados = 0;
let salteados = 0;

for (const e of nuevos) {
  dudoso = { molino: e.molino, fecha: e.fecha, motivo: "sin respuesta del servidor" };
  const { data, error } = await db
    .from("calidad_alimentacion_ensayos")
    .upsert(
      { molino: e.molino, fecha: e.fecha, muestra_inicial_g: e.muestra_inicial_g, observaciones: e.observaciones },
      { onConflict: "molino,fecha", ignoreDuplicates: true }
    )
    .select("id");
  if (error) {
    // Un error no prueba que la fila no se creó: un timeout puede llegar después de que el servidor confirmó.
    dudoso = { molino: e.molino, fecha: e.fecha, motivo: error.message };
    console.error(`${e.molino} ${e.fecha}: no se pudo crear el ensayo: ${error.message}. Me detengo.`);
    deshacer();
    process.exit(1);
  }
  dudoso = null;
  if (!data || data.length === 0) {
    salteados++; // lo creó otro entre la lectura y ahora: se respeta
    continue;
  }
  const id = data[0].id as string;
  creados.push(id);
  const { error: eRet } = await db
    .from("calidad_alimentacion_retenidos")
    .insert(e.retenidos.map((r) => ({ ensayo_id: id, abertura_mm: r.abertura_mm, retenido_g: r.retenido_g })));
  if (eRet) {
    const { error: eBorrar } = await db.from("calidad_alimentacion_ensayos").delete().eq("id", id);
    if (eBorrar) {
      console.error(`${e.molino} ${e.fecha}: fallaron los retenidos (${eRet.message}) Y TAMPOCO SE PUDO BORRAR el ensayo (${eBorrar.message}).`);
      console.error(`Quedó en la base un ensayo SIN retenidos, id ${id}. Borralo a mano:`);
      console.error(`  delete from public.calidad_alimentacion_ensayos where id = '${id}';`);
    } else {
      console.error(`${e.molino} ${e.fecha}: fallaron los retenidos (${eRet.message}); el ensayo recién creado se borró.`);
    }
    deshacer();
    cierre();
    process.exit(1);
  }
  insertados++;
}
console.log(`Insertados: ${insertados} · ya existían: ${salteados}`);
deshacer();

// ── Y se vuelve a medir, ahora desde la base ────────────────────────────────
const ens = await traerTodo((desde, hasta) =>
  db.from("calidad_alimentacion_ensayos").select("id, molino, fecha, muestra_inicial_g, observaciones").order("id").range(desde, hasta)
);
const filasRet = await traerTodo((desde, hasta) =>
  db.from("calidad_alimentacion_retenidos").select("ensayo_id, abertura_mm, retenido_g").order("ensayo_id").order("abertura_mm").range(desde, hasta)
);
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
// Contra las celdas crudas y con la tolerancia de la compuerta, que es la misma vara con la que se
// decidió escribir: con la de lo que se ve, lo que quedó en la base se controlaría más flojo que el plan.
const despues = compararLosSeis(delaBase, enPorcentaje(seisCrudos), TOLERANCIA_SIN_REDONDEAR);
console.log("\n== Los seis, ahora leídos de la base, contra las celdas sin redondear ==");
for (const f of despues.filas) {
  console.log(`${f.molino.padEnd(9)} ${f.balde.padEnd(7)} base ${f.calculado.toFixed(4).padStart(8)}  planilla ${f.planilla.toFixed(4).padStart(8)}  ${f.ok ? "ok" : "<<< DIFIERE"}`);
}
if (!despues.coincide) {
  console.error("\nLo que quedó en la base NO coincide con la planilla. Revisalo; para deshacer, seguí el aviso impreso arriba.");
  cierre();
  process.exit(1);
}
console.log("Los seis coinciden.");

// Los seis sólo vigilan piedra y binder: acá se compara cada gramo enviado contra el leído, sin tolerancia.
const exacto = compararRetenidos(plan.aInsertar, delaBase);
// `exacto.comparados` cuenta lo ENVIADO, no lo leído: no sirve para notar una lectura corta. Lo que volvió de la base
// se cuenta acá: cuántos de los retenidos del plan tienen su par (molino, fecha, abertura) en lo que devolvió la base.
const claveDeLaBase = new Set(delaBase.flatMap((e) => e.retenidos.map((r) => `${e.molino}|${e.fecha}|${r.abertura_mm}`)));
const leidosDeLaBase = plan.aInsertar.reduce(
  (n, e) => n + e.retenidos.filter((r) => claveDeLaBase.has(`${e.molino}|${e.fecha}|${r.abertura_mm}`)).length,
  0
);
console.log(`\n== Cada retenido_g enviado contra el que devolvió la base: ${exacto.comparados} enviados · ${leidosDeLaBase} encontrados en la base ==`);
if (exacto.difieren.length > 0) {
  for (const d of exacto.difieren) {
    console.error(`- ${d.molino} ${d.fecha}, abertura ${d.abertura_mm} mm: se envió ${d.enviado}, la base devolvió ${d.leido}`);
  }
  console.error(`\n${exacto.difieren.length} valor(es) difieren. Revisalo; para deshacer, seguí el aviso impreso arriba.`);
  cierre();
  process.exit(1);
}
console.log("Ninguno difiere.");
if (leidosDeLaBase !== retenidosEsperados) {
  console.error(
    `\nLA BASE DEVOLVIÓ ${leidosDeLaBase} DE LOS ${retenidosEsperados} RETENIDOS QUE DEBÍAN ESTAR (${ensayosEsperados} ensayos × ${RETENIDOS_POR_ENSAYO}): ` +
      '"ninguno difiere" NO vale como éxito, porque faltó leer parte de lo que se tenía que importar. Revisalo; para deshacer, usá el aviso impreso arriba.'
  );
  cierre();
  process.exit(1);
}
console.log(`La base devolvió los ${leidosDeLaBase} retenidos esperados (${ensayosEsperados} ensayos × ${RETENIDOS_POR_ENSAYO}) y ninguno difiere del enviado.`);
cierre();
