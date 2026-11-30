/**
 * Deja todos los nombres del padrón de proveedores en MAYÚSCULA.
 *
 *   npx tsx scripts/proveedores-en-mayuscula.mts             # ensayo
 *   npx tsx scripts/proveedores-en-mayuscula.mts --aplicar
 *
 * ── POR QUÉ ESTO SE PUEDE HACER Y RENOMBRAR EN GENERAL NO ───────
 *
 * Renombrar una ficha es peligroso en este sistema y hay un comentario en
 * `scripts/unificar-proveedor-en-la-planilla.mts` que lo dice sin matices:
 * «el nombre de la ficha tiene que ser el que escribe la planilla». Eso es
 * cierto a medias, y la mitad que falta es justo la que habilita esta
 * corrida.
 *
 * Lo que la sincronización usa para encontrar la ficha **no es el nombre sino
 * `claveProveedor(nombre)`**, que pasa a mayúscula, saca tildes, saca puntos y
 * comillas y saca los sufijos societarios. O sea que el peligro no es
 * renombrar: es renombrar de una forma que **cambie la clave**. Pasar a
 * mayúscula no la cambia nunca, por construcción —la clave ya está en
 * mayúscula—, así que `asegurarProveedores()` sigue encontrando a la misma
 * ficha y no crea ninguna.
 *
 * Igual no se confía en el razonamiento: la comprobación de abajo lo verifica
 * fila por fila y corta si alguna clave cambia.
 *
 * ── LOS DOS CONTROLES, Y POR QUÉ CORTAN EN VEZ DE SALTEAR ───────
 *
 * 1. **Ninguna clave puede cambiar.** Es la invariante de arriba.
 * 2. **Dos fichas no pueden terminar con el mismo nombre.** `proveedores.nombre`
 *    tiene índice único —es el `onConflict: "nombre"` de `asegurarProveedores()`—
 *    así que dos filas que sólo se distinguen por las mayúsculas chocarían. Eso
 *    quiere decir que **primero se fusionan los duplicados y después se
 *    uppercasea**, nunca al revés.
 *
 * Los dos cortan la corrida entera antes de escribir nada, en vez de saltear
 * la fila problemática. Un padrón a medio pasar a mayúscula es peor que uno
 * sin pasar: no se distingue de uno terminado, y nadie vuelve a mirar.
 *
 * ── CÓMO SE DESHACE ─────────────────────────────────────────────
 *
 * La corrida imprime cada `antes → después`. Eso es el deshacer, y por eso se
 * imprime entero aunque sean doscientas líneas. No se audita: `auditoria` es
 * para lo que no se puede deshacer, y esto se deshace con los nombres que la
 * propia corrida acaba de listar.
 */

import { readFileSync } from "node:fs";

const RUTA_ENV = process.env.ENV_PATH ?? ".env.local";
for (const linea of readFileSync(RUTA_ENV, "utf8").split(/\r?\n/)) {
  const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2].trim();
}

const { createClient } = await import("@supabase/supabase-js");
const { claveProveedor } = await import("../lib/compras/sheets.ts");

const aplicar = process.argv.includes("--aplicar");
console.log(aplicar ? "APLICANDO sobre el padrón de PRODUCCIÓN\n" : "ENSAYO — no escribe nada. Con --aplicar, sí.\n");

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});

const { data: provs, error } = await db.from("proveedores").select("id, nombre");
if (error) {
  console.error(`No se pudo leer el padrón: ${error.message}`);
  process.exit(1);
}

// `toLocaleUpperCase("es")` y no `toUpperCase()`: la ñ y las vocales con tilde
// las resuelven igual, pero el locale es lo correcto y no cuesta nada. Las
// tildes se CONSERVAN —«OLAVARRÍA GOMA»—: el pedido fue mayúscula, no quitar
// acentos, y la clave las saca sola para comparar.
const cambios = (provs ?? [])
  .map((p) => ({ id: p.id, viejo: p.nombre as string, nuevo: (p.nombre as string).toLocaleUpperCase("es") }))
  .filter((c) => c.viejo !== c.nuevo);

console.log(`Padrón: ${provs?.length} fichas. Hay que cambiar ${cambios.length}.\n`);
if (cambios.length === 0) process.exit(0);

// Control 1: la clave no puede moverse en ninguna.
const clavesQueCambian = cambios.filter((c) => claveProveedor(c.viejo) !== claveProveedor(c.nuevo));
if (clavesQueCambian.length) {
  console.error(`CORTO: ${clavesQueCambian.length} fichas cambiarían de clave, así que el sync las recrearía:`);
  for (const c of clavesQueCambian) {
    console.error(`   «${c.viejo}» → «${c.nuevo}»   clave "${claveProveedor(c.viejo)}" → "${claveProveedor(c.nuevo)}"`);
  }
  process.exit(1);
}

// Control 2: dos fichas no pueden quedar con el mismo nombre.
const porNuevo = new Map<string, string[]>();
for (const p of provs ?? []) {
  const n = (p.nombre as string).toLocaleUpperCase("es");
  porNuevo.set(n, [...(porNuevo.get(n) ?? []), p.nombre as string]);
}
const choques = [...porNuevo.entries()].filter(([, v]) => v.length > 1);
if (choques.length) {
  console.error(`CORTO: ${choques.length} nombres quedarían repetidos y «nombre» tiene índice único.`);
  console.error("Hay que fusionar esos duplicados primero:");
  for (const [n, v] of choques) console.error(`   «${n}»  ←  ${v.join("  |  ")}`);
  process.exit(1);
}

console.log("Los dos controles pasan: ninguna clave se mueve y ningún nombre se repite.\n");
console.log("Detalle (y esto es el deshacer: cómo se llamaba cada una antes)");
for (const c of cambios) console.log(`  «${c.viejo}» → «${c.nuevo}»`);

if (!aplicar) {
  console.log("\nEnsayo: no se escribió nada.");
  process.exit(0);
}

let hechos = 0;
const fallados: string[] = [];
for (const c of cambios) {
  const { error: e } = await db.from("proveedores").update({ nombre: c.nuevo }).eq("id", c.id);
  if (e) fallados.push(`«${c.viejo}»: ${e.message}`);
  else hechos++;
}

console.log(`\nRenombradas: ${hechos} de ${cambios.length}.`);
if (fallados.length) {
  console.log(`Fallaron ${fallados.length}:`);
  for (const f of fallados) console.log(`  · ${f}`);
  process.exit(1);
}
