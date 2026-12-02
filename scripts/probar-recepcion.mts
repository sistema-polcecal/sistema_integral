// Diagnóstico de la recepción de material, de punta a punta y SIN escribir nada.
//
// Recorre el mismo camino que el botón "Cerrar" de la balanza y se detiene justo
// antes de cada escritura: dice si Odoo contesta, si el proveedor está enlazado,
// qué `vals` exactos le mandaría a la orden de compra, y en qué fila de la
// planilla caería el renglón.
//
// Existe porque cuando el cierre falla **antes** de tocar Odoo, el motivo sale
// sólo por pantalla: `odoo_error` queda en null y la fila parece intacta. Dos
// recepciones del 30/11/2026 quedaron así, sin orden, sin fila y sin error.
//
// Uso: npx tsx scripts/probar-recepcion.mts [id-de-recepcion]
//
// Sin argumento usa la recepción más nueva que tenga bruto y tara. Lee la
// planilla de producción y **no la escribe**: la escritura real la hace la app.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { listarPestanas, leerValores } from "../lib/core/sheets.ts";
import { hayCredencialesOdoo, buscarLeer } from "../lib/odoo/client.ts";
import { resolverContextoDeOdoo } from "../lib/odoo/contexto.ts";
import { netoDeLaRecepcion, PESTANA_DEL_DETALLE, COLUMNA_QUE_MANDA } from "../lib/despacho/recepcion.ts";
import { origenDeLaRecepcion, valoresDeLaOrdenDeRecepcion } from "../lib/despacho/ordenDeCarbonilla.ts";
import { hayEspejoDeCarbonilla } from "../lib/despacho/espejoRecepcion.ts";

const RAIZ = "C:/Users/Usuario/Desktop/SdG PP/";
for (const line of readFileSync(RAIZ + ".env.local", "utf-8").split("\n")) {
  const m = line.match(/^([A-Z_0-9]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
);

const bien = (t: string) => console.log("  OK   " + t);
const mal = (t: string) => console.log("  MAL  " + t);

// ── 1. Las credenciales ──────────────────────────────────────
console.log("\n== 1. Credenciales ==");
console.log("  ODOO_URL:", process.env.ODOO_URL);
console.log("  ODOO_DB :", process.env.ODOO_DB);
if (hayCredencialesOdoo()) bien("Las cuatro variables de Odoo están.");
else mal("Faltan variables de Odoo.");
if (hayEspejoDeCarbonilla()) bien("GOOGLE_SHEETS_CARBONILLA_ID y la credencial de Google están.");
else mal("Falta GOOGLE_SHEETS_CARBONILLA_ID o la credencial de Google.");

// ── 2. La recepción ──────────────────────────────────────────
console.log("\n== 2. La recepción ==");
const id = process.argv[2];
let consulta = sb
  .from("despacho_recepciones")
  .select("*, proveedor:proveedores(nombre)")
  .order("cargado_en", { ascending: false })
  .limit(1);
if (id) consulta = sb.from("despacho_recepciones").select("*, proveedor:proveedores(nombre)").eq("id", id).limit(1);

const { data: filas, error: errorFila } = await consulta;
if (errorFila) { mal(errorFila.message); process.exit(1); }
const r = filas?.[0] as Record<string, any> | undefined;
if (!r) { mal("No hay ninguna recepción para probar."); process.exit(1); }

console.log(`  ${r.id}  ${r.fecha}  ${r.proveedor?.nombre ?? "?"}`);
const neto = netoDeLaRecepcion(r as never);
if (neto.problema) { mal(neto.problema); process.exit(1); }
if (neto.toneladas === null) { mal("Faltan el bruto o la tara: sin neto no hay orden."); process.exit(1); }
bien(`Neto: ${r.peso_bruto_kg} − ${r.peso_tara_kg} = ${neto.kg} kg = ${neto.toneladas} t`);
if (neto.aviso) console.log("  AVISO " + neto.aviso);

// ── 3. Lo que se resuelve antes de escribir nada ─────────────
console.log("\n== 3. Lo que tiene que estar antes de tocar Odoo ==");
if (!r.odoo_product_id) { mal("El proveedor no tiene producto de Odoo cargado."); process.exit(1); }
bien(`Producto: ${r.odoo_product_id} (${r.odoo_product_nombre})`);

const { data: empresa } = await sb
  .from("empresas").select("nombre, odoo_company_id").eq("id", r.empresa_id).maybeSingle();
const companyId = (empresa as any)?.odoo_company_id ?? null;
if (!companyId) { mal(`La empresa ${(empresa as any)?.nombre ?? ""} no está enlazada con Odoo.`); process.exit(1); }
bien(`Empresa: ${(empresa as any).nombre} → company_id ${companyId}`);

const { data: vinculo } = await sb
  .from("proveedores_odoo").select("odoo_partner_id")
  .eq("proveedor_id", r.proveedor_id).eq("empresa_id", r.empresa_id).maybeSingle();
const partnerId = (vinculo as any)?.odoo_partner_id ?? null;
if (!partnerId) { mal("El proveedor no está enlazado con Odoo en esa empresa."); process.exit(1); }
bien(`Proveedor → partner ${partnerId}`);

// ── 4. Odoo contesta ─────────────────────────────────────────
console.log("\n== 4. Odoo ==");
let contexto: any, uomId = 0;
try {
  const resuelto = await resolverContextoDeOdoo([companyId]);
  if (!resuelto.ok) { mal(resuelto.problemas.join(" ")); process.exit(1); }
  contexto = resuelto.contexto;
  bien("Contexto resuelto (tipo de operación, impuesto, monedas).");

  const unidades = await buscarLeer<{ id: number; name: string }>(
    "uom.uom", [["name", "=", "Toneladas"]], ["name"], { limite: 5 }
  );
  if (unidades.length !== 1) { mal(`Hay ${unidades.length} unidades "Toneladas": hace falta exactamente una.`); process.exit(1); }
  uomId = unidades[0].id;
  bien(`Unidad "Toneladas" → ${uomId}`);
} catch (e) {
  mal(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

const datosEmpresa = contexto.porEmpresa[companyId];
if (!datosEmpresa) { mal("No se resolvió el tipo de operación de la empresa."); process.exit(1); }
bien(`Tipo de operación: ${datosEmpresa.pickingTypeId} · impuesto: ${datosEmpresa.impuestoId ?? "ninguno"}`);

// ── 5. Los `vals` exactos, sin mandarlos ─────────────────────
console.log("\n== 5. Lo que se le mandaría a Odoo (NO se manda) ==");
const vals = valoresDeLaOrdenDeRecepcion({
  odooPartnerId: partnerId,
  odooCompanyId: companyId,
  pickingTypeId: datosEmpresa.pickingTypeId,
  productoId: r.odoo_product_id,
  uomId,
  impuestoId: datosEmpresa.impuestoId,
  monedaId: contexto.monedas.ARS ?? null,
  toneladas: neto.toneladas,
  fecha: r.fecha,
  cargadoEn: r.cargado_en,
  descripcion: r.odoo_product_nombre ?? "CARBONILLA",
  origen: origenDeLaRecepcion({ fecha: r.fecha, brutoKg: r.peso_bruto_kg, taraKg: r.peso_tara_kg }),
});
console.log(JSON.stringify(vals, null, 2).split("\n").map((l) => "  " + l).join("\n"));

// ── 6. La planilla, leyéndola ────────────────────────────────
console.log("\n== 6. La planilla (sólo lectura) ==");
const planilla = process.env.GOOGLE_SHEETS_CARBONILLA_ID!;
try {
  const pestanas = await listarPestanas(planilla);
  console.log("  Pestañas:", pestanas.map((p) => JSON.stringify(p)).join(", "));
  if (pestanas.includes(PESTANA_DEL_DETALLE)) bien(`La pestaña ${JSON.stringify(PESTANA_DEL_DETALLE)} existe.`);
  else mal(`No está la pestaña ${JSON.stringify(PESTANA_DEL_DETALLE)}.`);

  const letra = COLUMNA_QUE_MANDA;
  const columna = await leerValores(planilla, `${PESTANA_DEL_DETALLE}!${letra}1:${letra}`);
  bien(`Columna ${letra}: ${columna.length} filas con dato → la próxima caería en la ${columna.length + 1}.`);
  const ultimas = await leerValores(planilla, `${PESTANA_DEL_DETALLE}!A${Math.max(1, columna.length - 2)}:G${columna.length}`);
  console.log("  Últimos renglones:");
  for (const f of ultimas) console.log("   ", JSON.stringify(f));
} catch (e) {
  mal(e instanceof Error ? e.message : String(e));
}

console.log("\nListo. Nada se escribió.\n");
