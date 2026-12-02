// Enlazar en el sistema la planilla de comparativa que la de PEDIDOS DE COMPRA
// tiene anotada, para los requerimientos que la sincronización no toca.
//
// POR QUÉ HACE FALTA
//
// La celda de comparativa de las hojas por área muestra "LINK" y esconde el
// hipervínculo detrás. Cada sincronización lo lee y lo guarda en
// `comparativa_drive_id` (ver el bloque "La comparativa que anotó la planilla"
// de `lib/compras/sheets.ts`), así que para la mayoría de los pedidos esto ya
// está hecho y este script no tiene nada que escribir.
//
// Pero la sincronización **saltea entero** todo RI con `editado_en_app = true`
// —es el resguardo que impide que la planilla pise lo que se gestionó desde el
// sistema—, y esos pedidos no vuelven a mirar la celda nunca más. El link
// existe en la planilla y el sistema no lo tiene: la ficha no muestra la
// comparativa y la vinculación en tanda de `/compras/configuracion`, que parte
// de `comparativa_drive_id`, tampoco la puede abrir.
//
// POR QUÉ SE PUEDE ESCRIBIR ESA COLUMNA Y NO LA OTRA
//
// `comparativa_drive_id` no está en el `if` del trigger
// `compras_marcar_editado_en_app()` (migración 027), así que escribirla no
// marca nada. `comparativa_url` **sí** está, y además se exporta a la celda de
// la planilla: llenarla acá mandaría a reescribir con el link que esas mismas
// celdas dictaron. El vínculo bueno es el id y la URL se deriva de él
// (`linkDeLaComparativa` de `lib/compras/vincular.ts`), que es la misma
// decisión que ya tomaron la sincronización y la vinculación en tanda.
//
// QUÉ SE TOCA Y QUÉ NO
//
// - Se enlaza el RI cuyo `comparativa_drive_id` está en **null** y cuya celda
//   esconde un link del que se puede sacar un id de planilla.
// - Un link que no es una planilla de Google —hay doce que llevan a una
//   publicación de MercadoLibre o a un PDF— se informa y no se enlaza: de ahí
//   no sale un `comparativa_drive_id`.
// - Un RI que ya tiene **otro** id guardado se informa aparte y, por defecto,
//   no se pisa. La sincronización le daría la razón a la planilla, pero acá
//   puede ser una comparativa que alguien eligió a mano desde la app sobre un
//   pedido que la planilla ya no vuelve a mirar, y enlazar al que no es no se
//   nota nunca. Se alinea con `--pisar-distintos`, que lo dice en el informe.
// - No se abre ninguna planilla ni se trae un solo presupuesto: eso es la
//   vinculación en tanda de `/compras/configuracion`, que es una llamada a
//   Google por archivo. Acá no se escribe `comparativa_nombre`, que es
//   justamente el marcador de "esta planilla ya se pudo LEER".
//
// El UPDATE repite en el `where` la condición de la lectura
// (`comparativa_drive_id is null`): si alguien enlazó entre la lectura y la
// escritura, no se le pisa.
//
// Uso:
//   npx tsx scripts/enlazar-comparativas-de-la-planilla.mts            ← dice qué haría
//   npx tsx scripts/enlazar-comparativas-de-la-planilla.mts --aplicar
//   npx tsx scripts/enlazar-comparativas-de-la-planilla.mts --aplicar --pisar-distintos
//
// Desde un worktree, que no tiene `.env.local` propio:
//   ENV_PATH="C:/Users/Usuario/Desktop/SdG PP/.env.local" npx tsx scripts/...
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
const { leerLinksDeComparativa } = await import("../lib/compras/sheets.ts");
const { planillasPorRi, urlDePlanilla } = await import("../lib/compras/vincular.ts");

const APLICAR = process.argv.includes("--aplicar");
const PISAR = process.argv.includes("--pisar-distintos");

const admin = createAdminClient();

/* ── Lo que dice la planilla ────────────────────────────────────────────── */

const links = await leerLinksDeComparativa();
const { ids, sinPlanilla } = planillasPorRi(links);

/* ── Lo que sabe el sistema ─────────────────────────────────────────────── */

interface Ri {
  id: string;
  nro_ri: number;
  comparativa_drive_id: string | null;
  comparativa_nombre: string | null;
  editado_en_app: boolean;
  estado_aprobacion: string;
  estado_compra: string;
}

const requerimientos = (await traerTodo((desde, hasta) =>
  admin
    .from("compras_requerimientos")
    .select(
      "id, nro_ri, comparativa_drive_id, comparativa_nombre, editado_en_app, estado_aprobacion, estado_compra"
    )
    .order("nro_ri")
    .range(desde, hasta)
)) as Ri[];

const porNumero = new Map(requerimientos.map((r) => [r.nro_ri, r]));

/* ── Qué haría ──────────────────────────────────────────────────────────── */

const aEnlazar: { ri: Ri; driveId: string }[] = [];
const distintos: { ri: Ri; driveId: string }[] = [];
const yaIguales: Ri[] = [];
const sinRiEnElSistema: number[] = [];

for (const [nroRi, driveId] of ids) {
  const ri = porNumero.get(nroRi);
  if (!ri) {
    sinRiEnElSistema.push(nroRi);
    continue;
  }
  if (!ri.comparativa_drive_id) aEnlazar.push({ ri, driveId });
  else if (ri.comparativa_drive_id === driveId) yaIguales.push(ri);
  else distintos.push({ ri, driveId });
}

const conLink = ids.size + sinPlanilla.length;
const editadosSinEnlace = aEnlazar.filter((x) => x.ri.editado_en_app).length;

console.log("── La planilla PEDIDOS DE COMPRA ──");
console.log(`Celdas de comparativa con un link:      ${conLink}`);
console.log(`  · de los que sale un id de planilla:  ${ids.size}`);
console.log(`  · links que no son una planilla:      ${sinPlanilla.length}`);
console.log("");
console.log("── Contra lo que tiene el sistema ──");
console.log(`Ya enlazados al mismo archivo:          ${yaIguales.length}`);
console.log(`Sin enlace, a enlazar:                  ${aEnlazar.length}`);
console.log(`  · de ésos, con editado_en_app:        ${editadosSinEnlace}  (la sincronización no los mira)`);
console.log(`Enlazados a OTRO archivo:               ${distintos.length}${PISAR ? "  → se pisan" : "  → no se tocan"}`);
console.log(`N° de RI que el sistema no tiene:       ${sinRiEnElSistema.length}`);
console.log("");

if (sinPlanilla.length > 0) {
  console.log("Links que no son una planilla (no se puede sacar un id):");
  console.log(`  RI ${sinPlanilla.sort((a, b) => a - b).join(", ")}`);
  console.log("");
}

if (distintos.length > 0) {
  console.log("Enlazados a otro archivo que el que dice la planilla:");
  for (const { ri, driveId } of distintos.slice(0, 30)) {
    console.log(
      `  RI ${ri.nro_ri}: sistema ${urlDePlanilla(ri.comparativa_drive_id!)} — planilla ${urlDePlanilla(driveId)}`
    );
  }
  if (distintos.length > 30) console.log(`  … y ${distintos.length - 30} más`);
  console.log("");
}

if (sinRiEnElSistema.length > 0) {
  console.log(`N° de RI con link que el sistema no tiene: ${sinRiEnElSistema.sort((a, b) => a - b).join(", ")}`);
  console.log("");
}

/* ── Escribir ───────────────────────────────────────────────────────────── */

if (!APLICAR) {
  console.log("Simulación: no se escribió nada. Agregá --aplicar para hacerlo.");
  process.exit(0);
}

let enlazados = 0;
const fallaron: string[] = [];

for (const { ri, driveId } of aEnlazar) {
  const { error, count } = await admin
    .from("compras_requerimientos")
    .update({ comparativa_drive_id: driveId }, { count: "exact" })
    .eq("id", ri.id)
    // La misma condición con la que se leyó: si alguien lo enlazó mientras
    // tanto, gana el suyo.
    .is("comparativa_drive_id", null);

  if (error) fallaron.push(`RI ${ri.nro_ri}: ${error.message}`);
  else enlazados += count ?? 0;
}

let pisados = 0;
if (PISAR) {
  for (const { ri, driveId } of distintos) {
    const { error, count } = await admin
      .from("compras_requerimientos")
      .update({ comparativa_drive_id: driveId }, { count: "exact" })
      .eq("id", ri.id)
      .eq("comparativa_drive_id", ri.comparativa_drive_id!);

    if (error) fallaron.push(`RI ${ri.nro_ri}: ${error.message}`);
    else pisados += count ?? 0;
  }
}

console.log(`Enlazados: ${enlazados}${PISAR ? ` · pisados: ${pisados}` : ""}`);
if (fallaron.length > 0) {
  console.log(`No se pudo escribir en ${fallaron.length}:`);
  for (const f of fallaron.slice(0, 20)) console.log(`  · ${f}`);
}
