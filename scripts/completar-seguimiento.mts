/**
 * Escribe en SEGUIMIENTO DE COMPRA las filas que le faltan a los pedidos
 * recientes.
 *
 * Por qué hace falta: medido el 24/12/2026 contra producción, **606 RI en
 * PEDIDO o RECIBIDO no tenían fila** en la planilla y **ninguno estaba en la
 * cola** (`seguimiento_pendiente` tenía una sola entrada, y era de otra cosa).
 * O sea que no iban a escribirse nunca: la cola sólo reintenta lo que falló
 * alguna vez, y a estos nadie los intentó. De 558 pedidos abiertos, 106 tenían
 * fila. El seguimiento, que es de donde mira quien no entra al sistema, estaba
 * mostrando una quinta parte de lo que había.
 *
 * Qué NO hace, y es deliberado: **no borra ni reordena nada**. La pestaña
 * conserva sus filas —incluidas unas 506 que el sistema no reconoce como
 * suyas, de antes de que llevara `seguimiento_fila`— y esto sólo agrega al
 * final lo que falta. Borrar perdería la columna `MAIL_ENVIADO`, que la
 * estampa un Apps Script de la planilla y no existe en la base.
 *
 * Cómo escribe: con `exportarSeguimiento()`, la misma función que usa el PATCH
 * del requerimiento, y **con una caché compartida**. Eso último no es una
 * optimización: `ubicarFila()` avanza `ultimaTomada` en memoria, así que sin
 * la caché los 199 calcularían la misma «primera fila libre» y se pisarían
 * entre ellos. Con ella, cada uno toma la siguiente.
 *
 * Es idempotente: `ubicarFila` busca el RI por su número en la columna A antes
 * de tomar una fila nueva, así que correrlo dos veces reescribe la misma fila
 * en vez de duplicarla.
 *
 * Uso:
 *   npx tsx scripts/completar-seguimiento.mts              # lista y no escribe
 *   npx tsx scripts/completar-seguimiento.mts --confirmar  # escribe
 *   npx tsx scripts/completar-seguimiento.mts --dias 30 --confirmar
 *
 * Sin `--confirmar` no toca la planilla: escribir ahí es producción, y una
 * corrida de 199 escrituras no es algo que convenga disparar por tipear mal un
 * número.
 */

import { readFileSync } from "node:fs";

const ruta = process.env.ENV_PATH
  ? new URL(`file://${process.env.ENV_PATH.replace(/\\/g, "/")}`)
  : new URL("../.env.local", import.meta.url);
for (const line of readFileSync(ruta, "utf-8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const args = process.argv.slice(2);
const CONFIRMAR = args.includes("--confirmar");
const DIAS = Number(args[args.indexOf("--dias") + 1]) || 14;
/** Entre un RI y el siguiente. La cuota de Sheets es por minuto, y cada RI
 *  gasta una escritura de celdas más una lectura de verificación. */
const RESPIRO_MS = Number(args[args.indexOf("--respiro") + 1]) || 1500;
/** Para probar con pocos antes de soltar la corrida entera. 0 es sin tope. */
const LIMITE = Number(args[args.indexOf("--limite") + 1]) || 0;

const { createClient } = await import("@supabase/supabase-js");
const { traerTodo } = await import("../lib/core/paginado.ts");
const { exportarSeguimiento, haySeguimiento } = await import("../lib/compras/seguimientoSheets.ts");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

if (!haySeguimiento()) {
  console.log("No hay GOOGLE_SHEETS_SEGUIMIENTO_ID en el entorno: no hay planilla que escribir.");
  process.exit(1);
}

const CORTE = new Date(Date.now() - DIAS * 24 * 3600 * 1000).toISOString().slice(0, 10);
console.log(`Pedidos marcados desde el ${CORTE} (${DIAS} días).`);

/*
 * Quién entra: los que el historial registra pasando a PEDIDO o RECIBIDO
 * dentro de la ventana. No se usa `fecha_pedido` porque está cargada en 68 de
 * 2.367 RI —es el día en que el SdG se enteró, y casi nunca se completa—, así
 * que cortar por ahí dejaría afuera a la mayoría de los que sí se marcaron.
 */
const { data: hist, error: eH } = await sb
  .from("compras_historial")
  .select("requerimiento_id, valor_nuevo, created_at")
  .eq("campo", "estado_compra")
  .in("valor_nuevo", ["PEDIDO", "RECIBIDO"])
  .gte("created_at", CORTE);
if (eH) {
  console.log("No se pudo leer el historial:", eH.message);
  process.exit(1);
}
const marcados = new Set((hist ?? []).map((h) => h.requerimiento_id as string));
console.log(`El historial registra ${marcados.size} RI marcados en esa ventana.`);

type RI = {
  id: string;
  nro_ri: number;
  estado_compra: string | null;
  seguimiento_fila: number | null;
};
const ris = await traerTodo<RI>((d, h) =>
  sb.from("compras_requerimientos").select("id, nro_ri, estado_compra, seguimiento_fila").range(d, h)
);

const todosLosQueFaltan = ris
  .filter((r) => marcados.has(r.id))
  .filter((r) => r.estado_compra === "PEDIDO" || r.estado_compra === "RECIBIDO")
  .filter((r) => r.seguimiento_fila == null)
  .sort((a, b) => a.nro_ri - b.nro_ri);
const faltan = LIMITE ? todosLosQueFaltan.slice(0, LIMITE) : todosLosQueFaltan;

const yaEstan = ris.filter((r) => marcados.has(r.id) && r.seguimiento_fila != null).length;
console.log(`De ésos, ${yaEstan} ya tienen fila y ${todosLosQueFaltan.length} no.`);
if (LIMITE) console.log(`Tope puesto: se toman los primeros ${faltan.length}.`);

if (faltan.length === 0) {
  console.log("No hay nada que escribir.");
  process.exit(0);
}

console.log("RI a escribir:", faltan.slice(0, 20).map((r) => r.nro_ri).join(", ") +
  (faltan.length > 20 ? `, … (+${faltan.length - 20})` : ""));

if (!CONFIRMAR) {
  console.log(
    `\nNo se escribió nada. Para hacerlo: npx tsx scripts/completar-seguimiento.mts --dias ${DIAS} --confirmar`
  );
  console.log(`Tardaría unos ${Math.ceil((faltan.length * RESPIRO_MS) / 60000)} minutos.`);
  process.exit(0);
}

// La caché compartida es lo que evita que todos tomen la misma fila libre.
const cache = {};
let escritos = 0;
const problemas: string[] = [];

for (const [i, r] of faltan.entries()) {
  const motivo = await exportarSeguimiento(r.id, cache);
  if (motivo) {
    problemas.push(`RI ${r.nro_ri}: ${motivo}`);
  } else {
    escritos++;
  }
  if ((i + 1) % 20 === 0 || i === faltan.length - 1) {
    console.log(`  ${i + 1}/${faltan.length} · escritos ${escritos} · con aviso ${problemas.length}`);
  }
  if (i < faltan.length - 1) await new Promise((ok) => setTimeout(ok, RESPIRO_MS));
}

console.log(`\nEscritos ${escritos} de ${faltan.length}.`);
if (problemas.length) {
  console.log(`Con aviso ${problemas.length} (quedan en la cola y se reintentan solos):`);
  for (const p of problemas.slice(0, 15)) console.log("   " + p);
}

// El control que importa: que ninguno haya quedado sin fila y que no haya dos
// RI en la misma, que es lo que pasaría si la caché no estuviera haciendo su
// trabajo.
const { data: despues } = await sb
  .from("compras_requerimientos")
  .select("nro_ri, seguimiento_fila")
  .in("id", faltan.map((r) => r.id));
const sinFila = (despues ?? []).filter((r) => r.seguimiento_fila == null);
const filas = (despues ?? []).map((r) => r.seguimiento_fila).filter((f) => f != null);
const repetidas = filas.length - new Set(filas).size;
console.log(`Control: ${sinFila.length} siguen sin fila · ${repetidas} filas repetidas entre ellos.`);
if (repetidas > 0) console.log("MAL: dos RI tomaron la misma fila. Mirar la planilla antes de seguir.");
