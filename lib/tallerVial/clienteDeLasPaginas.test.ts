import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Con qué cliente leen las seis páginas de Taller Vial que se pueden dar por
 * separado, y sus dos rutas.
 *
 * `db` es el cliente admin para un permiso limitado, y las dos equivocaciones
 * son calladas: leer `taller_vial_*` con `supabase` le muestra la pantalla
 * vacía, y leer otra cosa con `db` saltea el RLS de otro módulo. La que importa
 * es Inventario: los repuestos nombran sus artículos, también por un embed.
 *
 * Se lee el texto porque las páginas no se pueden correr acá. Qué lee cada
 * ayudante sale de su propio cuerpo, así que uno nuevo de `consultas.ts` entra
 * solo; uno de otro archivo sale como desconocido.
 */

const PAGINAS = ["cargas", "estados", "services", "reparaciones", "partes", "informes"];
const pagina = (p: string) => ["app", "(app)", "taller-vial", p, "page.tsx"];
const EXCEL = ["app", "api", "taller-vial", "informes", "export", "route.ts"];
const REPUESTOS = ["app", "api", "taller-vial", "repuestos", "route.ts"];

const leer = (...partes: string[]) =>
  readFileSync(path.join(process.cwd(), ...partes), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

/** El `GET` solo: el `POST` y el `DELETE` escriben con la sesión, y los frena RLS. */
const getDeRepuestos = () => leer(...REPUESTOS).split("export async function POST")[0];

/** Cada función de `consultas.ts` con las tablas que nombra, también por un embed y por las que llama. */
function queLeeCadaAyudante(): Map<string, Set<string>> {
  const partes = leer("lib", "tallerVial", "consultas.ts").split(/^export async function /m).slice(1);
  const cuerpos = new Map(partes.map((p) => [p.match(/^\w+/)![0], p]));
  const lee = (nombre: string, vistos = new Set<string>()): string[] => {
    if (vistos.has(nombre)) return [];
    vistos.add(nombre);
    const cuerpo = cuerpos.get(nombre)!;
    const propias = [...cuerpo.matchAll(/\.(?:from|rpc)\(\s*"(\w+)"/g)].map((m) => m[1]);
    // `tabla!fk(…)` o `tabla(…)` adentro del texto de un `select`.
    const embebidas = [...cuerpo.matchAll(/\.select\(\s*"([^"]*)"/g)]
      .flatMap((m) => [...m[1].matchAll(/(\w+)(?:!\w+)?\(/g)].map((e) => e[1]));
    const llamadas = [...cuerpos.keys()].filter((n) => n !== nombre && new RegExp(`\\b${n}\\(`).test(cuerpo));
    return [...propias, ...embebidas, ...llamadas.flatMap((n) => lee(n, vistos))];
  };
  return new Map([...cuerpos.keys()].map((n) => [n, new Set(lee(n))]));
}

const ayudantes = queLeeCadaAyudante();
const esDeTallerVial = (nombre: string) => {
  const tablas = [...(ayudantes.get(nombre) ?? [])];
  return tablas.length > 0 && tablas.every((t) => t.startsWith("taller_vial_"));
};

/** Van siempre con la sesión: los que miran el permiso y la última sincronización, que es del núcleo. */
const CON_LA_SESION = [
  "lecturaDeTallerVial", "nivelTallerVialDe", "tieneTallerVialLimitado", "puedeEditarTallerVial",
  "ultimaSincronizacionDe",
];

/** Lo que está mal en el texto de una página o de una ruta. */
function problemasDe(fuente: string): string[] {
  const problemas: string[] = [];
  for (const [, nombre, cliente] of fuente.matchAll(/\b(\w+)\(\s*(supabase|db)\b/g)) {
    if (!ayudantes.has(nombre) && !CON_LA_SESION.includes(nombre)) {
      problemas.push(`${nombre}: no se sabe qué lee`);
    } else if (cliente !== (esDeTallerVial(nombre) ? "db" : "supabase")) {
      problemas.push(`${nombre}(${cliente})`);
    }
  }
  for (const [, cliente, tabla] of fuente.matchAll(/\b(supabase|db)\s*\.(?:from|rpc)\(\s*"(\w+)"/g)) {
    if (cliente !== (tabla.startsWith("taller_vial_") ? "db" : "supabase")) problemas.push(`${cliente}.${tabla}`);
  }
  return problemas;
}

it("qué lee cada ayudante se reconoce por las tablas que nombra, también por un embed", () => {
  for (const f of ["traerCargas", "traerEstadosDiarios", "traerServices", "traerReparaciones", "traerPartesTallerVial", "traerReservasDeRepuestos"]) {
    expect(esDeTallerVial(f), f).toBe(true);
  }
  expect([...ayudantes.get("traerEquiposTallerVial")!]).toEqual(["equipos"]);
  expect([...ayudantes.get("traerArticulosDeRepuestos")!]).toEqual(["inventario_articulos"]);
  // Embebe el artículo: con `db` mostraría Inventario a quien no lo tiene.
  expect([...ayudantes.get("traerRepuestosAsignados")!]).toEqual(["taller_vial_repuestos_asignados", "inventario_articulos"]);
  expect(esDeTallerVial("traerRepuestosAsignados")).toBe(false);
});

describe.each([
  ...PAGINAS.map((p) => [p, pagina(p), /if \(!lectura\) redirect\("\/"\);/] as const),
  ["el Excel", EXCEL, /if \(!lectura\) \{\s*return NextResponse\.json\([^)]*\{ status: 403 \}\);/] as const,
])("%s", (_nombre, archivo, rechazo) => {
  const fuente = leer(...archivo);

  it("pide el permiso con lecturaDeTallerVial() y saca a quien no lo tiene", () => {
    const [, despues] = fuente.split("const lectura = await lecturaDeTallerVial(supabase, user.id);");
    expect(despues?.trimStart().search(rechazo)).toBe(0);
    expect(fuente).not.toMatch(/permisosTallerVialDe|tieneAccesoTallerVial|createAdminClient/);
  });

  it("lee Taller Vial con `db` y todo lo demás con la sesión", () => {
    expect(fuente).toMatch(/\(\s*db\b/);
    expect(problemasDe(fuente)).toEqual([]);
  });
});

it("los repuestos: la reserva con `db` y el artículo con la sesión", () => {
  const get = getDeRepuestos();
  expect(get).toContain("traerReservasDeRepuestos(db,");
  expect(get).toContain("traerArticulosDeRepuestos(supabase,");
  expect(get).not.toContain("createAdminClient");
  expect(problemasDe(get)).toEqual([]);
});

it("el control se da cuenta: cambiado uno, lo nombra", () => {
  const services = leer(...pagina("services"));
  expect(problemasDe(services.replace("traerCargas(db", "traerCargas(supabase"))).toEqual(["traerCargas(supabase)"]);
  expect(problemasDe(services.replace("traerEquiposTallerVial(supabase", "traerEquiposTallerVial(db")))
    .toEqual(["traerEquiposTallerVial(db)"]);
  const repuestos = getDeRepuestos();
  expect(problemasDe(repuestos.replace("traerArticulosDeRepuestos(supabase", "traerArticulosDeRepuestos(db")))
    .toEqual(["traerArticulosDeRepuestos(db)"]);
  expect(problemasDe("await traerRepuestosAsignados(db)")).toEqual(["traerRepuestosAsignados(db)"]);
  expect(problemasDe("await traerPedidos(supabase)")).toEqual(["traerPedidos: no se sabe qué lee"]);
});

/** Sacar uno de estos recortes no cambia la pantalla y filtra el dato. */
it.each([
  ["cargas", "equipos={limitado ? equiposDeLasCargas(equipos, cargasDelMes) : equipos}"],
  ["cargas", "cargas={limitado ? cargasParaElLimitado(cargasDelMes, equipos) : cargasDelMes}"],
  ["cargas", "puedeSincronizar={lectura.puedeSincronizar}"],
  ["cargas", "puedeVerEstados={puedeVerEstados}"],
  ["estados", "equipos={limitado ? equiposSinEstado(equipos) : equipos}"],
  ["estados", "historial={limitado ? historial.map(estadoSinAutor) : historial}"],
  ["estados", "estadoActual={limitado ? estadosDeEsosEquipos(estadoActual, equipos) : estadoActual}"],
  ["services", "equipos={limitado ? equiposSinEstado(equipos) : equipos}"],
  ["services", "estadoPorEquipo={limitado ? estadoPorEquipo.map(estadoDeServiceParaElLimitado) : estadoPorEquipo}"],
  ["services", "historial={limitado ? historial.map(serviceSinAutor) : historial}"],
  ["reparaciones", "equipos={limitado ? equiposDeEsasFilas(equipos, reparaciones.map((r) => r.equipo_id)) : equipos}"],
  ["reparaciones", "reparaciones={limitado ? reparaciones.map(reparacionSinAutor) : reparaciones}"],
  ["informes", "equipos={limitado ? equiposDeEsasFilas(equipos, equiposDelInforme) : equipos}"],
  ["informes", "informeConsumo={limitado ? filasConEquipo(informeConsumo, equipos) : informeConsumo}"],
  ["informes", "informeDisponibilidad={limitado ? filasConEquipo(informeDisponibilidad, equipos) : informeDisponibilidad}"],
])("%s le recorta al limitado: %s", (p, recorte) => {
  expect(leer(...pagina(p))).toContain(recorte);
});

it("«Partes diarios» no manda nada a un componente del navegador", () => {
  expect(leer(...pagina("partes"))).not.toMatch(/partes=\{/);
});
