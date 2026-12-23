/**
 * Comprueba contra Odoo el conteo de facturas del informe mensual.
 *
 * Llama a `dominioDeFacturasDeOdoo()` y `contrasteDeFacturas()`, las MISMAS
 * funciones que usa la ruta, en vez de rearmar la consulta acá: un comprobador
 * con su propia copia de la regla sólo comprueba que me entiendo a mí mismo.
 *
 * NÚMEROS DE REFERENCIA, medidos el 22 y 23/12/2026 contra el Odoo de
 * `.env.local` —que es **staging**, así que producción puede dar otro número;
 * lo que estos fijan es la FORMA, no el valor—:
 *
 * - Noviembre 2026: **249** facturas (245 posteadas + 4 borradores).
 * - Por `invoice_date` en vez de `date` darían **239**: si el número se parece
 *   más a ése, alguien cambió el campo y el informe dejó de decir lo que dice
 *   su rótulo.
 * - Las dos empresas entran sin pasar contexto: Polcecal 155, Polysan 95.
 * - **Arrastre**: 6 en noviembre y 8 en octubre. No tiene que dar un número
 *   fijo, pero sí tiene que ser **chico y no cero**: un cero constante quiere
 *   decir que el `invoice_date` dejó de filtrar, y entonces el informe volvió
 *   a comparar en crudo sin decirlo.
 * - **4 facturas de noviembre no tienen `invoice_date`.** No cuentan como
 *   arrastre a propósito —no se sabe de cuándo es el papel— y por eso el
 *   arrastre es un piso y no una cuenta exacta.
 *
 * En producción, el 23/12/2026, el usuario veía 341 cargadas y 332 recibidas:
 * los 9 de diferencia son arrastre, no facturas de más.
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
const { dominioDeFacturasDeOdoo, dominioDeArrastre, contrasteDeFacturas } = await import(
  "../lib/compras/facturasDelMes.ts"
);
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

// El arrastre: las de este mes contable cuyo papel es de antes. Es lo que
// separa «se cargó de más» de «se cargó tarde», que no es lo mismo.
const arrastre = await contar("account.move", dominioDeArrastre(MES) as never);
console.log(`   de ésas, con papel de un mes anterior (arrastre): ${arrastre}`);
console.log(`   o sea del mes propiamente dicho: ${total - arrastre}`);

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
if (arrastre === 0) {
  console.log("   MIRAR: arrastre cero. Puede pasar, pero es también lo que se vería");
  console.log("   si `invoice_date` dejó de filtrar y el informe volvió a restar en crudo.");
}
if (arrastre > total) {
  console.log("   MAL: el arrastre es mayor que el total. El dominio dejó de ser un");
  console.log("   subconjunto del otro, y `total - arrastre` ya no significa nada.");
  process.exit(1);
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
  // El contraste se pide a la misma función que escribe el pie del informe,
  // así que lo que imprime esto es literalmente lo que va a leer el usuario.
  const c = contrasteDeFacturas({ odoo: total, drive: recibidas, arrastre });
  console.log(`\n   Cargadas ${total} (${arrastre} de meses anteriores) · Recibidas ${recibidas}`);
  console.log(
    `   El informe va a decir: ${
      c.tipo === "coinciden"
        ? "coinciden con las del mes"
        : c.tipo === "no_comparable"
          ? "archivos en la carpeta del mes (sin comparar)"
          : `${c.cantidad} ${c.tipo === "sin_cargar" ? "sin cargar" : "sin archivo"}`
    }`
  );
  console.log("   Control del 22/12/2026: NOVIEMBRE 2026 tiene 332 archivos, que es");
  console.log("   el número que el usuario ve como «Facturas recibidas» en su informe.");
}
