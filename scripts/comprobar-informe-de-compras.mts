/**
 * Comprueba las cuentas del informe mensual de Compras contra la base real.
 *
 * Los tests de `informeMensual.test.ts` fijan **las reglas** con fixtures de
 * tres filas: que lo denegado no sume, que `paga_ambas` se reparta, que el
 * acumulado se mida contra el total. Lo que ningún fixture puede decir es si
 * esas reglas, aplicadas a los 2.500 RI de verdad, dan el informe que la
 * planilla viene dando. Eso lo contesta esto.
 *
 * LOS NÚMEROS DE REFERENCIA VAN ESCRITOS ADENTRO, COMO EN
 * `comprobar-gasto-de-mantenimiento.mts`
 *
 * Noviembre de 2026, medido el 17/12/2026 contra la planilla y el PDF:
 *
 * - **154 RI** en el mes. Sale exacto y es el control más barato: si cambia,
 *   cambió el filtro de fechas y no las cuentas.
 * - **$8.572,73 de envío**, contra los $8.573 del PDF.
 * - **$69.439.868,12 de gasto + IVA**, medido el 18/12/2026, con el relleno de
 *   `rellenoDeLoEditado.ts` ya corrido: ese día la base y las pestañas de área
 *   coincidían en los 154 RI, **cero diferencias**.
 *
 * EL GASTO NO ES UN CONTROL FIJO, Y ÉSA ES LA RAZÓN DE QUE EL INFORME SE
 * CONGELE AL EMITIRSE
 *
 * El PDF de noviembre publica $62.184.593 y **eso ya no se puede reproducir**:
 * se emitió antes de que seis pedidos más se cerraran. Por eso acá el gasto se
 * informa con su referencia en vez de afirmarse: un control que se pudre solo
 * deja de mirarse. Lo que sí es un control es que la base coincida con la
 * planilla, y eso lo contesta `scripts/ensayo-relleno-de-costos.mts` dando
 * cero RI por rellenar.
 *
 * Esta distinción costó una medición equivocada el 18/12/2026: el informe se
 * midió **mientras el relleno estaba corriendo** —tres sincronizaciones en
 * media hora— y dio 60 RI en comparativa y $34,06 M. Veinte minutos después
 * eran 10 y $69,4 M. Si un número de acá no cierra, lo primero es mirar si
 * hubo una sincronización en el medio.
 *
 * Uso: npx tsx scripts/comprobar-informe-de-compras.mts [AAAA-MM]
 */
import { readFileSync } from "node:fs";

const ruta = process.env.ENV_PATH
  ? new URL(`file://${process.env.ENV_PATH.replace(/\\/g, "/")}`)
  : new URL("../.env.local", import.meta.url);
for (const line of readFileSync(ruta, "utf-8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const { createAdminClient } = await import('../lib/supabase/admin.ts');
const { informeDelMes } = await import('../lib/compras/informeDelMes.ts');

const MES = process.argv[2] ?? '2026-11';
const admin = createAdminClient();

/*
 * Llama a `informeDelMes()`, la MISMA función que usa la ruta, en vez de
 * rearmar la consulta acá. Un comprobador con su propia copia de la lectura
 * comprueba que me entiendo a mí mismo: ya pasó con el ensayo del relleno, que
 * buscaba las columnas a mano y se salteó tres pestañas enteras.
 */
const informe = await informeDelMes(admin, MES);
const r = informe.resumen;
const { por_area: porAreaFilas, por_sector: porSectorFilas, por_empresa: porEmpresaFilas,
        pareto_proveedores: paretoFilas } = informe;

const pesos = (n: number) =>
  "$" + n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number | null) => (n === null ? "—" : n.toFixed(1) + "%");


console.log(`\n══ Informe de ${MES} ══\n`);
console.log(`RI del mes:            ${r.ri_totales}`);
console.log(`  gestionados:         ${r.ri_gestionados}`);
console.log(`  pendientes de cierre:${String(r.pendientes_de_cierre).padStart(4)}`);
console.log(`  tasa de aprobación:  ${pct(r.tasa_de_aprobacion === null ? null : r.tasa_de_aprobacion * 100)}`);
console.log(`Gasto + IVA:           ${pesos(r.gasto_total)}`);
console.log(`Gasto de envío:        ${pesos(r.gasto_envio)}`);
console.log(
  `\nContra ${informe.comparado_con}: gasto ${pesos(informe.variacion_gasto.anterior)} ` +
    `(${pct(informe.variacion_gasto.porcentaje)}) · ` +
    `RI ${informe.variacion_ri.anterior} (${pct(informe.variacion_ri.porcentaje)})`
);
console.log(
  informe.proveedores_hasta_el_80 === null
    ? "Ni los diez primeros proveedores juntan el 80% del gasto: estuvo repartido."
    : `El 80% del gasto se concentró en ${informe.proveedores_hasta_el_80} proveedores.`
);
console.log(
  `Carbonilla: ${informe.carbonilla.toneladas.toLocaleString("es-AR")} t en ` +
    `${informe.carbonilla.camiones} camiones · ` +
    `Envases: ${informe.envases.unidades.toLocaleString("es-AR")} u`
);
console.log("\nPor estado:");
for (const [e, n] of Object.entries(r.por_estado)) if (n) console.log(`  ${e.padEnd(16)} ${n}`);

const tabla = (titulo: string, filas: typeof porAreaFilas, tope = 8) => {
  console.log(`\n── ${titulo} ──`);
  for (const f of filas.slice(0, tope))
    console.log(
      `  ${f.nombre.slice(0, 28).padEnd(28)} ${String(f.ri).padStart(4)} RI  ` +
        `${pesos(f.gasto).padStart(18)}  ${pct(f.porcentaje).padStart(7)}  acum ${pct(f.acumulado)}`
    );
};

tabla("Por área", porAreaFilas);
tabla("Por sector", porSectorFilas);
tabla("Por empresa", porEmpresaFilas);
tabla("Pareto de proveedores", paretoFilas, 10);

/* ── Los controles ───────────────────────────────────────────────────────── */

if (MES !== "2026-11") {
  console.log("\n(Los controles están escritos para 2026-11; para otro mes esto sólo informa.)");
  process.exit(0);
}

/** Lo medido el 18/12/2026, con el relleno corrido y la planilla coincidiendo. */
const GASTO_MEDIDO = 69_439_868.12;
/** Lo que publicó el PDF. Ya no se reproduce: seis pedidos más se cerraron. */
const GASTO_DEL_PDF = 62_184_593;
let mal = 0;

const control = (que: string, ok: boolean, dice: string) => {
  console.log(`  ${ok ? "✓" : "✗"} ${que}: ${dice}`);
  if (!ok) mal++;
};

console.log("\n── Controles de noviembre de 2026 ──");
control("RI del mes", r.ri_totales === 154, `${r.ri_totales} (esperado 154)`);
/*
 * El envío de noviembre son CUATRO RI, y conviene saberlo antes de dudar del
 * número: el 2250 lleva $8.572,73 —que es lo único que vio el PDF— y los 2342,
 * 2343 y 2344 llevan $11.666,67 cada uno, que es un flete de $35.000 repartido
 * entre tres pedidos. Esos tres estaban sólo en la planilla hasta que el
 * relleno los trajo el 18/12/2026, y se comprobaron contra las pestañas de
 * área uno por uno: ninguno difiere.
 */
control(
  "gasto de envío",
  Math.abs(r.gasto_envio - 43572.74) < 1,
  `${pesos(r.gasto_envio)} (medido $43.572,74 · el PDF vio sólo $8.573, de un RI)`
);

/*
 * El gasto se informa, no se afirma: sube cada vez que se cierra un pedido del
 * mes, así que un `===` acá estaría roto mañana. Lo que sí se controla es que
 * no se haya ido a la mitad ni al doble, que es lo que pasaría si alguien
 * cambiara qué estados cuentan o metiera el envío adentro del total.
 */
const lejos = Math.abs(r.gasto_total - GASTO_MEDIDO) / GASTO_MEDIDO;
control(
  "gasto en el mismo orden que lo medido",
  lejos < 0.25,
  `${pesos(r.gasto_total)} · medido el 18/12/2026 ${pesos(GASTO_MEDIDO)} ` +
    `(${(lejos * 100).toFixed(1)}% de diferencia)`
);
console.log(`      El PDF publicó ${pesos(GASTO_DEL_PDF)} y no se reproduce: se emitió antes`);
console.log("      de que seis pedidos más se cerraran. Es el argumento del congelado.");
if (lejos >= 0.25) {
  console.log("      Antes de tocar nada: ¿corrió una sincronización mientras medías?");
  console.log("      Y después: `npx tsx scripts/ensayo-relleno-de-costos.mts` tiene que");
  console.log("      dar 0 RI por rellenar. Si da más, la base no espeja la planilla.");
}

console.log(mal ? `\nFALLAN ${mal} controles.\n` : "\nTodos los controles pasan.\n");
process.exit(mal ? 1 : 0);
