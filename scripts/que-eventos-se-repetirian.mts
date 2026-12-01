// Dice qué eventos de la Agenda pasarían a repetirse por la regla «la OT que
// dura varios días», sobre los datos de producción. No escribe nada.
//
// Es el gemelo de `que-eventos-se-moverian.mts` y existe por la misma razón: la
// decisión es pura y tiene tests, pero lo que la alimenta es una consulta, y
// leer el modelo no alcanza para saber si las columnas que se piden son las que
// hay ni cuántas órdenes agarra la regla de verdad.
//
// **No lee `agenda_eventos.repite_hasta` a propósito**: la migración
// `20261201083602` la crea y el script tiene que poder correrse ANTES de
// aplicarla, que es justo cuando hace falta. Lo que imprime como «repite_hasta»
// es el que quedaría, calculado con `ventanaDelEvento` y `diasDeAparicion`, las
// mismas funciones que usa la sincronización: no hay una segunda cuenta.
//
// Mira sólo órdenes abiertas: una cerrada no se convierte en repetida, y
// listarla acá haría parecer que la regla la agarra. Lo esperado el 01/12/2026
// son tres —la OT 3071 (2 al 5/12, 4 apariciones), la 3081 (3 y 4/12, 2) y la
// 3208 (30/11 al 2/12, 3)—.
// **El número no es la señal**: lo que distingue un bug es el invariante que se
// imprime al final. Toda orden listada tiene que estar abierta, tener
// `fecha_fin` posterior a su inicio efectivo y una ventana de 90 días o menos.
//
// `ENV_PATH` permite correrlo desde un worktree sin `.env.local` propio (ver
// `que-haria-el-ciclo.mts`). **Tiene que ser una ruta absoluta**: se arma como
// `file://${ENV_PATH}` y una relativa no resuelve a nada, con lo que el script
// muere con «Falta la URL de Supabase» sin decir que el archivo no se leyó.
//
//   npx tsx scripts/que-eventos-se-repetirian.mts

import { readFileSync, existsSync } from "node:fs";

// `ENV_PATH` existe para correrlo desde un worktree, que no tiene `.env.local`
// propio: se le pasa el del checkout principal. Nunca exportar las variables
// por el shell — el JSON de la cuenta de servicio se rompe y el error lo
// imprime entero, clave privada incluida (24/11/2026).
const env = process.env.ENV_PATH
  ? new URL(`file://${process.env.ENV_PATH}`)
  : new URL("../.env.local", import.meta.url);
if (existsSync(env)) {
  for (const line of readFileSync(env, "utf-8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const { ventanaDelEvento, diasDeAparicion, laOTEstaCerrada, laFechaQueMandaEnElEvento, DIAS_DE_VENTANA_CREIBLE } =
  await import("../lib/agenda/evento.ts");

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!URL_BASE || !KEY) throw new Error("Falta la URL de Supabase o la service role key");

interface Fila {
  id: string;
  inicio: string;
  ot_id: string;
  ordenes_trabajo: {
    ot_number: number | null;
    fecha_ejecucion: string | null;
    fecha_ejecucion_pendiente: string | null;
    fecha_fin: string | null;
    fecha_cierre: string | null;
    estado: string | null;
  } | null;
}

// PostgREST corta en 1000 filas y no avisa: se pagina.
const filas: Fila[] = [];
const PAGINA = 1000;
for (let desde = 0; ; desde += PAGINA) {
  const ruta =
    `agenda_eventos?select=id,inicio,ot_id,ordenes_trabajo!ot_id(ot_number,fecha_ejecucion,fecha_ejecucion_pendiente,fecha_fin,fecha_cierre,estado)` +
    `&ot_id=not.is.null&order=id`;
  const res = await fetch(`${URL_BASE}/rest/v1/${ruta}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${desde}-${desde + PAGINA - 1}` },
  });
  if (!res.ok) throw new Error(`${ruta}: ${res.status} ${await res.text()}`);
  const lote = (await res.json()) as Fila[];
  filas.push(...lote);
  if (lote.length < PAGINA) break;
}

const diasEntre = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const seRepetirian: string[] = [];
const noCreibles: string[] = [];
const sinInvariante: string[] = [];
let sinOrden = 0;
let cerradasConVentana = 0;

for (const f of filas) {
  const o = f.ordenes_trabajo;
  if (!o) { sinOrden++; continue; }
  const v = ventanaDelEvento(o);
  if (!v || v.tipo === "un-dia") continue;
  // Una cerrada no se convierte en repetida: se cuenta para decirlo, no se lista.
  if (laOTEstaCerrada(o)) { cerradasConVentana++; continue; }
  if (v.tipo === "no-creible") {
    noCreibles.push(`OT ${o.ot_number}: ${v.desde} al ${v.hasta}, ${v.dias} días`);
    continue;
  }
  // `repite_hasta` es `v.hasta` —lo que la sincronización guarda— y no la última
  // aparición: difieren cuando `fecha_fin` cae domingo. Se imprime también ésa.
  const dias = diasDeAparicion(v.desde, v.hasta);
  seRepetirian.push(
    `OT ${o.ot_number}: ${v.desde} al ${v.hasta}, ${v.apariciones} apariciones (última: ${dias[dias.length - 1]}), repite_hasta = ${v.hasta}`
  );
  // El invariante, con cuentas propias y no con la de la ventana: abierta, fin
  // posterior al inicio efectivo y a no más de 90 días.
  const inicio = laFechaQueMandaEnElEvento(o);
  const fin = String(o.fecha_fin ?? "").trim().slice(0, 10);
  const ok = inicio !== null && fin > inicio && diasEntre(inicio, fin) <= DIAS_DE_VENTANA_CREIBLE;
  if (!ok) sinInvariante.push(`OT ${o.ot_number}`);
}

console.log(`Eventos con ot_id: ${filas.length} (sin orden legible: ${sinOrden})`);
console.log(`Con ventana pero de órdenes cerradas (no se tocan): ${cerradasConVentana}`);
console.log(`\nSe repetirían: ${seRepetirian.length}`);
for (const c of seRepetirian) console.log(`  ${c}`);
console.log(`\nVentana no creíble (sólo avisa, no repite): ${noCreibles.length}`);
for (const c of noCreibles) console.log(`  ${c}`);

console.log(
  sinInvariante.length === 0
    ? `\nInvariante: las ${seRepetirian.length} órdenes de «Se repetirían» están abiertas, tienen fecha_fin posterior a su inicio efectivo y una ventana de ${DIAS_DE_VENTANA_CREIBLE} días o menos. OK.` +
      `\n  (Es una verificación cruzada de la regla, no de que el criterio sea el correcto, y no revisa las ${noCreibles.length} «no creíbles».)`
    : `\nINVARIANTE ROTO: ${sinInvariante.join(", ")} no cumplen abierta + fin posterior al inicio + ventana creíble: la regla está agarrando lo que no debería.`
);
