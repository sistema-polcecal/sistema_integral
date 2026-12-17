// Abrir las planillas de comparativa ya enlazadas y traer sus presupuestos.
//
// POR QUÉ HACE FALTA UN SCRIPT Y NO ALCANZA EL BOTÓN
//
// `/compras/configuracion` tiene «Vincular», que hace exactamente esto en
// tandas de 20 archivos (`app/api/compras/comparativas/vincular/route.ts`).
// Pero esa ruta mira sólo los requerimientos **APROBADA** con el estado de
// compra abierto, bajo la regla de que «un denegado o un recibido no se va a
// volver a mirar». Medido el 01/12/2026: de los 304 requerimientos enlazados a
// una planilla que nunca se abrió —102 archivos distintos—, el botón alcanza 51
// archivos y deja 160 requerimientos afuera para siempre (125 RECIBIDO, 28
// DENEGADO, 7 EN_ESPERA). Este script los incluye, a pedido del usuario.
//
// NO ES UNA SEGUNDA VERSIÓN DE ESA RUTA
//
// Todas las decisiones se importan de donde ya viven y se prueban: qué fila es
// de qué pedido (`filasParaEsteRi`), si la planilla tiene forma de comparativa
// (`mapearEncabezados`), cómo se lee una fila (`parsearFila`), qué es eco de lo
// que cargó el sistema (`esEcoAlReleer`, `ubicarLoDelSistema`) y a qué proveedor
// apunta un nombre (`indicePorClave` + `claveProveedor`). Lo único propio de acá
// es el recorrido y el ritmo. Si una de esas reglas cambia, cambia para los dos.
//
// LO QUE SE ESCRIBE
//
// - `comparativa_nombre`, y **sólo cuando la planilla se pudo LEER** como
//   comparativa, no cuando se pudo abrir. Es el marcador de «este archivo ya
//   está hecho»: estamparlo antes de saberlo dejó 31 requerimientos «leídos»
//   con cero presupuestos que no volvían nunca a la cola.
// - Los presupuestos de ese pedido en `compras_cotizaciones`: se borra lo de
//   `origen = 'drive'` y se reinserta desde la planilla, conservando cuál
//   estaba **elegido** por su número de fila —elegir uno ES aprobar la compra,
//   así que perder la marca deja la compra aprobada sin decir sobre qué—.
//   Si la planilla no tiene ninguna fila de ese pedido **no se borra nada**.
// - `drive_fila` de lo que cargó el sistema, cuando la fila se movió.
// - `created_by` va en **null**: no lo cargó una persona. La ruta pone ahí al
//   que apretó el botón; acá no hay nadie a quien atribuirlo y mentirlo sería
//   peor. Nada del módulo lee esa columna de `compras_cotizaciones`.
//
// No se escribe `comparativa_url` —dispara el trigger de `editado_en_app` y se
// exporta a la celda de la planilla— ni se toca ninguna planilla de Google:
// esto sólo lee de Drive.
//
// EL RITMO NO ES DECORACIÓN
//
// La cuota de lecturas de Google es de 60 por minuto y la comparten todos los
// módulos. `leerComparativa` gasta **dos** (la cabecera y los valores), así que
// 102 archivos son 204 lecturas: a toda velocidad agota la cuota y deja a los
// otros módulos sin poder leer. Se espera entre archivo y archivo para no pasar
// de ~27 lecturas por minuto, y un 429 se reintenta con espera creciente.
//
// Uso:
//   npx tsx scripts/abrir-las-comparativas-enlazadas.mts              ← dice qué haría
//   npx tsx scripts/abrir-las-comparativas-enlazadas.mts --aplicar
//   …--limite 5        ← sólo los primeros N archivos, para probar
//   …--solo-el-filtro  ← sólo lo que alcanza el botón de Configuración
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
const { claveProveedor } = await import("../lib/compras/sheets.ts");
const { leerComparativa } = await import("../lib/compras/drive.ts");
const { mapearEncabezados, filasParaEsteRi, parsearFila, indiceDeLaColumnaDelId } =
  await import("../lib/compras/comparativa.ts");
const { esEcoAlReleer, ubicarLoDelSistema } = await import("../lib/compras/ecoDelSistema.ts");

const APLICAR = process.argv.includes("--aplicar");
const SOLO_EL_FILTRO = process.argv.includes("--solo-el-filtro");
const iLimite = process.argv.indexOf("--limite");
const LIMITE = iLimite >= 0 ? Number(process.argv[iLimite + 1]) : Infinity;

/** Entre archivo y archivo, para no agotar las 60 lecturas por minuto. */
const ESPERA_MS = 2200;
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Los estados que mira el botón de `/compras/configuracion`. */
const ESTADOS_ABIERTOS = ["SIN_INICIAR", "EN_COMPARATIVA", "PARA_COMPRAR", "APROBADO", "PEDIDO"];

const admin = createAdminClient();

/* ── El padrón de proveedores, una vez ──────────────────────────────────── */

const { data: proveedores } = await admin
  .from("proveedores")
  .select("id, nombre, cuit, created_at");
const porNombre = indicePorClave(proveedores ?? [], claveProveedor);

/* ── Qué hay que abrir ──────────────────────────────────────────────────── */

interface Ri {
  id: string;
  nro_ri: number;
  comparativa_drive_id: string;
  comparativa_nombre: string | null;
  estado_aprobacion: string;
  estado_compra: string;
}

const todos = (await traerTodo((desde, hasta) =>
  admin
    .from("compras_requerimientos")
    .select("id, nro_ri, comparativa_drive_id, comparativa_nombre, estado_aprobacion, estado_compra")
    .not("comparativa_drive_id", "is", null)
    .order("nro_ri")
    .range(desde, hasta)
)) as Ri[];

const enElFiltro = (r: Ri) =>
  r.estado_aprobacion === "APROBADA" && ESTADOS_ABIERTOS.includes(r.estado_compra);

// Un archivo queda por hacer si alguno de sus requerimientos todavía no se
// abrió. El corte es «ya se leyó» (`comparativa_nombre`) y no «ya tiene
// presupuestos»: una planilla puede no tener ninguna fila de ese pedido, y con
// esa otra condición volvería a la cola para siempre.
const porArchivo = new Map<string, Ri[]>();
for (const r of todos) {
  if (SOLO_EL_FILTRO && !enElFiltro(r)) continue;
  const lista = porArchivo.get(r.comparativa_drive_id) ?? [];
  lista.push(r);
  porArchivo.set(r.comparativa_drive_id, lista);
}

const pendientes = [...porArchivo.entries()].filter(([, ris]) =>
  ris.some((r) => !r.comparativa_nombre)
);
const tanda = pendientes.slice(0, LIMITE);

const risPendientes = tanda.flatMap(([, ris]) => ris.filter((r) => !r.comparativa_nombre));

console.log(`Requerimientos enlazados a una planilla:   ${todos.length}`);
console.log(`Archivos distintos:                        ${porArchivo.size}`);
console.log(`Archivos con algún pedido sin abrir:       ${pendientes.length}`);
console.log(`  · se procesan ahora:                     ${tanda.length}`);
console.log(`Requerimientos sin abrir en esos archivos: ${risPendientes.length}`);
console.log(`  · fuera del filtro del botón:            ${risPendientes.filter((r) => !enElFiltro(r)).length}`);
console.log(`Lecturas a Google estimadas:               ${tanda.length * 2} (~${Math.ceil((tanda.length * ESPERA_MS) / 60000)} min)`);
console.log(APLICAR ? "\nAPLICANDO.\n" : "\nSimulación: no se escribe nada. Agregá --aplicar.\n");

/* ── Lo que cargó el sistema, una vez para toda la corrida ──────────────── */

const appPorRi = new Map<string, { id: string; drive_fila: number | null }[]>();
{
  const delSistema = await traerTodo((desde, hasta) =>
    admin
      .from("compras_cotizaciones")
      .select("id, requerimiento_id, drive_fila")
      .eq("origen", "app")
      .range(desde, hasta)
  );
  for (const c of delSistema as { id: string; requerimiento_id: string; drive_fila: number | null }[]) {
    const lista = appPorRi.get(c.requerimiento_id) ?? [];
    lista.push({ id: String(c.id), drive_fila: c.drive_fila });
    appPorRi.set(c.requerimiento_id, lista);
  }
}

/* ── Abrir, archivo por archivo ─────────────────────────────────────────── */

/** Reintenta lo que Google rechazó por cuota o por un fallo suyo. */
async function leerConPaciencia(driveId: string) {
  let espera = 20_000;
  for (let intento = 0; ; intento++) {
    try {
      return await leerComparativa(driveId);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const esCuota = /\b(429|500|502|503|504)\b/.test(msg) || /quota|rate limit/i.test(msg);
      if (!esCuota || intento >= 3) throw e;
      console.log(`    (Google dijo que no; espero ${espera / 1000}s y reintento)`);
      await dormir(espera);
      espera *= 2;
    }
  }
}

const res = {
  archivos: 0,
  leidos: 0,
  sinFormaDeComparativa: 0,
  noSePudoAbrir: 0,
  risMarcados: 0,
  presupuestos: 0,
  risSinFilas: 0,
  filasCorregidas: 0,
  proveedorDesconocido: 0,
};
const problemas: string[] = [];
const proveedoresQueFaltan = new Map<string, number>();

for (const [driveId, ris] of tanda) {
  res.archivos += 1;
  if (res.archivos > 1) await dormir(ESPERA_MS);

  const etiqueta = `RI ${ris.map((r) => r.nro_ri).join(", ")}`;

  let planilla;
  try {
    planilla = await leerConPaciencia(driveId);
  } catch (e) {
    res.noSePudoAbrir += 1;
    problemas.push(`${etiqueta}: no se pudo leer la planilla — ${e instanceof Error ? e.message : String(e)}`);
    continue;
  }
  res.leidos += 1;

  const mapeo = mapearEncabezados(planilla.encabezado);
  if (!mapeo.ok) {
    res.sinFormaDeComparativa += 1;
    problemas.push(`${etiqueta}: "${planilla.nombre}" no tiene forma de comparativa. Falta: ${mapeo.faltan.join("; ")}`);
    continue;
  }

  const idxId = indiceDeLaColumnaDelId(planilla.encabezado);

  for (const ri of ris) {
    if (ri.comparativa_nombre) continue;

    if (APLICAR) {
      const { error } = await admin
        .from("compras_requerimientos")
        .update({ comparativa_nombre: planilla.nombre })
        .eq("id", ri.id);
      if (error) problemas.push(`RI ${ri.nro_ri}: no se pudo marcar el nombre — ${error.message}`);
    }
    res.risMarcados += 1;

    const { propias } = filasParaEsteRi(planilla.filas, mapeo.idx.nro_ri, ri.nro_ri);
    if (propias.length === 0) {
      res.risSinFilas += 1;
      continue;
    }

    const { idsDelSistema, filasSinId, correcciones } = ubicarLoDelSistema(
      propias,
      idxId,
      appPorRi.get(ri.id) ?? []
    );

    res.filasCorregidas += correcciones.length;
    if (APLICAR) {
      for (const c of correcciones) {
        const { error } = await admin
          .from("compras_cotizaciones")
          .update({ drive_fila: c.drive_fila })
          .eq("id", c.id);
        if (error) problemas.push(`RI ${ri.nro_ri}: no se pudo corregir la fila de ${c.id} — ${error.message}`);
      }
    }

    const nuevas: Record<string, unknown>[] = [];
    for (const { fila, numeroFila } of propias) {
      if (esEcoAlReleer(fila, idxId, idsDelSistema, numeroFila, filasSinId)) continue;

      const leida = parsearFila(fila, mapeo.idx);
      if (!leida) continue;

      const proveedorId = porNombre.get(claveProveedor(leida.proveedor_nombre));
      if (!proveedorId) {
        res.proveedorDesconocido += 1;
        const k = leida.proveedor_nombre;
        proveedoresQueFaltan.set(k, (proveedoresQueFaltan.get(k) ?? 0) + 1);
        continue;
      }

      const { proveedor_nombre: _n, ...campos } = leida;
      nuevas.push({
        ...campos,
        requerimiento_id: ri.id,
        proveedor_id: proveedorId,
        origen: "drive",
        drive_fila: numeroFila,
        created_by: null,
      });
    }

    if (nuevas.length === 0) continue;
    res.presupuestos += nuevas.length;

    if (!APLICAR) continue;

    // Qué estaba elegido, para no perderlo al reemplazar.
    const { data: previas } = await admin
      .from("compras_cotizaciones")
      .select("drive_fila, elegida")
      .eq("requerimiento_id", ri.id)
      .eq("origen", "drive");
    const elegidas = new Set(
      (previas ?? []).filter((p) => p.elegida).map((p) => p.drive_fila as number)
    );

    const { error: errorBorrado } = await admin
      .from("compras_cotizaciones")
      .delete()
      .eq("requerimiento_id", ri.id)
      .eq("origen", "drive");
    if (errorBorrado) {
      problemas.push(`RI ${ri.nro_ri}: no se pudo limpiar lo anterior — ${errorBorrado.message}`);
      continue;
    }

    const { error } = await admin
      .from("compras_cotizaciones")
      .insert(nuevas.map((n) => ({ ...n, elegida: elegidas.has(n.drive_fila as number) })));
    if (error) problemas.push(`RI ${ri.nro_ri}: ${error.message}`);
  }

  if (res.archivos % 10 === 0) {
    console.log(`  … ${res.archivos}/${tanda.length} archivos · ${res.presupuestos} presupuestos`);
  }
}

/* ── El informe ─────────────────────────────────────────────────────────── */

console.log("");
console.log(`Archivos abiertos:                 ${res.leidos}/${res.archivos}`);
console.log(`  · no se pudieron abrir:          ${res.noSePudoAbrir}`);
console.log(`  · sin forma de comparativa:      ${res.sinFormaDeComparativa}`);
console.log(`Requerimientos marcados como leídos: ${res.risMarcados}`);
console.log(`  · sin ninguna fila suya adentro: ${res.risSinFilas}`);
console.log(`Presupuestos ${APLICAR ? "cargados" : "que entrarían"}:        ${res.presupuestos}`);
console.log(`Filas corregidas de lo del sistema: ${res.filasCorregidas}`);
console.log(`Filas salteadas por proveedor desconocido: ${res.proveedorDesconocido}`);

if (proveedoresQueFaltan.size > 0) {
  console.log("\nProveedores que la planilla nombra y el padrón no tiene:");
  for (const [nombre, veces] of [...proveedoresQueFaltan].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
    console.log(`  · ${nombre} (${veces})`);
  }
}

if (problemas.length > 0) {
  console.log(`\nProblemas (${problemas.length}):`);
  for (const p of problemas.slice(0, 40)) console.log(`  · ${p}`);
  if (problemas.length > 40) console.log(`  … y ${problemas.length - 40} más`);
}
