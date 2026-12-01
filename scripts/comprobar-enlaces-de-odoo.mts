/**
 * Dice cuáles de los enlaces a Odoo que guarda el SdG siguen siendo válidos.
 *
 *   npx tsx scripts/comprobar-enlaces-de-odoo.mts
 *   ENV_PATH=.env.produccion npx tsx scripts/comprobar-enlaces-de-odoo.mts
 *
 * No escribe una sola línea, ni en Odoo ni en Supabase.
 *
 * ── POR QUÉ HACE FALTA ──────────────────────────────────────────
 *
 * El SdG guarda ids de Odoo en quince tablas, y un id **no significa nada
 * fuera de la instancia donde se leyó**. Producción estuvo apuntando a builds
 * de staging —tres mudanzas en cinco semanas, cada una una copia nueva de la
 * base— y recién el 01/12/2026 se conectó la instancia real. Todo lo que el
 * SdG escribió o leyó en el medio quedó con ids de una base que ya no es la
 * que mira.
 *
 * Lo que vuelve esto urgente y no cosmético: **un id que no existe falla
 * ruidosamente, pero un id que existe y es otra cosa no falla nunca**. El
 * enlace abre la orden equivocada, la ficha muestra el partner equivocado, y
 * nada en el sistema lo nota. Es exactamente «enlazar al que se le parece» con
 * otro nombre — ver la regla del final de CLAUDE.md.
 *
 * ── LA PRUEBA, Y POR QUÉ NO NECESITA SABER NADA MÁS ─────────────
 *
 * Casi todas estas tablas guardan **el id y el nombre juntos** (`2589` y
 * `P02589`). Eso alcanza: se le pregunta a la instancia conectada cómo se
 * llama el registro `2589` y se compara. Si no coincide, el enlace es de otra
 * base. No hace falta saber contra qué instancia se escribió originalmente, ni
 * tener la vieja a mano — que es justamente lo que no se puede conseguir,
 * porque los builds de staging se reciclan y desaparecen.
 *
 * `proveedores_odoo` es la excepción: guarda el id y no el nombre. Ahí la
 * prueba es el CUIT, que es con lo que se hizo el cruce (`cruzarProveedores`
 * no enlaza por nombre parecido, nunca), así que un partner cuyo `vat` no
 * coincide con el de la ficha es un enlace que no se sostiene.
 *
 * ── LOS TRES ESTADOS, QUE NO SON DOS ────────────────────────────
 *
 * - **coincide**: el id existe y se llama como decíamos. Sirve.
 * - **no existe**: el id no está en esta base. Rompe a la vista: el enlace da
 *   404. Molesto y honesto.
 * - **ES OTRO**: el id existe y es un registro distinto. Éste es el peligroso
 *   y el que justifica el script.
 */

import { readFileSync } from "node:fs";

const RUTA_ENV = process.env.ENV_PATH ?? ".env.local";
for (const linea of readFileSync(RUTA_ENV, "utf8").split(/\r?\n/)) {
  const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}

const { createClient } = await import("@supabase/supabase-js");
const { buscarLeer, dondeApuntaOdoo, hayCredencialesOdoo, avisoDeCredencialesFaltantes } =
  await import("../lib/odoo/client.ts");
const { normalizarCuit } = await import("../lib/core/cuit.ts");

if (!hayCredencialesOdoo()) {
  console.error(avisoDeCredencialesFaltantes());
  process.exit(1);
}

const apunta = dondeApuntaOdoo();
console.log(`Odoo: ${apunta.url}`);
console.log(`Base: ${apunta.base}${apunta.esStaging ? "   ← STAGING" : ""}`);
if (apunta.esStaging) {
  console.log(
    "\nOjo: esto compara los enlaces contra STAGING. Para saber si sirven en\n" +
      "producción hay que correrlo con ODOO_URL/ODOO_DB de la instancia real\n" +
      "(ENV_PATH=.env.produccion).\n"
  );
}
console.log();

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
);

type Fila = Record<string, unknown>;

/**
 * Lee de a lotes: un `.in()` con cientos de ids arma una URL que Odoo rechaza.
 *
 * `active_test: false` no es decoración. Odoo le agrega `active = True` a todo
 * dominio sin que se lo pidan, así que un producto archivado vuelve como «no
 * existe» — y archivar es justamente lo que se le hace a un duplicado. La
 * primera corrida de esto dio siete productos de Calidad «inexistentes», y uno
 * se llamaba «Carbonilla (Archivado)». Archivado no es borrado: el enlace
 * sigue siendo correcto.
 */
async function leerPorId<T extends Fila>(modelo: string, ids: number[], campos: string[]): Promise<Map<number, T>> {
  const mapa = new Map<number, T>();
  for (let i = 0; i < ids.length; i += 200) {
    const lote = ids.slice(i, i + 200);
    const filas = await buscarLeer<T>(modelo, [["id", "in", lote]], campos, {
      contexto: { active_test: false },
    });
    for (const f of filas) mapa.set(f.id as number, f);
  }
  return mapa;
}

interface Caso {
  /** Cómo se llama en el informe. */
  titulo: string;
  tabla: string;
  modelo: string;
  /** La columna de Supabase con el id de Odoo. */
  columnaId: string;
  /** El campo de Odoo contra el que se compara, y la columna que lo guarda. */
  campo: string;
  columnaEsperada: string | null;
  /** Columnas extra que hay que traer de Supabase para el informe. */
  extra?: string[];
  /** Cómo se dice la fila en el informe. */
  etiqueta?: (f: Fila) => string;
}

const CASOS: Caso[] = [
  {
    titulo: "Órdenes de compra creadas por el SdG",
    tabla: "compras_odoo_ordenes",
    modelo: "purchase.order",
    columnaId: "odoo_order_id",
    campo: "name",
    columnaEsperada: "odoo_nombre",
  },
  {
    titulo: "Facturas del buzón ya enlazadas a un asiento",
    tabla: "facturas_proveedor",
    modelo: "account.move",
    columnaId: "odoo_move_id",
    campo: "name",
    columnaEsperada: "odoo_nombre",
  },
  {
    titulo: "Artículos del catálogo",
    tabla: "productos",
    modelo: "product.product",
    columnaId: "odoo_product_id",
    campo: "default_code",
    columnaEsperada: "odoo_default_code",
  },
  {
    titulo: "Productos de Calidad",
    tabla: "calidad_productos_odoo",
    modelo: "product.product",
    columnaId: "odoo_product_id",
    campo: "name",
    columnaEsperada: "odoo_product_nombre",
  },
  {
    titulo: "Productos de Compras",
    tabla: "compras_producto_odoo",
    modelo: "product.product",
    columnaId: "odoo_product_id",
    campo: "name",
    columnaEsperada: "odoo_product_nombre",
  },
  {
    titulo: "Remitos de Despacho",
    tabla: "despacho_ordenes_carga",
    modelo: "stock.picking",
    columnaId: "odoo_picking_id",
    campo: "name",
    columnaEsperada: "odoo_picking_name",
  },
  {
    titulo: "Asientos de voladuras (Cantera)",
    tabla: "cantera_voladuras",
    modelo: "account.move",
    columnaId: "vol_odoo_move_id",
    campo: "name",
    columnaEsperada: "vol_odoo_move_name",
  },
  {
    titulo: "Asientos de perforación (Cantera)",
    tabla: "cantera_voladuras",
    modelo: "account.move",
    columnaId: "perf_odoo_move_id",
    campo: "name",
    columnaEsperada: "perf_odoo_move_name",
  },
  {
    titulo: "Asientos de bochones (Cantera)",
    tabla: "cantera_bochones",
    modelo: "account.move",
    columnaId: "odoo_move_id",
    campo: "name",
    columnaEsperada: "odoo_move_name",
  },
  {
    titulo: "Empresas",
    tabla: "empresas",
    modelo: "res.company",
    columnaId: "odoo_company_id",
    campo: "name",
    columnaEsperada: null,
    extra: ["nombre"],
  },
];

interface Resultado {
  titulo: string;
  total: number;
  coinciden: number;
  noExisten: { id: number; decia: string }[];
  sonOtro: { id: number; decia: string; esAhora: string }[];
}

const resultados: Resultado[] = [];

for (const caso of CASOS) {
  const columnas = [caso.columnaId, caso.columnaEsperada, ...(caso.extra ?? [])].filter(
    Boolean
  ) as string[];
  const { data, error } = await db
    .from(caso.tabla)
    .select(columnas.join(", "))
    .not(caso.columnaId, "is", null);

  if (error) {
    console.log(`${caso.titulo}: no se pudo leer ${caso.tabla} — ${error.message}`);
    continue;
  }

  const filas = (data ?? []) as unknown as Fila[];
  if (!filas.length) {
    resultados.push({ titulo: caso.titulo, total: 0, coinciden: 0, noExisten: [], sonOtro: [] });
    continue;
  }

  const ids = [...new Set(filas.map((f) => Number(f[caso.columnaId])))];
  const enOdoo = await leerPorId(caso.modelo, ids, [caso.campo]);

  const r: Resultado = { titulo: caso.titulo, total: filas.length, coinciden: 0, noExisten: [], sonOtro: [] };
  for (const f of filas) {
    const id = Number(f[caso.columnaId]);
    const reg = enOdoo.get(id);
    const decia = caso.columnaEsperada ? String(f[caso.columnaEsperada] ?? "") : String(f[caso.extra![0]] ?? "");
    if (!reg) {
      r.noExisten.push({ id, decia });
      continue;
    }
    const ahora = reg[caso.campo] === false ? "" : String(reg[caso.campo] ?? "");
    // Sin nombre guardado no hay con qué comparar: se informa lo que hay.
    if (caso.columnaEsperada === null) {
      r.coinciden++;
      continue;
    }
    if (decia && ahora && decia.trim() !== ahora.trim()) r.sonOtro.push({ id, decia, esAhora: ahora });
    else r.coinciden++;
  }
  resultados.push(r);
}

// ── proveedores_odoo: la prueba es el CUIT, no el nombre ────────
{
  const { data: enlaces, error } = await db
    .from("proveedores_odoo")
    .select("proveedor_id, odoo_partner_id")
    .not("odoo_partner_id", "is", null);

  if (error) {
    console.log(`proveedores_odoo: no se pudo leer — ${error.message}`);
  } else {
    const filas = enlaces ?? [];
    const idsProv = [...new Set(filas.map((f) => f.proveedor_id as string))];
    const cuitPorProveedor = new Map<string, string | null>();
    const nombrePorProveedor = new Map<string, string>();
    for (let i = 0; i < idsProv.length; i += 200) {
      const { data: provs } = await db
        .from("proveedores")
        .select("id, nombre, cuit")
        .in("id", idsProv.slice(i, i + 200));
      for (const p of provs ?? []) {
        cuitPorProveedor.set(p.id as string, (p.cuit as string | null) ?? null);
        nombrePorProveedor.set(p.id as string, p.nombre as string);
      }
    }

    const ids = [...new Set(filas.map((f) => Number(f.odoo_partner_id)))];
    const partners = await leerPorId<Fila>("res.partner", ids, ["name", "vat"]);

    const r: Resultado = {
      titulo: "Enlaces proveedor → partner de Odoo",
      total: filas.length,
      coinciden: 0,
      noExisten: [],
      sonOtro: [],
    };
    let sinCuitDeNuestroLado = 0;
    for (const f of filas) {
      const id = Number(f.odoo_partner_id);
      const nombre = nombrePorProveedor.get(f.proveedor_id as string) ?? "?";
      const p = partners.get(id);
      if (!p) {
        r.noExisten.push({ id, decia: nombre });
        continue;
      }
      const nuestro = normalizarCuit(cuitPorProveedor.get(f.proveedor_id as string) ?? null);
      const suyo = normalizarCuit(p.vat === false ? null : (p.vat as string | null));
      if (!nuestro) {
        // El cruce sólo enlaza por CUIT, así que una ficha sin CUIT con enlace
        // guardado es un resto de antes o de otra base: se informa aparte.
        sinCuitDeNuestroLado++;
        continue;
      }
      if (suyo && nuestro !== suyo) {
        r.sonOtro.push({ id, decia: `${nombre} (CUIT ${nuestro})`, esAhora: `${p.name} (CUIT ${suyo})` });
      } else if (!suyo) {
        r.sonOtro.push({ id, decia: `${nombre} (CUIT ${nuestro})`, esAhora: `${p.name} (sin CUIT en Odoo)` });
      } else {
        r.coinciden++;
      }
    }
    resultados.push(r);
    if (sinCuitDeNuestroLado) {
      console.log(
        `Nota: ${sinCuitDeNuestroLado} enlaces cuelgan de una ficha sin CUIT. El cruce\n` +
          `no los pudo haber hecho por CUIT, así que no se pueden comprobar así.\n`
      );
    }
  }
}

// ── El informe ──────────────────────────────────────────────────

let hayOtro = 0;
let hayFaltante = 0;

for (const r of resultados) {
  if (r.total === 0) {
    console.log(`· ${r.titulo}: sin enlaces guardados.`);
    continue;
  }
  const estado =
    r.sonOtro.length > 0 ? "ES OTRO" : r.noExisten.length > 0 ? "falta" : "ok";
  console.log(
    `${estado === "ok" ? "·" : "!"} ${r.titulo}: ${r.coinciden}/${r.total} coinciden` +
      (r.noExisten.length ? `, ${r.noExisten.length} no existen` : "") +
      (r.sonOtro.length ? `, ${r.sonOtro.length} SON OTRO REGISTRO` : "")
  );
  for (const x of r.sonOtro.slice(0, 10)) {
    console.log(`     id ${x.id}: decíamos «${x.decia}» y es «${x.esAhora}»`);
  }
  if (r.sonOtro.length > 10) console.log(`     … y ${r.sonOtro.length - 10} más`);
  for (const x of r.noExisten.slice(0, 10)) {
    console.log(`     id ${x.id}: «${x.decia}» no está en esta base`);
  }
  if (r.noExisten.length > 10) console.log(`     … y ${r.noExisten.length - 10} más`);
  hayOtro += r.sonOtro.length;
  hayFaltante += r.noExisten.length;
}

console.log(`\nTotal: ${hayOtro} enlaces apuntan a otro registro, ${hayFaltante} a uno que no existe.`);
if (hayOtro) {
  console.log(
    "Los que apuntan a otro registro son los graves: no fallan, mienten.\n" +
      "Hay que borrarlos o rehacerlos antes de que alguien los siga."
  );
}
process.exit(hayOtro ? 1 : 0);
