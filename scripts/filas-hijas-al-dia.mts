/**
 * Pone al día `compras_requerimiento_proveedores`.
 *
 * Esa tabla nació el 19/10/2026 con un `insert` dentro de su migración, y
 * **nadie la escribió nunca más**. Al 21/12/2026 eso dejaba 358 pedidos con
 * proveedor fuera de ella, entre el 20/08 y el 17/12, y 2 de esos 358 son
 * compras repartidas que el modelo no registró — su proveedor-lista todavía no
 * existía el día del backfill, así que aquél no podía verlas.
 *
 * Hay que correrlo **antes** de la migración que vuelve `proveedor_id` un
 * reflejo: un reflejo calculado sobre una tabla incompleta le borra el
 * proveedor a los que falten.
 *
 * **Y hay una segunda razón para tenerlo a mano, que apareció el 22/12/2026
 * corriéndolo de control.** La migración del reflejo se aplica a mano y el
 * código viaja por un deploy: entre una cosa y la otra, cualquier edición
 * desde la app escribe `proveedor_id` sin escribir la tabla hija, porque esa
 * ruta todavía es la vieja. El trigger NO lo tapa —sólo pisa la columna de un
 * pedido que ya tiene filas hijas, justamente para no borrar lo que la tabla
 * no sabe—, así que queda un pedido divergente y nada avisa. Pasó con el RI
 * 2509, editado a las 11:22 de ese día. Esto lo arregla; conviene correrlo
 * una vez después del deploy, y la divergencia deja de nacer sola.
 *
 * En seco por defecto. Con `--aplicar` escribe.
 *
 *   npx tsx scripts/filas-hijas-al-dia.mts
 *   npx tsx scripts/filas-hijas-al-dia.mts --aplicar
 */
import { readFileSync } from "node:fs";
import { partirEnProveedores } from "../lib/compras/proveedoresDeUnPedido";
import { claveProveedor } from "../lib/compras/claveProveedor";

const APLICAR = process.argv.includes("--aplicar");

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);

const URL_BASE = env.NEXT_PUBLIC_SUPABASE_URL!;
const CLAVE = env.SUPABASE_SERVICE_ROLE_KEY!;
const CABECERAS = { apikey: CLAVE, Authorization: `Bearer ${CLAVE}`, "Content-Type": "application/json" };

/** Trae una tabla entera. PostgREST corta en 1.000 filas y no avisa. */
async function traerTodo<T>(tabla: string, select: string, extra = ""): Promise<T[]> {
  const todo: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const r = await fetch(
      `${URL_BASE}/rest/v1/${tabla}?select=${select}${extra}&offset=${desde}&limit=1000`,
      { headers: CABECERAS }
    );
    if (!r.ok) throw new Error(`${tabla}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    const filas = (await r.json()) as T[];
    if (filas.length === 0) break;
    todo.push(...filas);
    if (filas.length < 1000) break;
  }
  return todo;
}

type Requerimiento = { id: string; nro_ri: number; proveedor_id: string | null };
type Proveedor = { id: string; nombre: string };
type FilaHija = { requerimiento_id: string; proveedor_id: string };

const proveedores = await traerTodo<Proveedor>("proveedores", "id,nombre");
const porId = new Map(proveedores.map((p) => [p.id, p.nombre]));

/*
 * El catálogo contra el que se parte son los nombres SIN coma: si entrara un
 * nombre-lista, "TORRACO, BOLSAFLEX" podría resolverse contra sí mismo y nunca
 * se partiría nada.
 */
const conocidos = new Map(
  proveedores.filter((p) => !p.nombre.includes(",")).map((p) => [claveProveedor(p.nombre), p.id])
);
const clavesConocidas = new Set(conocidos.keys());

const requerimientos = await traerTodo<Requerimiento>(
  "compras_requerimientos",
  "id,nro_ri,proveedor_id",
  "&proveedor_id=not.is.null"
);
const hijas = await traerTodo<FilaHija>(
  "compras_requerimiento_proveedores",
  "requerimiento_id,proveedor_id"
);
const conFila = new Set(hijas.map((h) => h.requerimiento_id));

const sinFila = requerimientos.filter((r) => !conFila.has(r.id));

console.log(`Requerimientos con proveedor: ${requerimientos.length}`);
console.log(`  ya tienen fila hija:        ${requerimientos.length - sinFila.length}`);
console.log(`  SIN fila hija:              ${sinFila.length}\n`);

/** Qué filas le corresponden a cada pedido que no tiene ninguna. */
const aInsertar: FilaHija[] = [];
const repartidos: { nro_ri: number; nombre: string; partes: number }[] = [];

for (const r of sinFila) {
  const nombre = porId.get(r.proveedor_id!);
  if (!nombre) continue;

  const partido = partirEnProveedores(nombre, clavesConocidas);

  if (partido) {
    // Es un proveedor-lista: una fila por proveedor de verdad.
    repartidos.push({ nro_ri: r.nro_ri, nombre, partes: partido.length });
    for (const clave of partido) {
      aInsertar.push({ requerimiento_id: r.id, proveedor_id: conocidos.get(clave)! });
    }
  } else {
    // Un proveedor solo: su fila es la que la foto de octubre no tomó.
    aInsertar.push({ requerimiento_id: r.id, proveedor_id: r.proveedor_id! });
  }
}

console.log(`Filas a insertar: ${aInsertar.length}`);
console.log(`Pedidos repartidos que la foto no vio: ${repartidos.length}`);
for (const p of repartidos) {
  console.log(`  RI ${p.nro_ri} → ${p.partes} proveedores  («${p.nombre}»)`);
}

if (!APLICAR) {
  console.log("\nEn seco. Para escribir: --aplicar");
  process.exit(0);
}

let escritas = 0;
for (let i = 0; i < aInsertar.length; i += 200) {
  const lote = aInsertar.slice(i, i + 200);
  const r = await fetch(
    `${URL_BASE}/rest/v1/compras_requerimiento_proveedores?on_conflict=requerimiento_id,proveedor_id`,
    {
      method: "POST",
      // `ignore-duplicates`: una fila que ya esté tiene su `monto` y su
      // `cantidad` cargados por una persona, y acá no los sabemos. Un merge
      // los pisaría con null.
      headers: { ...CABECERAS, Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(lote),
    }
  );
  if (!r.ok) throw new Error(`insert: ${r.status} ${(await r.text()).slice(0, 300)}`);
  escritas += lote.length;
  console.log(`  escritas ${escritas}/${aInsertar.length}`);
}

console.log(`\nListo: ${escritas} filas.`);
