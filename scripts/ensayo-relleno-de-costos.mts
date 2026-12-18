/**
 * Ensayo: qué huecos de compra taparía la sincronización en los RI que hoy
 * saltea entera por `editado_en_app`.
 *
 * POR QUÉ EXISTE
 *
 * Desde la 027, tocar un RI en el SdG le pone `editado_en_app` y la
 * sincronización deja de pisarlo. Eso está bien y se escribió por una razón
 * medida: sin la marca, una corrida revirtió quince compras de `PEDIDO` a
 * `SIN_INICIAR`. Lo que no estaba previsto es el caso inverso, que desde
 * noviembre de 2026 es el que manda: alguien aprueba la comparativa acá y
 * después Compras **cierra el pedido escribiendo el costo en la planilla**,
 * donde el sistema ya no lo lee. Medido el 17/12/2026 sobre noviembre: 41 de
 * los 154 RI del mes tienen costo allá y nada acá —$33.024.213, el 51% del
 * gasto— y los 41 de 41 tienen la marca.
 *
 * NO REIMPLEMENTA LA REGLA, LA EJERCITA
 *
 * Llama a `rellenoDeLoEditado()`, a `estadoCompraDe()`, a `claveProveedor()` y
 * a `numeroDeLaPlanilla()` — los mismos que corren en producción. Un ensayo
 * con su propia copia de la regla puede decir una cosa mientras el código hace
 * otra, que es justo lo que un ensayo tiene que descartar.
 *
 * Lo único que no comparte con la sincronización es de dónde saca las filas:
 * acá se leen las ocho pestañas de área directo, en vez de pasar por
 * `leerPestana` con su guarda de planilla calculando.
 *
 * No escribe nada. Uso:
 *   npx tsx scripts/ensayo-relleno-de-costos.mts
 *   npx tsx scripts/ensayo-relleno-de-costos.mts --detalle
 */
import { readFileSync } from "node:fs";

const ruta = process.env.ENV_PATH
  ? new URL(`file://${process.env.ENV_PATH.replace(/\\/g, "/")}`)
  : new URL("../.env.local", import.meta.url);
for (const line of readFileSync(ruta, "utf-8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const { createAdminClient } = await import("../lib/supabase/admin.ts");
const { traerTodo } = await import("../lib/core/paginado.ts");
const { indicePorClave } = await import("../lib/core/proveedores.ts");
const { obtenerToken, SCOPE_SHEETS_LECTURA } = await import("../lib/core/google.ts");
const { estadoCompraDe, claveProveedor, numeroDeLaPlanilla, indexarColumnas } =
  await import("../lib/compras/sheets.ts");
const { rellenoDeLoEditado, ORDEN_DE_COMPRA } = await import("../lib/compras/rellenoDeLoEditado.ts");
type EstadoCompra = keyof typeof ORDEN_DE_COMPRA;

const DETALLE = process.argv.includes("--detalle");
const MASTER = process.env.COMPRAS_SHEET_ID ?? "1hnfYHaWBprT9UGOETSoQ9GQCl3B1ZezPr5FPbCrUO80";

/** Las pestañas por área del master: las mismas que elige `esPestanaDeArea`. */
const PESTANIAS = [
  "RI MANTENIMIENTO", "RI ALMACÉN", "RI TALLER VIAL", "RI LABORATORIO",
  "RI OTRA", "RI PRODUCCIÓN", "RI DESPACHO", "RI CANTERA",
];

const token = await obtenerToken([SCOPE_SHEETS_LECTURA]);
const admin = createAdminClient();

/* ── Lo que el sistema ya tiene ──────────────────────────────────────────── */

interface Ri {
  nro_ri: number; fecha: string; estado_compra: EstadoCompra;
  costo_iva: number | null; costo_envio: number | null;
  proveedor_id: string | null; editado_en_app: boolean;
}
const ris = (await traerTodo<Ri>((d, h) =>
  admin.from("compras_requerimientos")
    .select("nro_ri, fecha, estado_compra, costo_iva, costo_envio, proveedor_id, editado_en_app")
    .range(d, h)
)) as unknown as Ri[];
const base = new Map(ris.map((r) => [r.nro_ri, r]));
const marcados = ris.filter((r) => r.editado_en_app).length;
console.log(`RI en la base: ${ris.length}  ·  con editado_en_app: ${marcados}`);

// El padrón, para resolver el nombre de la planilla al id como hace la
// sincronización. Un proveedor que no esté acá da `null`, y entonces no hay
// nada que rellenar: es lo mismo que hace `asegurarProveedores` al no encontrarlo.
const { data: proveedores } = await admin.from("proveedores").select("id, nombre");
const porNombre = indicePorClave(proveedores ?? [], claveProveedor);

/* ── Lo que dicen las pestañas de área ───────────────────────────────────── */

let filasLeidas = 0;
let tocados = 0, plata = 0, costosNuevos = 0, enviosNuevos = 0, provNuevos = 0, estadosNuevos = 0;
const retrocesos: string[] = [];
const detalle: string[] = [];
const porMes = new Map<string, { n: number; plata: number }>();

for (const p of PESTANIAS) {
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${MASTER}/values/` +
      `${encodeURIComponent(`'${p}'!A1:S`)}?valueRenderOption=UNFORMATTED_VALUE` +
      `&dateTimeRenderOption=FORMATTED_STRING`,
    { headers: { Authorization: `Bearer ${token}` } }
  ).then((x) => x.json());
  if (r.error) { console.error(`${p}: ${r.error.message}`); continue; }
  const filas: unknown[][] = r.values ?? [];

  // Las columnas salen de `indexarColumnas`, el mismo indexador que usa la
  // sincronización, con su diccionario de alias. Una búsqueda propia acá no
  // es "lo mismo más simple": la primera versión de este ensayo buscaba
  // `c === "PROVEEDOR"` y `COSTO`+`IVA` por contenido, y **se salteó enteras
  // tres pestañas** —ALMACÉN, LABORATORIO y PRODUCCIÓN— que son justo las que
  // llevaban el grueso del costo de noviembre. El ensayo decía 64 RI y
  // $14,1 M donde la regla real da otra cosa.
  const idx = indexarColumnas((filas[0] as string[]) ?? []);
  const iProv = idx.proveedor, iEst = idx.estado, iCosto = idx.costo_iva, iEnvio = idx.costo_envio;
  if (iCosto < 0 || iEst < 0 || iProv < 0) {
    console.error(
      `${p}: el indexador no encontró ` +
        [iCosto < 0 && "COSTO + IVA", iEst < 0 && "ESTADO", iProv < 0 && "PROVEEDOR"]
          .filter(Boolean).join(", ") +
        `. Encabezados: ${JSON.stringify(filas[0])}`
    );
    continue;
  }

  for (const f of filas.slice(1)) {
    const nro = Number(f[0]);
    if (!Number.isFinite(nro)) continue;
    const b = base.get(nro);
    // Sólo las que hoy se saltean enteras: el resto el `upsert` las pisa igual.
    if (!b || !b.editado_en_app) continue;
    filasLeidas++;

    const nombreProv = String(f[iProv] ?? "").trim();
    const dePlanilla = {
      costo_iva: numeroDeLaPlanilla(f[iCosto]),
      costo_envio: iEnvio >= 0 ? numeroDeLaPlanilla(f[iEnvio]) : null,
      proveedor_id: nombreProv ? porNombre.get(claveProveedor(nombreProv)) ?? null : null,
      estado_compra: estadoCompraDe(f[iEst]).estado as EstadoCompra | null,
    };

    // El caso que la guarda del estado existe para frenar. Se cuenta aparte
    // porque es la medición que justifica el `>` y no un `!==`.
    if (dePlanilla.estado_compra !== null &&
        ORDEN_DE_COMPRA[dePlanilla.estado_compra] >= 0 &&
        ORDEN_DE_COMPRA[b.estado_compra] >= 0 &&
        ORDEN_DE_COMPRA[dePlanilla.estado_compra] < ORDEN_DE_COMPRA[b.estado_compra]) {
      retrocesos.push(`RI ${nro}  base=${b.estado_compra}  planilla=${dePlanilla.estado_compra}  (${p})`);
    }

    const parche = rellenoDeLoEditado(dePlanilla, b);
    if (!parche) continue;

    tocados++;
    if (parche.costo_iva !== undefined) { costosNuevos++; plata += parche.costo_iva; }
    if (parche.costo_envio !== undefined) enviosNuevos++;
    if (parche.proveedor_id !== undefined) provNuevos++;
    if (parche.estado_compra !== undefined) estadosNuevos++;

    const mes = String(b.fecha).slice(0, 7);
    const v = porMes.get(mes) ?? { n: 0, plata: 0 };
    v.n++; v.plata += parche.costo_iva ?? 0;
    porMes.set(mes, v);

    if (DETALLE) {
      detalle.push(
        `RI ${String(nro).padStart(4)} ${String(b.fecha).slice(0, 10)}  ` +
          (parche.costo_iva !== undefined ? `costo +${parche.costo_iva.toLocaleString("es-AR")}  ` : "") +
          (parche.costo_envio !== undefined ? `envío +${parche.costo_envio.toLocaleString("es-AR")}  ` : "") +
          (parche.proveedor_id !== undefined ? `proveedor «${nombreProv}»  ` : "") +
          (parche.estado_compra !== undefined ? `estado ${b.estado_compra} → ${parche.estado_compra}` : "")
      );
    }
  }
}

console.log(`Filas de RI marcados leídas en las pestañas de área: ${filasLeidas}\n`);

console.log("── Lo que el relleno tocaría ──");
console.log(`RI tocados:            ${tocados}`);
console.log(`  costo que entra:     ${costosNuevos} RI, $${plata.toLocaleString("es-AR")}`);
console.log(`  envío que entra:     ${enviosNuevos} RI`);
console.log(`  proveedor que entra: ${provNuevos} RI`);
console.log(`  estado que avanza:   ${estadosNuevos} RI`);

console.log("\n── Por mes ──");
for (const [m, v] of [...porMes].sort())
  console.log(`  ${m}  ${String(v.n).padStart(4)} RI   $${v.plata.toLocaleString("es-AR")}`);

console.log(`\n── Retrocesos que la guarda frena: ${retrocesos.length} ──`);
if (retrocesos.length) {
  console.log("  Son la prueba de que el `>` de `ORDEN_DE_COMPRA` hace falta. Medido el");
  console.log("  17/12/2026: la planilla está ATRÁS del sistema en 1.806 RI y ADELANTE en");
  console.log("  70 — casi todos `PEDIDO` allá contra `RECIBIDO` acá, porque recibir es");
  console.log("  una acción del SdG (Despacho cierra la recepción y valida el remito en");
  console.log("  Odoo) y la planilla nunca se entera. Sin la guarda, una corrida desharía");
  console.log("  1.806 recepciones: el mismo accidente de los quince `PEDIDO →");
  console.log("  SIN_INICIAR` por el que existe `editado_en_app`, multiplicado por cien.");
  retrocesos.slice(0, 20).forEach((r) => console.log("    " + r));
  if (retrocesos.length > 20) console.log(`    … y ${retrocesos.length - 20} más`);
}

if (DETALLE) { console.log("\n── Detalle ──"); detalle.slice(0, 150).forEach((d) => console.log("  " + d)); }
