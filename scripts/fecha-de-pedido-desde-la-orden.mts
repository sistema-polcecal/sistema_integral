// Les pone `fecha_pedido` a los requerimientos en PEDIDO que ya tienen orden
// de compra en Odoo. EN SECO POR DEFECTO: sin `--aplicar` no escribe nada.
//
// POR QUÉ EXISTE
//
// `fecha_pedido` estaba vacía en los 2.386 requerimientos del sistema. Desde
// `fechaDePedidoDeLaFila` la escriben solas las dos puertas por las que un RI
// llega a PEDIDO, pero eso **mira transiciones y no estados**: los que ya
// estaban ahí cuando eso se desplegó no se tocan, y está bien que así sea.
//
// Este script es la excepción acotada. De los que están en PEDIDO, los que
// tienen orden de compra en Odoo tienen con qué contestar sin preguntarle a
// nadie: la fila de `compras_odoo_ordenes` dice cuándo se creó la orden, y el
// SdG la crea en la misma transición que pone el estado.
//
// LOS QUE NO ENTRAN
//
// Los demás quedan sin fecha de pedido, a propósito y para siempre: la
// planilla no tiene columna de fecha de pedido, así que no hay de dónde
// sacarla. Se ordenan por antigüedad del requerimiento, que es el dato que sí
// existe. Inventarles una sería enlazar al que se le parece.
//
// LA TRAMPA QUE NO SE PUEDE DISTINGUIR DESDE ACÁ
//
// Si alguien apretó la puesta al día masiva de `/compras/odoo/pendientes`,
// esas órdenes llevan la fecha del botón y no la del pedido: esa ruta manda
// pedidos viejos y Odoo les pone `date_order` de hoy, que es por qué esa
// pantalla tiene su propio corte por fecha. Desde los datos no hay forma de
// separarlo. Este script escribe el día en que se creó la orden y no pretende
// otra cosa — el porqué completo está en `fechaDePedidoDeLasOrdenes`.
//
// NO PISA NADA
//
// Filtra por `fecha_pedido is null`, así que una fecha cargada a mano le gana.
// Corrido dos veces, la segunda no encuentra nada.
//
//   npx tsx scripts/fecha-de-pedido-desde-la-orden.mts            # en seco
//   npx tsx scripts/fecha-de-pedido-desde-la-orden.mts --aplicar  # escribe

import { readFileSync, existsSync } from "node:fs";

const env = new URL("../.env.local", import.meta.url);
if (existsSync(env)) {
  for (const line of readFileSync(env, "utf-8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const { createAdminClient } = await import("../lib/supabase/admin.ts");
const { fechaDePedidoDeLasOrdenes } = await import("../lib/compras/ordenesDesdeLaPlanilla.ts");

const aplicar = process.argv.includes("--aplicar");
const admin = createAdminClient();

/**
 * Los ids se consultan de a 100.
 *
 * Un `.in()` con muchos ids arma una URL que PostgREST rechaza con un 400 sin
 * decir por qué. Con 400 candidatos la consulta de una sola vez no entra.
 */
const LOTE = 100;

const { data: candidatos, error: errRi } = await admin
  .from("compras_requerimientos")
  .select("id, nro_ri, fecha, descripcion")
  .eq("estado_compra", "PEDIDO")
  .is("fecha_pedido", null)
  .order("nro_ri", { ascending: true });

if (errRi) {
  console.error("No se pudieron leer los requerimientos:", errRi.message);
  process.exit(1);
}

const enPedido = candidatos ?? [];
console.log(`Requerimientos en PEDIDO sin fecha de pedido: ${enPedido.length}`);

const ordenesPorRi = new Map<string, { created_at: string }[]>();
for (let i = 0; i < enPedido.length; i += LOTE) {
  const ids = enPedido.slice(i, i + LOTE).map((r) => r.id as string);
  const { data, error } = await admin
    .from("compras_odoo_ordenes")
    .select("requerimiento_id, odoo_nombre, created_at")
    .in("requerimiento_id", ids);
  if (error) {
    console.error("No se pudieron leer las órdenes de Odoo:", error.message);
    process.exit(1);
  }
  for (const o of data ?? []) {
    const clave = o.requerimiento_id as string;
    const lista = ordenesPorRi.get(clave) ?? [];
    lista.push({ created_at: o.created_at as string });
    ordenesPorRi.set(clave, lista);
  }
}

const aEscribir = enPedido
  .map((r) => ({
    id: r.id as string,
    nro_ri: r.nro_ri as number,
    requerido: String(r.fecha ?? "").slice(0, 10),
    descripcion: String(r.descripcion ?? "").slice(0, 44),
    fecha: fechaDePedidoDeLasOrdenes(ordenesPorRi.get(r.id as string) ?? []),
  }))
  .filter((r): r is typeof r & { fecha: string } => r.fecha !== null)
  .sort((a, b) => a.fecha.localeCompare(b.fecha));

console.log(`De ésos, con orden de compra en Odoo: ${aEscribir.length}\n`);

for (const r of aEscribir) {
  const dias = Math.round(
    (new Date(r.fecha).getTime() - new Date(r.requerido).getTime()) / 86_400_000
  );
  console.log(
    `RI ${String(r.nro_ri).padEnd(5)} requerido ${r.requerido} → pedido ${r.fecha} ` +
      `(${String(dias).padStart(3)} d)  ${r.descripcion}`
  );
}

if (!aplicar) {
  console.log(
    `\nEn seco: no se escribió nada. Para escribir los ${aEscribir.length}, ` +
      `correr de nuevo con --aplicar.`
  );
  process.exit(0);
}

let escritos = 0;
for (const r of aEscribir) {
  // De a uno y no en lote: son pocos, y así un fallo dice cuál fue en vez de
  // dejar el lote entero en duda.
  const { error } = await admin
    .from("compras_requerimientos")
    .update({ fecha_pedido: r.fecha })
    .eq("id", r.id)
    .is("fecha_pedido", null);
  if (error) {
    console.error(`RI ${r.nro_ri}: ${error.message}`);
    continue;
  }
  escritos++;
}

console.log(`\nEscritos: ${escritos} de ${aEscribir.length}.`);
