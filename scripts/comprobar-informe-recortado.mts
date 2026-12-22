/**
 * Comprueba que el informe mensual recortado muestre SÓLO las áreas de quien
 * mira, contra la base real.
 *
 * Existe porque esto no se puede probar con vitest: la regla pura —qué
 * secciones dejan de poder decirse— sí tiene tests en
 * `informeRecortado.test.ts`, pero que el filtro llegue a la consulta, que el
 * portón deje entrar y que ningún área ajena se cuele depende de la base y del
 * catálogo de secciones a la vez.
 *
 * El control que más importa es el último: **un limitado sin áreas cargadas
 * tiene que ver cero, nunca el total**. Un filtro que se saltea cuando la
 * lista viene vacía le abriría el informe de la empresa justo a quien no tiene
 * ningún área asignada, y eso no se ve mirando la pantalla de alguien que sí
 * las tiene.
 *
 * Uso: `npx tsx scripts/comprobar-informe-recortado.mts`
 */
import { readFileSync } from "node:fs";
const ruta = new URL("../.env.local", import.meta.url);
for (const l of readFileSync(ruta, "utf-8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const { createAdminClient } = await import("../lib/supabase/admin.ts");
const { informeParaPantalla } = await import("../lib/compras/informeDelMes.ts");
const { decidirPorton } = await import("../lib/core/access.ts");
const a = createAdminClient();

let mal = 0;
const ok = (q: string, bien: boolean, dice = "") => {
  console.log(`  ${bien ? "✓" : "✗"} ${q}${dice ? ": " + dice : ""}`);
  if (!bien) mal++;
};

// El portón, con el código real, ahora que la sección existe.
const lim = { id: "1", usuario_id: "u", modulo: "compras", nivel: "lectura",
  secciones: ["tablero", "informes"] } as never;
ok("el portón deja entrar a /compras/informes",
   decidirPorton("usuario", lim, "/compras/informes").tipo === "pasa");
ok("y a la API del informe",
   decidirPorton("usuario", lim, "/api/compras/informes/2026-11").tipo === "pasa");
const sinLaSeccion = { ...(lim as object), secciones: ["tablero"] } as never;
ok("sin la sección «informes» sigue cerrado",
   decidirPorton("usuario", sinLaSeccion, "/compras/informes").tipo !== "pasa",
   decidirPorton("usuario", sinLaSeccion, "/compras/informes").tipo);

// Un usuario real con áreas, para comparar entero contra recortado.
const { data: filas } = await a.from("usuario_areas_compras").select("usuario_id, area_id");
const porUsuario = new Map<string, string[]>();
for (const f of filas ?? []) {
  const k = String(f.usuario_id);
  porUsuario.set(k, [...(porUsuario.get(k) ?? []), String(f.area_id)]);
}
const [usuarioId, areas] = [...porUsuario].sort((x, y) => y[1].length - x[1].length)[0];
console.log(`\n  (usuario de prueba con ${areas.length} área/s)`);

const entero = await informeParaPantalla(a, "2026-11");
const recortado = await informeParaPantalla(a, "2026-11", usuarioId);

ok("el entero NO viene recortado", entero.recortado === false);
ok("el del limitado sí", recortado.recortado === true);
ok("el recortado tiene menos o igual gasto que el entero",
   recortado.informe.resumen.gasto_total <= entero.informe.resumen.gasto_total,
   `${Math.round(recortado.informe.resumen.gasto_total)} ≤ ${Math.round(entero.informe.resumen.gasto_total)}`);
ok("y menos o igual RI", recortado.informe.resumen.ri_totales <= entero.informe.resumen.ri_totales,
   `${recortado.informe.resumen.ri_totales} ≤ ${entero.informe.resumen.ri_totales}`);
ok("no trae Pareto de proveedores", recortado.informe.pareto_proveedores.length === 0);
ok("ni la frase del 80%", recortado.informe.proveedores_hasta_el_80 === null);
ok("ni gasto por empresa", recortado.informe.por_empresa.length === 0);
ok("ni carbonilla", recortado.informe.carbonilla.toneladas === 0,
   `${recortado.informe.carbonilla.toneladas} (entero: ${entero.informe.carbonilla.toneladas})`);
ok("ni envases", recortado.informe.envases.unidades === 0);
ok("pero sí su gasto por área", recortado.informe.por_area.length > 0,
   recortado.informe.por_area.map((f) => f.nombre).join(", "));

// La comprobación que más importa: las áreas que ve son SÓLO las suyas.
const { data: nombres } = await a.from("compras_areas").select("id, nombre").in("id", areas);
const suyas = new Set((nombres ?? []).map((n) => String(n.nombre)));
const vistas = recortado.informe.por_area.map((f) => f.nombre);
ok("y ninguna área ajena se cuela", vistas.every((v) => suyas.has(v)),
   `ve [${vistas.join(", ")}] · tiene [${[...suyas].join(", ")}]`);

ok("para un limitado el informe queda marcado provisorio", recortado.provisorio === true);

// Un limitado sin áreas: tiene que ver cero, nunca todo.
const sinAreas = await informeParaPantalla(a, "2026-11", "00000000-0000-0000-0000-000000000000");
ok("un limitado sin áreas ve cero y no el total",
   sinAreas.informe.resumen.ri_totales === 0 && sinAreas.informe.resumen.gasto_total === 0,
   `${sinAreas.informe.resumen.ri_totales} RI · $${sinAreas.informe.resumen.gasto_total}`);

console.log(mal ? `\nFALLAN ${mal}.\n` : "\nEl recorte hace lo que dice.\n");
process.exit(mal ? 1 : 0);
