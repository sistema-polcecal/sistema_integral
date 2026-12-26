// Lo que `leerGastoDeMantenimiento()` trae de Odoo, contra la base real. SÓLO LEE.
//
// POR QUÉ EXISTE
//
// El lector de Odoo es la frontera impura del costo por máquina: no tiene
// tests, porque lo que podría fallar ahí no es una cuenta sino el emparejamiento
// entre los 269 equipos del SdG y las 720 analíticas de Odoo, y eso vive del
// otro lado del cable.
//
// Y el modo de fallar es silencioso. Si la regla de emparejamiento se afloja,
// un código corto se traga a los largos —`PO-A1` matchea las 46 analíticas de
// sus propias `PO-A1-NN`— y entonces la planta se lleva el gasto de sus
// máquinas **y además** cada máquina se cuenta aparte. El resultado sigue
// pareciendo razonable: da menos máquinas y más plata, y nada falla.
//
// Por eso acá el número está escrito. Medido el 01/12/2026 contra la copia de
// producción `polcecal-staging-42826803`, ventana 2025-11-27 → 2026-11-27:
//
//   $419.056.097 repartidos en 117 máquinas, 25 equipos no medibles
//   (10 ambiguos + 15 sin ninguna analítica) y ninguna cuenta faltante.
//
// Si da **66 máquinas y $465,7 M**, el emparejamiento volvió a la regla suelta.
//
// Los montos cambian con el tiempo, claro: lo que no tiene que cambiar sin que
// alguien lo decida es el ORDEN DE MAGNITUD y, sobre todo, la cantidad de
// máquinas. Necesita las claves de Odoo y de Supabase en `.env.local`.
//
//   npx tsx scripts/comprobar-gasto-de-mantenimiento.mts
//   npx tsx scripts/comprobar-gasto-de-mantenimiento.mts --desde=2026-01-01 --hasta=2026-06-30

import { readFileSync, existsSync } from "node:fs";
import { hoyEnArgentina } from "../lib/core/fechas.ts";

const env = new URL("../.env.local", import.meta.url);
if (existsSync(env)) {
  for (const line of readFileSync(env, "utf-8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const { createAdminClient } = await import("../lib/supabase/admin.ts");
const { leerGastoDeMantenimiento } = await import("../lib/mantenimiento/gastoDeMantenimiento.ts");
const { armarGrilla, mesesDelPeriodo, CUENTAS_DE_MANTENIMIENTO } = await import(
  "../lib/mantenimiento/costoPorMaquina.ts"
);
const { traerTodo } = await import("../lib/core/paginado.ts");

const args = process.argv.slice(2);
const valorDe = (nombre: string) => {
  const a = args.find((x) => x.startsWith(`--${nombre}=`));
  return a ? a.slice(nombre.length + 3) : undefined;
};

const hasta = valorDe("hasta") ?? hoyEnArgentina();
const desde =
  valorDe("desde") ?? new Date(Date.parse(hasta) - 365 * 86_400_000).toISOString().slice(0, 10);

const pesos = (n: number) => "$" + Math.round(n).toLocaleString("es-AR");

const supabase = createAdminClient();

// Todos los equipos, no sólo los activos: una máquina dada de baja en marzo
// igual costó plata en febrero, y filtrarla deja ese gasto sin contar.
const equipos = await traerTodo<{ code: string | null; name: string | null }>((d, h) =>
  supabase.from("equipos").select("code, name").range(d, h)
);

const aMedir = equipos
  .filter((e) => String(e.code ?? "").trim())
  .map((e) => ({ codigo: String(e.code).trim(), nombre: String(e.name ?? e.code).trim() }));

console.log(`equipos del SdG con código: ${aMedir.length}`);
console.log(`ventana: ${desde} → ${hasta}\n`);

const lectura = await leerGastoDeMantenimiento(aMedir, desde, hasta);

console.log(`líneas de factura traídas: ${lectura.lineas.length}`);
console.log(`analíticas que resuelven a una máquina: ${lectura.codigoPorAnalyticId.size}`);
console.log(`equipos no medibles: ${lectura.noMedibles.length}`);
console.log(
  lectura.cuentasQueFaltan.length
    ? `CUENTAS QUE FALTAN: ${lectura.cuentasQueFaltan.join(" | ")}`
    : "ninguna de las seis cuentas falta en ninguna empresa"
);

const meses = mesesDelPeriodo(desde, hasta);
const grilla = armarGrilla(lectura.lineas, lectura.codigoPorAnalyticId, new Map(), meses);
const { facturado, aMaquina, aOtraAnalitica, sinAnalitica } = grilla.conciliacion;

console.log(`\n=== la conciliación ===`);
console.log(`  facturado en las seis cuentas: ${pesos(facturado)}`);
console.log(
  `  a una máquina:                 ${pesos(aMaquina)}  (${((100 * aMaquina) / (facturado || 1)).toFixed(1)} %)`
);
console.log(`  a otra analítica:              ${pesos(aOtraAnalitica)}`);
console.log(`  sin analítica:                 ${pesos(sinAnalitica)}`);
const diferencia = facturado - (aMaquina + aOtraAnalitica + sinAnalitica);
console.log(
  Math.abs(diferencia) < 1
    ? "  cierra ✓"
    : `  NO CIERRA: sobran ${pesos(diferencia)} — las tres cajas tienen que sumar lo facturado`
);

console.log(`\n=== la grilla ===`);
console.log(`  máquinas con gasto: ${grilla.filas.length}   meses: ${meses.length}`);
const celdas = grilla.filas.reduce(
  (s, f) => s + meses.filter((m) => Math.abs(f.porMes[m]) > 0).length,
  0
);
const posibles = grilla.filas.length * meses.length;
console.log(
  `  celdas con plata: ${celdas} de ${posibles} (${((100 * celdas) / (posibles || 1)).toFixed(0)} %)`
);

console.log(`\n  por cuenta:`);
for (const cuenta of CUENTAS_DE_MANTENIMIENTO) {
  const total = grilla.filas.reduce((s, f) => s + f.porCuenta[cuenta.codigo], 0);
  console.log(`    ${cuenta.codigo.padEnd(14)} ${pesos(total).padStart(16)}  ${cuenta.nombre}`);
}

console.log(`\n  las diez que más costaron:`);
for (const fila of grilla.filas.slice(0, 10)) {
  const enMeses = meses.filter((m) => Math.abs(fila.porMes[m]) > 0).length;
  console.log(
    `    ${fila.codigoDeEquipo.padEnd(12)} ${pesos(fila.total).padStart(15)}  en ${String(enMeses).padStart(2)}/${meses.length} meses`
  );
}

console.log(`\n=== los que no se pueden medir (${lectura.noMedibles.length}) ===`);
for (const e of lectura.noMedibles.slice(0, 30)) {
  console.log(`    ${e.codigo.padEnd(12)} ${e.motivo.slice(0, 90)}`);
}
if (lectura.noMedibles.length > 30) console.log(`    … y ${lectura.noMedibles.length - 30} más`);

const enPocosMeses = grilla.filas.filter(
  (f) => Object.values(f.porMes).filter((m) => m !== 0).length <= 2
).length;
console.log(`\n  máquinas que aparecen en uno o dos meses: ${enPocosMeses} de ${grilla.filas.length}`);

console.log(`\n--- el control ---`);
console.log(`  medido el 01/12/2026 sobre doce meses: ~$416,4 M en 116 máquinas.`);
console.log(`  la ventana es móvil, así que el monto se corre solo; la cuenta de máquinas no.`);
console.log(`  si dice 66 máquinas y ~$465,7 M, el emparejamiento volvió a la regla suelta:`);
console.log(`  un código que es prefijo-con-guión de otro se tragó a los suyos.`);
console.log(`  si dice 119, volvió "la exacta gana" y C1, C2 y C3 están midiendo la cantera.`);
