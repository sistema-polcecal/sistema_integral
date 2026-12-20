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

const { createAdminClient } = await import("../lib/supabase/admin.ts");
const { traerTodo } = await import("../lib/core/paginado.ts");
const { resumenDelMes, porArea, porSector, porEmpresa, paretoDeProveedores } =
  await import("../lib/compras/informeMensual.ts");
type RiParaInforme = Parameters<typeof resumenDelMes>[0][number];

const MES = process.argv[2] ?? "2026-11";
const desde = `${MES}-01`;
const hasta = (() => {
  const [a, m] = MES.split("-").map(Number);
  return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
})();

const admin = createAdminClient();

/*
 * Los dos embeds van con su FK explícita. `compras_requerimientos` tiene dos
 * caminos a `proveedores` (los invitados a cotizar) y dos a `empresas` (una
 * orden de Odoo por empresa en un RI de AMBAS): sin el FK, PostgREST contesta
 * 300 PGRST201 y la consulta falla entera. Están los dos en
 * `lib/core/embedsAmbiguos.ts`.
 */
interface Fila {
  nro_ri: number;
  fecha: string;
  estado_compra: RiParaInforme["estado_compra"];
  estado_aprobacion: RiParaInforme["estado_aprobacion"];
  costo_iva: number | null;
  costo_envio: number | null;
  paga_ambas: boolean;
  compras_areas: { nombre: string } | null;
  compras_ubicaciones: { nombre: string } | null;
  empresas: { nombre: string } | null;
  proveedores: { nombre: string } | null;
}

const filas = (await traerTodo<Fila>((d, h) =>
  admin
    .from("compras_requerimientos")
    .select(
      "nro_ri, fecha, estado_compra, estado_aprobacion, costo_iva, costo_envio, paga_ambas, " +
        "compras_areas(nombre), compras_ubicaciones(nombre), " +
        "empresas!empresa_id(nombre), proveedores!compras_requerimientos_proveedor_id_fkey(nombre)"
    )
    .gte("fecha", desde)
    .lt("fecha", hasta)
    .range(d, h)
)) as unknown as Fila[];

const ris: RiParaInforme[] = filas.map((f) => ({
  nro_ri: f.nro_ri,
  fecha: f.fecha,
  estado_compra: f.estado_compra,
  estado_aprobacion: f.estado_aprobacion,
  costo_iva: f.costo_iva,
  costo_envio: f.costo_envio,
  area: f.compras_areas?.nombre ?? null,
  ubicacion: f.compras_ubicaciones?.nombre ?? null,
  empresa: f.empresas?.nombre ?? null,
  paga_ambas: f.paga_ambas,
  proveedor: f.proveedores?.nombre ?? null,
}));

const pesos = (n: number) =>
  "$" + n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number | null) => (n === null ? "—" : n.toFixed(1) + "%");

const r = resumenDelMes(ris);

console.log(`\n══ Informe de ${MES} ══\n`);
console.log(`RI del mes:            ${r.ri_totales}`);
console.log(`  gestionados:         ${r.ri_gestionados}`);
console.log(`  pendientes de cierre:${String(r.pendientes_de_cierre).padStart(4)}`);
console.log(`  tasa de aprobación:  ${pct(r.tasa_de_aprobacion === null ? null : r.tasa_de_aprobacion * 100)}`);
console.log(`Gasto + IVA:           ${pesos(r.gasto_total)}`);
console.log(`Gasto de envío:        ${pesos(r.gasto_envio)}`);
console.log("\nPor estado:");
for (const [e, n] of Object.entries(r.por_estado)) if (n) console.log(`  ${e.padEnd(16)} ${n}`);

const tabla = (titulo: string, filas: ReturnType<typeof porArea>, tope = 8) => {
  console.log(`\n── ${titulo} ──`);
  for (const f of filas.slice(0, tope))
    console.log(
      `  ${f.nombre.slice(0, 28).padEnd(28)} ${String(f.ri).padStart(4)} RI  ` +
        `${pesos(f.gasto).padStart(18)}  ${pct(f.porcentaje).padStart(7)}  acum ${pct(f.acumulado)}`
    );
};

tabla("Por área", porArea(ris));
tabla("Por sector", porSector(ris));
tabla("Por empresa", porEmpresa(ris));
tabla("Pareto de proveedores", paretoDeProveedores(ris), 10);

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
