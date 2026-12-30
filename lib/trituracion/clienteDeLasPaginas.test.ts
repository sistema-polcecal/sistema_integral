import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Con qué cliente leen las dos páginas de Trituración que se pueden dar por
 * separado, y la ruta del Excel.
 *
 * `db` es el cliente admin para un permiso limitado, y las dos equivocaciones
 * son calladas: leer `trituracion_*` con `supabase` le muestra la pantalla
 * vacía, y leer otra cosa con `db` saltea el RLS de otro módulo. La que importa
 * es Cantera: «Partes» cruza con sus pesadas, sus acarreos y sus fleteros, y con
 * `db` los vería quien no tiene Cantera.
 *
 * Se lee el texto porque las páginas no se pueden correr acá. Qué lee cada
 * ayudante sale de su propio cuerpo, así que uno nuevo de los dos
 * `consultas.ts` entra solo; uno de otro archivo sale como desconocido.
 */

const PARTES = ["app", "(app)", "trituracion", "partes", "page.tsx"];
const INFORMES = ["app", "(app)", "trituracion", "informes", "page.tsx"];
const EXCEL = ["app", "api", "trituracion", "informes", "export", "route.ts"];

const leer = (...partes: string[]) =>
  readFileSync(path.join(process.cwd(), ...partes), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

/** Cada función de un `consultas.ts` con las tablas y funciones que nombra, también por las que llama. */
function queLeeCadaAyudante(modulo: string): [string, Set<string>][] {
  const partes = leer("lib", modulo, "consultas.ts").split(/^export async function /m).slice(1);
  const cuerpos = new Map(partes.map((p) => [p.match(/^\w+/)![0], p]));
  const lee = (nombre: string, vistos = new Set<string>()): string[] => {
    if (vistos.has(nombre)) return [];
    vistos.add(nombre);
    const cuerpo = cuerpos.get(nombre)!;
    const propias = [...cuerpo.matchAll(/\.(?:from|rpc)\(\s*"(\w+)"/g)].map((m) => m[1]);
    const llamadas = [...cuerpos.keys()].filter((n) => n !== nombre && new RegExp(`\\b${n}\\(`).test(cuerpo));
    return [...propias, ...llamadas.flatMap((n) => lee(n, vistos))];
  };
  return [...cuerpos.keys()].map((n) => [n, new Set(lee(n))]);
}

const ayudantes = new Map([...queLeeCadaAyudante("trituracion"), ...queLeeCadaAyudante("cantera")]);
const esDeTrituracion = (nombre: string) => {
  const tablas = [...(ayudantes.get(nombre) ?? [])];
  return tablas.length > 0 && tablas.every((t) => t.startsWith("trituracion_"));
};

/** Lo que está mal en el texto de una página o de la ruta. */
function problemasDe(fuente: string): string[] {
  const problemas: string[] = [];
  for (const [, nombre, cliente] of fuente.matchAll(/\b(\w+)\(\s*(supabase|db)\b/g)) {
    if (nombre === "lecturaDeTrituracion") {
      if (cliente !== "supabase") problemas.push(`${nombre}(${cliente})`);
    } else if (!ayudantes.has(nombre)) {
      problemas.push(`${nombre}: no se sabe qué lee`);
    } else if (cliente !== (esDeTrituracion(nombre) ? "db" : "supabase")) {
      problemas.push(`${nombre}(${cliente})`);
    }
  }
  for (const [, cliente, tabla] of fuente.matchAll(/\b(supabase|db)\s*\.(?:from|rpc)\(\s*"(\w+)"/g)) {
    if (cliente !== (tabla.startsWith("trituracion_") ? "db" : "supabase")) problemas.push(`${cliente}.${tabla}`);
  }
  return problemas;
}

it("qué lee cada ayudante se reconoce por las tablas que nombra", () => {
  expect(esDeTrituracion("traerPartes")).toBe(true);
  expect(esDeTrituracion("traerPlantas")).toBe(true);
  expect([...ayudantes.get("traerOperariosDeTrituracion")!]).toEqual(["sectores", "empleados"]);
  for (const f of ["traerPesadas", "traerAcarreos", "traerFleteros"]) {
    expect([...ayudantes.get(f)!].every((t) => t.startsWith("cantera_")), f).toBe(true);
    expect(esDeTrituracion(f), f).toBe(false);
  }
});

describe.each([
  ["partes", PARTES, /if \(!lectura\) redirect\("\/"\);/],
  ["informes", INFORMES, /if \(!lectura\) redirect\("\/"\);/],
  ["el Excel", EXCEL, /if \(!lectura\) \{\s*return NextResponse\.json\([^)]*\{ status: 403 \}\);/],
])("%s", (_nombre, archivo, rechazo) => {
  const fuente = leer(...archivo);

  it("pide el permiso con lecturaDeTrituracion() y saca a quien no lo tiene", () => {
    const [, despues] = fuente.split("const lectura = await lecturaDeTrituracion(supabase, user.id);");
    expect(despues?.trimStart().search(rechazo)).toBe(0);
    expect(fuente).not.toMatch(/permisosTrituracionDe|nivelTrituracionDe|tieneAccesoTrituracion|createAdminClient/);
  });

  it("lee Trituración con `db` y todo lo demás con la sesión", () => {
    expect(fuente).toMatch(/\(\s*db\b/);
    expect(problemasDe(fuente)).toEqual([]);
  });
});

it("«Partes» lee los operarios y lo de Cantera con la sesión", () => {
  const fuente = leer(...PARTES);
  for (const f of ["traerOperariosDeTrituracion", "traerPesadas", "traerAcarreos", "traerFleteros"]) {
    expect(fuente, f).toMatch(new RegExp(`\\b${f}\\(supabase\\b`));
  }
});

it("el control se da cuenta: cambiado uno, lo nombra", () => {
  const fuente = leer(...PARTES);
  expect(problemasDe(fuente.replace("traerPesadas(supabase", "traerPesadas(db"))).toEqual(["traerPesadas(db)"]);
  expect(problemasDe(fuente.replace("traerPartes(db", "traerPartes(supabase"))).toEqual(["traerPartes(supabase)"]);
  expect(problemasDe("await traerPedidos(supabase)")).toEqual(["traerPedidos: no se sabe qué lee"]);
});

/**
 * Sacar uno de estos recortes no cambia la pantalla y filtra el dato. El
 * `redirect` está porque a un limitado el portón lo devuelve del tablero a
 * «Partes»: sin plantas activas sería un lazo.
 */
it.each([
  [PARTES, "partes={limitado ? partes.map(parteSinLoDelFormulario) : partes}"],
  [PARTES, "empleados={limitado ? operariosDeLosPartes(empleados, partes) : empleados}"],
  [PARTES, 'redirect(limitado ? "/" : "/trituracion")'],
  [EXCEL, "if (limitado) dejarSoloLosTotales(wb, generado);"],
])("a un limitado le recorta: %s → %s", (archivo, recorte) => {
  expect(leer(...archivo)).toContain(recorte);
});
