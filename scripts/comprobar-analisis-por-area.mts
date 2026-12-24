/**
 * Comprueba contra la base el capítulo por área del informe mensual.
 *
 * Llama a `informeDelMes()`, la MISMA función que usa la pantalla, en vez de
 * rearmar las cuentas acá: un comprobador con su propia copia de la regla sólo
 * comprueba que me entiendo a mí mismo.
 *
 * NÚMEROS DE REFERENCIA, medidos el 24/12/2026 sobre noviembre de 2026 contra
 * producción, y contrastados con el informe que se armó a mano ese mes
 * («INFORME MENSUAL GESTIÓN DE COMPRAS. NOVIEMBRE 2026.pdf»):
 *
 * - Las áreas analizadas son **cuatro y las mismas que las del informe a
 *   mano**: Laboratorio, Mantenimiento, Taller Vial y Almacén. Las de bajo
 *   volumen, OTRA, Producción y Despacho. Si aparecen más o menos, el umbral
 *   de `UMBRAL_DE_ANALISIS` dejó de cortar donde lo ponía una persona.
 * - Coinciden al peso con el documento a mano: **Taller vial** 6 RI,
 *   $8.262.392, −66,67%, Polysan $5.071.095; **Almacén** 58 RI «56 pedidos +
 *   0 aprobados + 2 en proceso», $5.407.009, Ambas $4.231.466, y su Pareto
 *   arranca BER IMPORT $1.492.898 · EQUIPARTES $728.528 · RAIZ COMERCIAL
 *   $721.249; **Laboratorio** 7 RI, $37.048.216, +160,59%.
 * - **El gasto del mes da $69.439.868 y el PDF dice $62.184.593, y está
 *   bien**: seis pedidos se cerraron después de que se emitiera. Por lo mismo
 *   Mantenimiento da más que allá y con otro desglose — sus RI avanzaron de
 *   estado. Es el motivo por el que un informe emitido se congela.
 *
 * Los dos controles que no dependen del mes y tienen que dar siempre:
 * **las áreas suman el gasto del mes** y **el desglose de cada una suma sus
 * gestionados**. Si uno falla, hay un RI que se cayó entre dos tablas, que es
 * lo primero que ve quien lee el informe y lo último que vemos nosotros.
 *
 * Uso: npx tsx scripts/comprobar-analisis-por-area.mts [AAAA-MM]
 */

import { readFileSync } from "node:fs";

const ruta = process.env.ENV_PATH
  ? new URL(`file://${process.env.ENV_PATH.replace(/\\/g, "/")}`)
  : new URL("../.env.local", import.meta.url);
for (const line of readFileSync(ruta, "utf-8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const { createClient } = await import("@supabase/supabase-js");
const { informeDelMes } = await import("../lib/compras/informeDelMes.ts");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const peso = (n: number) => "$" + Math.round(n).toLocaleString("es-AR");
const MES = process.argv[2] ?? "2026-11";

const i = await informeDelMes(sb, MES);
console.log("Informe de " + i.mes_nombre + " — gasto " + peso(i.resumen.gasto_total) +
  " en " + i.resumen.ri_gestionados + " RI gestionados de " + i.resumen.ri_totales);

console.log("\n=== AREAS CON CAPITULO ===");
for (const a of i.areas.analizadas) {
  const d = a.desglose.map((x) => x.cantidad + " " + x.rotulo).join(" + ");
  console.log("\n" + a.nombre + ": " + a.ri_gestionados + " RI gestionados (" + d + ")");
  console.log("   denegados " + a.ri_denegados + " | pendientes " + a.pendientes_de_cierre +
    " (" + (a.pendientes_porcentaje?.toFixed(2) ?? "-") + "%)");
  console.log("   gasto " + peso(a.gasto) + " | anterior " + peso(a.gasto_anterior) +
    " | var " + (a.variacion?.toFixed(2) ?? "sin base") + "%");
  console.log("   empresa con mayor gasto: " + (a.empresa_mayor?.nombre ?? "-") + " " +
    peso(a.empresa_mayor?.gasto ?? 0));
  console.log("   top 3 proveedores: " +
    a.pareto.slice(0, 3).map((p) => p.nombre + " " + peso(p.gasto)).join(" | "));
}

console.log("\n=== AREAS DE BAJO VOLUMEN ===");
for (const a of i.areas.de_bajo_volumen) {
  console.log("  " + a.nombre + ": " + a.ri + " RI, " + peso(a.gasto));
}

let mal = 0;

const suma = [...i.areas.analizadas, ...i.areas.de_bajo_volumen].reduce((s, a) => s + a.gasto, 0);
if (Math.abs(suma - i.resumen.gasto_total) > 0.01) {
  console.log("\nMAL: las areas suman " + peso(suma) + " y el mes " + peso(i.resumen.gasto_total) +
    ". Hay un RI que no esta en ninguna de las dos tablas.");
  mal++;
} else {
  console.log("\nOK: las areas suman el gasto del mes (" + peso(suma) + ").");
}

for (const a of i.areas.analizadas) {
  const suman = a.desglose.reduce((s, x) => s + x.cantidad, 0);
  if (suman !== a.ri_gestionados) {
    console.log("MAL: el desglose de " + a.nombre + " suma " + suman +
      " y sus gestionados son " + a.ri_gestionados + ". Falta un rotulo para algun estado.");
    mal++;
  }
}
if (!mal) console.log("OK: el desglose de cada area suma sus gestionados.");

if (!i.areas.analizadas.length) {
  console.log("\nMIRAR: ninguna area llego al umbral. Puede ser un mes repartido de verdad,");
  console.log("pero es tambien lo que se veria si el umbral quedo mal.");
}

process.exit(mal ? 1 : 0);
