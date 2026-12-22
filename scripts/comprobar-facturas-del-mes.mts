/**
 * Comprueba contra Odoo el conteo de facturas del informe mensual.
 *
 * Llama a `dominioDeFacturasDeOdoo()`, la MISMA función que usa la ruta, en vez
 * de rearmar la consulta acá: un comprobador con su propia copia de la regla
 * sólo comprueba que me entiendo a mí mismo.
 *
 * NÚMEROS DE REFERENCIA, medidos el 22/12/2026 contra el Odoo de `.env.local`
 * —que es **staging**, así que producción puede dar otro número; lo que estos
 * fijan es la FORMA, no el valor—:
 *
 * - Noviembre 2026: **249** facturas (245 posteadas + 4 borradores).
 * - Por `invoice_date` en vez de `date` darían **239**: si el número se parece
 *   más a ése, alguien cambió el campo y el informe dejó de decir lo que dice
 *   su rótulo.
 * - Las dos empresas entran sin pasar contexto: Polcecal 155, Polysan 95.
 *
 * Uso: npx tsx scripts/comprobar-facturas-del-mes.mts [AAAA-MM]
 */

import { readFileSync } from "node:fs";

const ruta = process.env.ENV_PATH
  ? new URL(`file://${process.env.ENV_PATH.replace(/\\/g, "/")}`)
  : new URL("../.env.local", import.meta.url);
for (const line of readFileSync(ruta, "utf-8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const { contar } = await import("../lib/odoo/client.ts");
const { dominioDeFacturasDeOdoo } = await import("../lib/compras/facturasDelMes.ts");
const { contarFacturasEnDrive, nombreDeCarpetaDeMes } = await import("../lib/compras/carpetaDeFacturas.ts");

const MES = process.argv[2] ?? "2026-11";
const dominio = dominioDeFacturasDeOdoo(MES);

console.log(`Facturas de proveedor — mes ${MES}`);
console.log(`Odoo: ${process.env.ODOO_URL}`);
console.log(`Dominio: ${JSON.stringify(dominio)}\n`);

const total = await contar("account.move", dominio as never);
console.log(`   facturas en el mes: ${total}`);

// El control que importa: por la otra fecha tiene que dar DISTINTO. Si dan
// igual, el campo dejó de discriminar y este comprobador deja de probar algo.
const porLaOtra = dominio.map((c) => (c[0] === "date" ? ["invoice_date", c[1], c[2]] : c));
const otro = await contar("account.move", porLaOtra as never);
console.log(`   por invoice_date (NO es lo que mide el informe): ${otro}`);

console.log();
if (total === 0) {
  console.log("   MAL: cero facturas. O el mes está vacío o el dominio no filtra lo que cree.");
  process.exit(1);
}
if (total === otro) {
  console.log("   MIRAR: las dos fechas dan lo mismo. Puede ser cierto en un mes");
  console.log("   tranquilo, pero es también lo que se vería si el campo se cambió.");
} else {
  console.log(`   La fecha contable discrimina: ${total} contra ${otro}. Es lo esperado.`);
}

// Y el otro lado: la carpeta de Drive, con la MISMA función que usa la ruta.
console.log(`\nCarpeta de Drive — se busca «${nombreDeCarpetaDeMes(MES)}»`);
if (!process.env.GOOGLE_DRIVE_FACTURAS_FOLDER_ID) {
  console.log("   GOOGLE_DRIVE_FACTURAS_FOLDER_ID no está puesta: el informe dirá");
  console.log("   «no se pudo leer», que es lo correcto, pero esto no prueba nada.");
  process.exit(1);
}
const recibidas = await contarFacturasEnDrive(MES);
console.log(`   facturas recibidas: ${recibidas === null ? "no se pudo leer" : recibidas}`);

if (recibidas === null) {
  console.log("\n   MIRAR: no hay carpeta para ese mes, o Drive no contestó.");
} else {
  console.log(`\n   Cargadas ${total} · Recibidas ${recibidas} · Diferencia ${total - recibidas}`);
  console.log("   Control del 22/12/2026: NOVIEMBRE 2026 tiene 332 archivos, que es");
  console.log("   el número que el usuario ve como «Facturas recibidas» en su informe.");
}
