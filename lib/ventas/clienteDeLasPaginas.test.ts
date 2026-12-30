import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Con qué cliente leen las tres páginas de Ventas que se pueden dar por separado
 * y la ruta de la ficha.
 *
 * `db` es el cliente admin para un permiso limitado, y las dos equivocaciones son
 * calladas: leer `ventas_*` con `supabase` le muestra la pantalla vacía, y leer
 * otra cosa con `db` saltea el RLS del núcleo.
 *
 * Se lee el texto porque las páginas no se pueden correr acá.
 */

const PAGINAS = ["seguimiento", "clientes", "oportunidades"];
const pagina = (p: string) => ["app", "(app)", "ventas", "crm", p, "page.tsx"];
const FICHA = ["app", "api", "ventas", "clientes", "[id]", "route.ts"];

const leer = (...partes: string[]) =>
  readFileSync(path.join(process.cwd(), ...partes), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

/** El `GET` solo: `PATCH` y `DELETE` escriben con la sesión, y los frena RLS. */
const getDeLaFicha = () => leer(...FICHA).split("export async function PATCH")[0];

/** Lo que está mal en el texto de una página o de la ruta. */
function problemasDe(fuente: string): string[] {
  const problemas: string[] = [];
  const lecturas = [...fuente.matchAll(/([\w()]+)\s*\.(?:from|rpc)\(\s*(?:"(\w+)")?/g)];
  for (const [, cliente, tabla] of lecturas) {
    if (!tabla) problemas.push(`${cliente}: no se sabe qué lee`);
    // Los nombres del padrón ya iban con el admin: con la sesión cada uno ve sólo el suyo.
    else if (cliente === "createAdminClient()" && tabla === "usuarios") continue;
    else if (cliente !== (tabla.startsWith("ventas_") ? "db" : "supabase")) problemas.push(`${cliente}.${tabla}`);
  }
  // Un embed lee otra tabla con el mismo cliente.
  for (const [, columnas] of fuente.matchAll(/\.select\(\s*"([^"]*)"/g)) {
    if (columnas.includes("(")) problemas.push(`embed: ${columnas}`);
  }
  // Un ayudante al que se le pasa el cliente: acá no hay ninguno más que el del permiso.
  for (const [, nombre, cliente] of fuente.matchAll(/\b(\w+)\(\s*(supabase|db)\b(?!\s*\.)/g)) {
    if (nombre !== "lecturaDeVentas" || cliente !== "supabase") problemas.push(`${nombre}(${cliente})`);
  }
  return problemas;
}

describe.each(PAGINAS)("%s", (p) => {
  const fuente = leer(...pagina(p));

  it("pide el permiso con lecturaDeVentas(): si no se sabe, error; si no lo tiene, afuera", () => {
    const [, despues] = fuente.split("const permiso = await lecturaDeVentas(supabase, user.id);");
    expect(despues?.trimStart()).toMatch(
      /^if \(!permiso\.ok\) \{\s*throw new Error\(`No se pudieron comprobar tus permisos de Ventas: \$\{permiso\.error\}`\);\s*\}\s*const \{ lectura \} = permiso;\s*if \(!lectura\) redirect\("\/"\);/
    );
    expect(fuente).not.toMatch(/nivelVentasDe|tieneAccesoVentas/);
  });

  it("lee Ventas con `db` y todo lo demás con el cliente de siempre", () => {
    expect(fuente).toMatch(/\bdb\s*\.from\(/);
    expect(problemasDe(fuente)).toEqual([]);
  });
});

it("la ficha: 503 si no se sabe, 403 si no lo tiene, y todo con `db`", () => {
  const get = getDeLaFicha();
  const [, despues] = get.split("const permiso = await lecturaDeVentas(supabase, user.id);");
  expect(despues?.trimStart()).toMatch(
    /^if \(!permiso\.ok\) return noSePudoAveriguar\(permiso\);\s*const \{ lectura \} = permiso;\s*if \(!lectura\) return NextResponse\.json\([^)]*\{ status: 403 \}\);/
  );
  expect(get).toMatch(/\bdb\s*\.from\(/);
  expect(get).not.toContain("createAdminClient");
  expect(problemasDe(get)).toEqual([]);
});

it("el control se da cuenta: cambiado uno, lo nombra", () => {
  const cambiar = (fuente: string, de: RegExp, a: string) => {
    const otra = fuente.replace(de, a);
    expect(otra).not.toBe(fuente);
    return problemasDe(otra);
  };
  expect(cambiar(leer(...pagina("seguimiento")), /db(\s*\.from\("ventas_actividades"\))/, "supabase$1"))
    .toEqual(["supabase.ventas_actividades"]);
  expect(cambiar(leer(...pagina("oportunidades")), /supabase(\s*\.from\("usuarios"\))/, "db$1")).toEqual(["db.usuarios"]);
  expect(cambiar(leer(...pagina("clientes")), /supabase(\s*\.from\("productos"\))/, "db$1")).toEqual(["db.productos"]);
  expect(cambiar(getDeLaFicha(), /db(\s*\.from\("ventas_contactos"\))/, "supabase$1")).toEqual(["supabase.ventas_contactos"]);
  expect(problemasDe('createAdminClient().from("ventas_clientes")')).toEqual(["createAdminClient().ventas_clientes"]);
  expect(problemasDe("await traerAlgo(db)")).toEqual(["traerAlgo(db)"]);
  expect(problemasDe('db.from("ventas_clientes").select("id, usuarios(nombre)")')).toEqual(["embed: id, usuarios(nombre)"]);
});

/** Sacar uno de estos recortes no cambia la pantalla y filtra el dato. */
it.each([
  ["seguimiento", "pendientesIniciales={(limitado ? pendientes.map(pendienteParaElLimitado) : pendientes) as never}"],
  ["seguimiento", "clientes={(limitado ? clientesDeEsasFilas(clientes, pendientes) : clientes).map((c) => ({"],
  ["seguimiento", "veClientes={lectura.veClientes}"],
  ["oportunidades", "oportunidadesIniciales={(limitado ? oportunidades.map(oportunidadDelEmbudo) : oportunidades) as never}"],
  ["oportunidades", "clientes={(limitado ? clientesDeEsasFilas(clientes, oportunidades) : clientes).map((c) => ({"],
  ["oportunidades", "veClientes={lectura.veClientes}"],
  ["clientes", "clientesIniciales={(limitado ? clientes.map(clienteParaElLimitado) : clientes) as never}"],
  ["clientes", "actividades={limitado ? ultimaFechaPorCliente(actividades) : actividades}"],
  ["clientes", "usuarios={limitado ? usuariosQueSeNombran(padron, seNombran) : padron}"],
  ["clientes", "veOportunidades={lectura.veOportunidades}"],
  ["clientes", "veHistorial={lectura.veSeguimiento}"],
])("%s le recorta al limitado: %s", (p, recorte) => {
  expect(leer(...pagina(p))).toContain(recorte);
});

it("la ficha no dibuja la sección que no corresponde, en vez de decir que no hay", () => {
  const ficha = leer("app", "(app)", "ventas", "crm", "clientes", "FichaDeCliente.tsx");
  expect(ficha).toMatch(/\{veOportunidades && \(\s*<Seccion titulo="Oportunidades"/);
  expect(ficha).toMatch(/\{veHistorial && \(\s*<Seccion titulo="Lo que se habló"/);
});
