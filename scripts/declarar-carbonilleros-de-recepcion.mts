/**
 * Quién de los que trae material por la recepción de Despacho llega al stock de
 * carbonilla de Calidad, y quién no.
 *
 * POR QUÉ EXISTE
 *
 * Desde el 02/12/2026 la recepción es la **única entrada** de esos proveedores:
 * el sector deja de tipear esas entradas en la planilla. Un proveedor que no
 * llega al carbonillero no entra al stock, y con una sola puerta eso ya no lo
 * tapa nadie — `controlarContraOdoo` dejó de insertar el 13/10/2026.
 *
 * Medido el 02/12/2026: **8 de los 10** proveedores de
 * `despacho_recepcion_proveedores` llegaban. Los dos que no:
 *
 *   - **SOSA**: el carbonillero existe (`00008`, partner 1120) pero con
 *     `proveedor_id` en null, y el proveedor del núcleo no tiene vínculo en
 *     `proveedores_odoo`. Las dos puertas de `anotarLaRecepcionEnElStock()`
 *     fallan. Se arregla enganchando el proveedor; no se crea nada.
 *   - **CARBONELLA SRL (POLETTI)**: no tiene carbonillero. Se da de alta.
 *
 * EL CÓDIGO Y EL TIPO DE CARBÓN NO SE INVENTAN. La pestaña
 * `Listado articulos GRAL` de la planilla ya tiene
 * `00002 · CARBONELLA SRL (POLETTI) · … · VEGETAL`, y `00002` no lo usa ningún
 * otro carbonillero del SdG. Si se inventara un código, la fila que el sistema
 * escriba en la planilla no la reconocería la lectura y el camión volvería a la
 * bandeja de «sin reconocer» — enlazar al que se le parece es peor que dejar en
 * null, y acá no hace falta ni una cosa ni la otra porque el dato está.
 *
 *   npx tsx --env-file=.env.local scripts/declarar-carbonilleros-de-recepcion.mts
 *   npx tsx --env-file=.env.local scripts/declarar-carbonilleros-de-recepcion.mts --aplicar
 *
 * Sin `--aplicar` **no escribe nada**. Sale 0 si los diez llegan; 1 si falta
 * alguno. Ése es el control: después de aplicar tiene que dar **10 de 10**.
 */
import { createClient } from "@supabase/supabase-js";

const APLICAR = process.argv.includes("--aplicar");

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const LLAVE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !LLAVE) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}
const sb = createClient(URL, LLAVE, { auth: { persistSession: false } });

/** Los dos arreglos, con sus ids escritos. Son datos medidos, no parámetros. */
const SOSA = {
  proveedor_id: "fd00deef-72ad-4c26-beb5-962abf61692d",
  odoo_partner_id: 1120,
  codigo_planilla: "00008",
};
const CARBONELLA = {
  proveedor_id: "2af4426c-e619-4217-b7dc-d3e41265e7c8",
  // El de Polcecal. Carbonella tiene dos vínculos, uno por empresa (2625 y
  // 1959); las recepciones son de Polcecal, que es la empresa de los otros doce
  // carbonilleros.
  odoo_partner_id: 2625,
  empresa_id: "4e5899f4-505d-45eb-89ae-5d5f63128591",
  carbon: "vegetal",
  codigo_planilla: "00002",
  nombre_planilla: "CARBONELLA SRL (POLETTI)",
  activo: true,
};

interface Carbonillero {
  id: string;
  proveedor_id: string | null;
  odoo_partner_id: number;
  carbon: string;
  nombre_planilla: string;
  codigo_planilla: string;
  activo: boolean;
}

async function medir() {
  const [{ data: recProv }, { data: provs }, { data: carbs }, { data: vinculos }] =
    await Promise.all([
      sb.from("despacho_recepcion_proveedores").select("proveedor_id, nombre_planilla, activo"),
      sb.from("proveedores").select("id, nombre"),
      sb
        .from("calidad_carbonilleros")
        .select("id, proveedor_id, odoo_partner_id, carbon, nombre_planilla, codigo_planilla, activo")
        .eq("activo", true),
      sb.from("proveedores_odoo").select("proveedor_id, odoo_partner_id"),
    ]);

  const nombreDe = new Map((provs ?? []).map((p) => [p.id as string, p.nombre as string]));
  const partnersDe = new Map<string, number[]>();
  for (const v of vinculos ?? []) {
    const l = partnersDe.get(v.proveedor_id as string) ?? [];
    l.push(v.odoo_partner_id as number);
    partnersDe.set(v.proveedor_id as string, l);
  }

  let llegan = 0;
  const faltan: string[] = [];

  console.log("proveedor".padEnd(42), "| llega | por dónde           | carbón");
  for (const rp of recProv ?? []) {
    const id = rp.proveedor_id as string;
    const lista = (carbs ?? []) as Carbonillero[];
    const porNucleo = lista.find((c) => c.proveedor_id === id);
    const partners = partnersDe.get(id) ?? [];
    const porPartner = porNucleo ? undefined : lista.find((c) => partners.includes(c.odoo_partner_id));
    const c = porNucleo ?? porPartner;

    if (c) llegan++;
    else faltan.push(nombreDe.get(id) ?? id);

    console.log(
      String(nombreDe.get(id) ?? id).padEnd(42),
      "|", c ? "SÍ   " : "NO   ",
      "|", (porNucleo ? "proveedor_id" : porPartner ? `partner ${porPartner.odoo_partner_id}` : "ninguna").padEnd(19),
      "|", c?.carbon ?? "-"
    );
  }

  const total = (recProv ?? []).length;
  console.log(`\n${llegan} de ${total} llegan al stock.`);
  if (faltan.length) console.log("No llegan:", faltan.join(", "));
  return { llegan, total };
}

async function aplicar() {
  console.log("\n── Aplicando ──");

  // SOSA: sólo engancha, y sólo si está suelto.
  const { data: sosa } = await sb
    .from("calidad_carbonilleros")
    .select("id, proveedor_id")
    .eq("odoo_partner_id", SOSA.odoo_partner_id)
    .eq("codigo_planilla", SOSA.codigo_planilla)
    .maybeSingle<{ id: string; proveedor_id: string | null }>();

  if (!sosa) {
    console.log("SOSA: no encontré el carbonillero 00008/partner 1120. No toco nada.");
  } else if (sosa.proveedor_id) {
    console.log(`SOSA: ya tiene proveedor (${sosa.proveedor_id}). No toco nada.`);
  } else {
    const { error } = await sb
      .from("calidad_carbonilleros")
      .update({ proveedor_id: SOSA.proveedor_id, actualizado_en: new Date().toISOString() })
      .eq("id", sosa.id);
    console.log(error ? `SOSA: ${error.message}` : "SOSA: enganchada al proveedor del núcleo.");
  }

  // CARBONELLA: alta, y sólo si no hay ya uno para ese proveedor.
  const { data: yaEsta } = await sb
    .from("calidad_carbonilleros")
    .select("id")
    .eq("proveedor_id", CARBONELLA.proveedor_id)
    .maybeSingle<{ id: string }>();

  if (yaEsta) {
    console.log(`CARBONELLA: ya tiene carbonillero (${yaEsta.id}). No toco nada.`);
  } else {
    const { error } = await sb.from("calidad_carbonilleros").insert(CARBONELLA);
    console.log(error ? `CARBONELLA: ${error.message}` : "CARBONELLA: dada de alta.");
  }
}

const antes = await medir();
if (APLICAR) {
  await aplicar();
  console.log("\n── Después ──");
  const despues = await medir();
  process.exit(despues.llegan === despues.total ? 0 : 1);
}
process.exit(antes.llegan === antes.total ? 0 : 1);
