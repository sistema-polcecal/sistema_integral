import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Con qué cliente lee cada página de Cantera que se puede dar por separado.
 *
 * `db` es el cliente admin para un permiso limitado, y las dos equivocaciones
 * son calladas: leer `cantera_*` con `supabase` le muestra la pantalla vacía, y
 * leer otra cosa con `db` saltea el RLS de otro módulo. La que importa es
 * `traerOperariosDeCantera()`: trae el valor hora de RRHH, y con `db` le
 * llegarían los sueldos al navegador.
 *
 * Se lee el texto porque las páginas no se pueden correr acá. Qué lee cada
 * ayudante sale de su propio cuerpo, así que uno nuevo de `consultas.ts` entra
 * solo; uno de otro archivo hay que declararlo en `CON_LA_SESION`.
 */

const PAGINAS = [
  "registros/page.tsx",
  "voladuras/[codigo]/page.tsx",
  "bochones/[codigo]/page.tsx",
  "acarreo/page.tsx",
  "destape/page.tsx",
  "cubicacion/page.tsx",
  "informes/page.tsx",
];

const leer = (...partes: string[]) =>
  readFileSync(path.join(process.cwd(), ...partes), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

/** Cada función de `consultas.ts` con las tablas y funciones que nombra, también por las que llama. */
function queLeeCadaAyudante(): Map<string, Set<string>> {
  const partes = leer("lib", "cantera", "consultas.ts").split(/^export async function /m).slice(1);
  const cuerpos = new Map(partes.map((p) => [p.match(/^\w+/)![0], p]));
  const lee = (nombre: string, vistos = new Set<string>()): string[] => {
    if (vistos.has(nombre)) return [];
    vistos.add(nombre);
    const cuerpo = cuerpos.get(nombre)!;
    const propias = [...cuerpo.matchAll(/\.(?:from|rpc)\(\s*"(\w+)"/g)].map((m) => m[1]);
    const llamadas = [...cuerpos.keys()].filter((n) => n !== nombre && new RegExp(`\\b${n}\\(`).test(cuerpo));
    return [...propias, ...llamadas.flatMap((n) => lee(n, vistos))];
  };
  return new Map([...cuerpos.keys()].map((n) => [n, new Set(lee(n))]));
}

const ayudantes = queLeeCadaAyudante();
const esDeCantera = (nombre: string) => {
  const tablas = [...(ayudantes.get(nombre) ?? [])];
  return tablas.length > 0 && tablas.every((t) => t.startsWith("cantera_"));
};

/** Los ayudantes de otros archivos: ninguno lee `cantera_*`. Uno que falte acá es un problema. */
const CON_LA_SESION = ["ultimaSincronizacionDe", "traerEquiposTallerVial", "costoHoraDeMaquinasDelMes"];

/** Lo que está mal en el texto de una página. */
function problemasDe(fuente: string): string[] {
  const problemas: string[] = [];
  for (const [, nombre, cliente] of fuente.matchAll(/\b(\w+)\(\s*(supabase|db)\b/g)) {
    if (nombre === "lecturaDeCantera") {
      if (cliente !== "supabase") problemas.push(`${nombre}(${cliente})`);
    } else if (!ayudantes.has(nombre) && !CON_LA_SESION.includes(nombre)) {
      problemas.push(`${nombre}: no se sabe qué lee`);
    } else if (cliente !== (esDeCantera(nombre) ? "db" : "supabase")) {
      problemas.push(`${nombre}(${cliente})`);
    }
  }
  for (const [, cliente, tabla] of fuente.matchAll(/\b(supabase|db)\s*\.(?:from|rpc)\(\s*"(\w+)"/g)) {
    if (cliente !== (tabla.startsWith("cantera_") ? "db" : "supabase")) problemas.push(`${cliente}.${tabla}`);
  }
  return problemas;
}

describe("qué lee cada ayudante", () => {
  it("se reconoce por las tablas que nombra, también por dentro", () => {
    expect(esDeCantera("traerVoladuras")).toBe(true);
    expect(esDeCantera("traerPesadasPorOrigenTipoMes")).toBe(true);
    expect(esDeCantera("traerDatosParaInforme")).toBe(true);
    expect(esDeCantera("traerTablasDeAcarreo")).toBe(true);
  });

  it("los operarios traen el valor hora de RRHH: no son de Cantera", () => {
    expect([...ayudantes.get("traerOperariosDeCantera")!]).toEqual(["sectores", "empleados"]);
    expect(esDeCantera("traerOperariosDeCantera")).toBe(false);
  });
});

describe.each(PAGINAS)("%s", (pagina) => {
  const fuente = leer("app", "(app)", "cantera", ...pagina.split("/"));

  it("pide el permiso con lecturaDeCantera() y saca a quien no lo tiene", () => {
    expect(fuente).toMatch(/const lectura = await lecturaDeCantera\(supabase, user\.id\);\s*if \(!lectura\) redirect\("\/"\);/);
    expect(fuente).not.toMatch(/permisosCanteraDe|nivelCanteraDe|createAdminClient/);
  });

  it("lee Cantera con `db` y todo lo demás con la sesión", () => {
    expect(fuente).toMatch(/\(\s*db\b/);
    expect(problemasDe(fuente)).toEqual([]);
  });
});

it("Destape lee los operarios, los equipos y el costo de la máquina con la sesión", () => {
  const fuente = leer("app", "(app)", "cantera", "destape", "page.tsx");
  for (const f of ["traerOperariosDeCantera", "traerEquiposTallerVial", "costoHoraDeMaquinasDelMes"]) {
    expect(fuente, f).toMatch(new RegExp(`\\b${f}\\(supabase\\b`));
  }
});

it("el control se da cuenta: cambiado uno, lo nombra", () => {
  const fuente = leer("app", "(app)", "cantera", "destape", "page.tsx");
  expect(problemasDe(fuente.replace("traerOperariosDeCantera(supabase", "traerOperariosDeCantera(db")))
    .toEqual(["traerOperariosDeCantera(db)"]);
  expect(problemasDe(fuente.replace("traerDestape(db", "traerDestape(supabase"))).toEqual(["traerDestape(supabase)"]);
});

it("un ayudante que no conoce también lo nombra", () => {
  expect(problemasDe("await contratistasDeCantera(supabase)")).toEqual(["contratistasDeCantera: no se sabe qué lee"]);
});

/**
 * Lo que recibe el componente viaja al navegador aunque no se dibuje, así que
 * sacar uno de estos recortes no cambia la pantalla y filtra el dato.
 */
it.each([
  ["voladuras/[codigo]", "voladura={limitado ? sinFactura(voladura) : voladura}"],
  ["voladuras/[codigo]", "insumos={limitado ? insumosUsados(insumos, consumos) : insumos}"],
  ["bochones/[codigo]", "bochon={limitado ? sinFactura(bochon) : bochon}"],
  ["destape", "registros={limitado ? sinObservaciones(registrosDelMes) : registrosDelMes}"],
  ["destape", "tarifasAcarreo={limitado ? tarifasDeDestape(tarifasAcarreo) : tarifasAcarreo}"],
  ["destape", "toneladasPromedioPorFletero={limitado ? promediosDeLosFleteros(toneladasPromedio, registrosDelMes) : toneladasPromedio}"],
  ["cubicacion", "filas={limitado ? sinObservaciones(filas) : filas}"],
  ["acarreo", "puedeSincronizar={!lectura.limitado}"],
  ["informes", "puedeCrearDocumento={!limitado}"],
])("%s le recorta al limitado: %s", (pagina, recorte) => {
  expect(leer("app", "(app)", "cantera", ...pagina.split("/"), "page.tsx")).toContain(recorte);
});
