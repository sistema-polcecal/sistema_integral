// Compara lo que hay en el sistema contra las cuatro pestañas de la planilla de
// cantera —PERFORACIÓN, VOLADURAS, BOCHONES y CONSUMOS— y dice dónde difieren.
//
// Existe porque el espejo escribe de una sola vía y nada avisa si algo quedó
// distinto: una voladura cargada cuando CONSUMOS todavía no se espejaba salía en
// el informe de la planilla con 0 gramos, y la única forma de enterarse era
// generar el informe y mirarlo.
//
// También compara los GRAMOS DE EXPLOSIVO de cada voladura, que es el número que
// el informe de la planilla calcula desde CONSUMOS (Σ cantidad de los
// "Detonador" × 1000) contra el que calcula el sistema.
//
// Uso:
//   npx tsx scripts/revisar-espejo-cantera.mts                    # sólo informa
//   npx tsx scripts/revisar-espejo-cantera.mts --desde 2026-10-01 # sólo voladuras desde esa fecha
//   npx tsx scripts/revisar-espejo-cantera.mts --escribir         # vuelve a espejar lo que difiere
//   --sin-bochones                                                # no revisa ni escribe los bochones
//   --solo V21C326                                                # sólo esa voladura
//
// `--escribir` ESCRIBE EN LA PLANILLA DE PRODUCCIÓN: vuelve a espejar cada
// voladura y cada bochón que difiere (sus filas de PERFORACIÓN, VOLADURAS,
// BOCHONES y los renglones de CONSUMOS), y pisa lo que hubiera en esas filas,
// incluido lo que alguien tipeó a mano: manda el sistema. Correrlo primero sin
// la bandera y mirar la lista.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { leerValores } from "../lib/core/sheets.ts";
import { traerBochones, traerConsumosDe, traerInsumos, traerVoladuras, traerYacimientos } from "../lib/cantera/consultas.ts";
import { filaBochon, filaPerforacion, filasDeConsumos, filaVoladura, type RenglonPlano } from "../lib/cantera/planilla.ts";
import { espejarBochon, espejarVoladura } from "../lib/cantera/espejo.ts";

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf-8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const LIBRO = process.env.GOOGLE_SHEETS_CANTERA_ID || "1npg2BczhDN4MF49-fNG6kceSn4BINpUkF1ftFebVn9k";
const escribir = process.argv.includes("--escribir");
const sinBochones = process.argv.includes("--sin-bochones");
const iSolo = process.argv.indexOf("--solo");
const solo = iSolo >= 0 ? process.argv[iSolo + 1] : null;
const iDesde = process.argv.indexOf("--desde");
const desde = iDesde >= 0 ? process.argv[iDesde + 1] : null;

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const [yacimientos, insumos] = await Promise.all([traerYacimientos(sb as never), traerInsumos(sb as never)]);
const yacPorId = new Map(yacimientos.map((y) => [y.id, y]));
const nombreInsumo = new Map(insumos.map((i) => [i.id, i.nombre]));

let voladuras = await traerVoladuras(sb as never, {});
if (desde) voladuras = voladuras.filter((v) => (v.vol_fecha ?? v.perf_fin ?? "") >= desde);
if (solo) voladuras = voladuras.filter((v) => solo.split(",").includes(v.codigo));
const bochones = sinBochones ? [] : (await traerBochones(sb as never, {})).filter((b) => !desde || (b.fecha_voladura ?? b.fin ?? "") >= desde);
const consumos = await traerConsumosDe(sb as never, voladuras.map((v) => v.codigo));

const renglonesDe = (codigo: string): RenglonPlano[] =>
  consumos
    .filter((c) => c.voladura_codigo === codigo)
    .map((c) => ({
      insumo: c.insumo_raw ?? (c.insumo_id ? (nombreInsumo.get(c.insumo_id) ?? null) : null),
      cantidad: c.cantidad,
      precio_usd: c.precio_usd,
      tipo: c.tipo,
    }));

const leer = (pestana: string) => leerValores(LIBRO, pestana, { sinFormato: true });
const [perf, vol, boch, cons] = await Promise.all([leer("PERFORACIÓN"), leer("VOLADURAS"), leer("BOCHONES"), leer("CONSUMOS")]);

// ── Comparar una fila esperada (como se escribe) contra la que hay ──
const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function comoNumero(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return null;
  const f = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (f) return Math.round((Date.UTC(Number(f[3]), Number(f[2]) - 1, Number(f[1])) - Date.UTC(1899, 11, 30)) / 86400000);
  const n = Number(v.replace("%", ""));
  if (v.trim() === "" || !isFinite(n)) return null;
  return v.trim().endsWith("%") ? n / 100 : n; // "4%" es 0,04 en la planilla
}
function iguales(esperado: string | number, hallado: unknown): boolean {
  const vacioE = esperado === "";
  const vacioH = hallado === undefined || hallado === null || hallado === "";
  if (vacioE || vacioH) return vacioE === vacioH;
  // Un número tiene que estar como NÚMERO en la planilla: "52.5" guardado como
  // texto, o una profundidad convertida en fecha, es justo lo que hay que ver.
  if (typeof esperado === "number") {
    return typeof hallado === "number" && Math.abs(esperado - hallado) <= Math.max(0.01, Math.abs(esperado) * 1e-6);
  }
  return String(esperado).trim().toLowerCase() === String(hallado).trim().toLowerCase();
}
const filaDe = (tabla: string[][], codigo: string) => tabla.slice(1).find((f) => String(f[0] ?? "").trim() === codigo);

let diferencias = 0;
const volConDiferencias = new Set<string>();
const bochonesConDiferencias = new Set<string>();
/** Columnas que no se comparan: la H de VOLADURAS ("Explosivos") es un texto armado a partir de CONSUMOS —que se compara aparte— y la planilla lo escribe en minúscula y con coma. */
const SIN_COMPARAR = new Set(["VOLADURAS:7"]);
/**
 * Columnas que se informan pero no justifican por sí solas reescribir una fila:
 * "Coincide" (L) y observaciones (M) de las dos pestañas — se tipean a mano y
 * reescribir la fila las pisaría, por ejemplo un COINCIDE que el sistema, sin
 * factura de Odoo vinculada, no puede reproducir.
 */
const COSMETICAS = new Set(["VOLADURAS:11", "VOLADURAS:12", "PERFORACIÓN:11", "PERFORACIÓN:12"]);
/**
 * La malla de diseño (P, Q, R, S de VOLADURAS) es cosmética si la planilla la
 * tiene VACÍA —el sistema la completa y no hace falta reescribir una fila sólo
 * por eso—, pero si la planilla tiene OTRA cosa (una fecha, un texto, 18225 en
 * vez de 18,225) es un dato mal escrito y sí.
 */
const COSMETICAS_SI_VACIAS = new Set(["VOLADURAS:15", "VOLADURAS:16", "VOLADURAS:17", "VOLADURAS:18"]);
function comparar(pestana: string, codigo: string, esperada: (string | number)[], hallada: string[] | undefined, columnas: string[]) {
  const marcar = () => (pestana === "BOCHONES" ? bochonesConDiferencias : volConDiferencias).add(codigo);
  if (!hallada) {
    console.log(`  ✗ ${pestana} ${codigo}: NO ESTÁ en la planilla`);
    diferencias++;
    marcar();
    return;
  }
  esperada.forEach((e, i) => {
    if (SIN_COMPARAR.has(`${pestana}:${i}`)) return;
    if (!iguales(e, hallada[i])) {
      const clave = `${pestana}:${i}`;
      const vacia = hallada[i] === undefined || hallada[i] === null || hallada[i] === "";
      if (!COSMETICAS.has(clave) && !(COSMETICAS_SI_VACIAS.has(clave) && vacia)) marcar();
      console.log(`  ✗ ${pestana} ${codigo} ${LETRAS[i]} (${columnas[i] ?? ""}): sistema=${JSON.stringify(e)}  planilla=${JSON.stringify(hallada[i] ?? "")}`);
      diferencias++;
    }
  });
}
const enc = (t: string[][]) => (t[0] ?? []).map(String);

console.log(`Voladuras a revisar: ${voladuras.length} · bochones: ${bochones.length}${desde ? ` (desde ${desde})` : ""}\n`);

console.log("── PERFORACIÓN / VOLADURAS ──");
for (const v of voladuras) {
  const yac = yacPorId.get(v.yacimiento_id) ?? null;
  const r = renglonesDe(v.codigo);
  comparar("PERFORACIÓN", v.codigo, filaPerforacion(v, yac), filaDe(perf, v.codigo), enc(perf));
  comparar("VOLADURAS", v.codigo, filaVoladura(v, yac, r), filaDe(vol, v.codigo), enc(vol));
}

console.log("\n── BOCHONES ──");
for (const b of bochones) {
  comparar("BOCHONES", b.codigo, filaBochon(b, yacPorId.get(b.yacimiento_id) ?? null), filaDe(boch, b.codigo), enc(boch));
}

console.log("\n── CONSUMOS y gramos de explosivo ──");
const consumosDeLaPlanilla = (codigo: string) => cons.slice(1).filter((f) => String(f[0] ?? "").trim() === codigo);
// El nombre del insumo no entra en la comparación: la planilla lo tiene tipeado
// a mano ("anfo premiun", "det. Nro. 8") y el sistema lo toma del catálogo. Lo
// que cambia el resultado es el tipo, la cantidad y el precio.
const clave = (tipo: unknown, _insumo: unknown, cantidad: unknown, precio: unknown) =>
  `${String(tipo ?? "").trim().toLowerCase()}|${comoNumero(cantidad) ?? ""}|${comoNumero(precio) ?? ""}`;

for (const v of voladuras) {
  const r = renglonesDe(v.codigo);
  const esperadas = filasDeConsumos(v.codigo, r);
  const halladas = consumosDeLaPlanilla(v.codigo);

  const gramosSistema = r.filter((x) => x.tipo === "detonador").reduce((s, x) => s + (x.cantidad ?? 0), 0) * 1000;
  const gramosPlanilla =
    halladas.filter((f) => String(f[1] ?? "").trim().toLowerCase() === "detonador").reduce((s, f) => s + (comoNumero(f[3]) ?? 0), 0) * 1000;

  const a = esperadas.map((f) => clave(f[1], f[2], f[3], f[4])).sort();
  const h = halladas.map((f) => clave(f[1], f[2], f[3], f[4])).sort();
  const igualesLosRenglones = a.length === h.length && a.every((x, i) => x === h[i]);

  if (!igualesLosRenglones || gramosSistema !== gramosPlanilla) {
    volConDiferencias.add(v.codigo);
    diferencias++;
    console.log(
      `  ✗ ${v.codigo} (${v.vol_fecha ?? "sin fecha de voladura"}): gramos sistema=${gramosSistema.toLocaleString("es-AR")}  planilla=${gramosPlanilla.toLocaleString("es-AR")}` +
        `  · renglones sistema=${esperadas.length} planilla=${halladas.length}`
    );
    const faltan = a.filter((x) => !h.includes(x));
    const sobran = h.filter((x) => !a.includes(x));
    if (faltan.length) console.log(`      sólo en el sistema: ${faltan.join("  ;  ")}`);
    if (sobran.length) console.log(`      sólo en la planilla: ${sobran.join("  ;  ")}`);
  }
}

// Códigos que están en CONSUMOS y ya no existen en el sistema
const codigosDelSistema = new Set(voladuras.map((v) => v.codigo));
const huerfanos = [...new Set(cons.slice(1).map((f) => String(f[0] ?? "").trim()).filter((c) => c && !codigosDelSistema.has(c)))];
if (!desde && huerfanos.length) console.log(`\n  (CONSUMOS tiene renglones de ${huerfanos.length} códigos que el sistema no tiene: ${huerfanos.join(", ")})`);

console.log(`\n${diferencias === 0 ? "✓ Todo coincide." : `${diferencias} diferencia(s).`}`);

// Google limita las escrituras por minuto (429): cada voladura son varias
// llamadas, así que se espacia una de otra en vez de reintentar a ciegas.
const pausa = () => new Promise((r) => setTimeout(r, 7000));
if (escribir) {
  for (const v of voladuras.filter((x) => volConDiferencias.has(x.codigo))) {
    await pausa();
    const res = await espejarVoladura(v, yacPorId.get(v.yacimiento_id) ?? null, renglonesDe(v.codigo));
    console.log(`  ${res.ok ? "✓" : "✗"} voladura ${v.codigo}${res.ok ? "" : ` — ${res.error}`}`);
    await sb
      .from("cantera_voladuras")
      .update(res.ok ? { sheets_pendiente: null, sheets_pendiente_en: null } : { sheets_pendiente: res.error ?? "no se pudo escribir", sheets_pendiente_en: new Date().toISOString() })
      .eq("codigo", v.codigo);
  }
  for (const b of bochones.filter((x) => bochonesConDiferencias.has(x.codigo))) {
    await pausa();
    const res = await espejarBochon(b, yacPorId.get(b.yacimiento_id) ?? null);
    console.log(`  ${res.ok ? "✓" : "✗"} bochón ${b.codigo}${res.ok ? "" : ` — ${res.error}`}`);
    await sb
      .from("cantera_bochones")
      .update(res.ok ? { sheets_pendiente: null, sheets_pendiente_en: null } : { sheets_pendiente: res.error ?? "no se pudo escribir", sheets_pendiente_en: new Date().toISOString() })
      .eq("codigo", b.codigo);
  }
}
