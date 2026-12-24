import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { SECCIONES } from "@/lib/core/access";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * Los GET que lee un permiso limitado, con **dos** clientes distintos: a la
 * sesión de un limitado la base le contesta cero filas sin error, así que con
 * uno solo no se nota si la ruta leyó por el que no era.
 */

type Fila = Record<string, unknown>;

const permisos = supabaseDeMentira();
/** Qué se pidió, por cliente: `sesion:ordenes_trabajo`. */
const pedidos: { quien: string; tabla: string; columnas: string }[] = [];
const filasDe: Record<string, Record<string, Fila[]>> = { sesion: {}, admin: {} };

/** Acepta cualquier filtro: acá no se prueban los filtros sino quién lee. */
function cliente(quien: "sesion" | "admin") {
  return (tabla: string) => {
    const data = filasDe[quien][tabla] ?? [];
    const cadena: Record<string, unknown> = {};
    for (const m of ["eq", "in", "is", "not", "or", "gte", "lte", "order", "range", "limit"]) {
      cadena[m] = () => cadena;
    }
    cadena.select = (columnas: string) => {
      pedidos.push({ quien, tabla, columnas });
      return cadena;
    };
    cadena.single = async () => ({ data: data[0] ?? null, error: null });
    cadena.then = (ok: (r: unknown) => unknown) =>
      Promise.resolve({ data, error: null, count: data.length }).then(ok);
    return cadena;
  };
}

const DE_PERMISOS = ["usuarios", "usuario_modulos"];
const ruta = vi.hoisted(() => ({ actual: "" }));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: () => {},
}));
vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => ruta.actual }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "ana" } } }) },
    from: (t: string) => (DE_PERMISOS.includes(t) ? permisos.admin.from(t) : cliente("sesion")(t)),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: cliente("admin") }) }));

const ordenes = await import("@/app/api/mantenimiento/ordenes/route");
const repuestos = await import("@/app/api/mantenimiento/ordenes/[id]/repuestos/route");
const reutilizar = await import("@/app/api/mantenimiento/ordenes/reutilizar/route");
const planes = await import("@/app/api/mantenimiento/planificacion/route");
const plan = await import("@/app/api/mantenimiento/planificacion/[id]/route");

const seccionesDeVerdad = SECCIONES.mantenimiento;
const con = (secciones: string[] | null) =>
  permisos.reiniciar({
    usuarios: [{ id: "ana", rol: "operario" }],
    usuario_modulos: [
      { id: "g1", usuario_id: "ana", modulo: "mantenimiento", nivel: "lectura", secciones },
    ],
  });
const pedir = (camino: string) => {
  ruta.actual = camino.split("?")[0];
  return new Request(`http://prueba${camino}`);
};

beforeEach(() => {
  SECCIONES.mantenimiento = [
    { clave: "ordenes", label: "Órdenes", paginas: ["/mantenimiento/ordenes"], apis: ["/api/mantenimiento/ordenes"] },
    { clave: "planificacion", label: "Programación", paginas: ["/mantenimiento/planificacion"], apis: ["/api/mantenimiento/planificacion"] },
  ];
  pedidos.length = 0;
  filasDe.sesion = {};
  filasDe.admin = {};
});
afterEach(() => { SECCIONES.mantenimiento = seccionesDeVerdad; });

describe("GET /api/mantenimiento/ordenes", () => {
  const OT = { id: "ot-1", ot_number: 1, costo: 240000, repuesto: "Empalme ($240,000.00)" };
  const leer = () => ordenes.GET(pedir("/api/mantenimiento/ordenes"));

  it("un limitado lee por el admin y no recibe el costo en ningún lado", async () => {
    con(["ordenes"]);
    filasDe.admin.ordenes_trabajo = [OT];
    const res = await leer();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toEqual([{ id: "ot-1", ot_number: 1, repuesto: "Empalme" }]);
  });

  it("con el módulo entero lee la sesión y recibe la fila completa", async () => {
    con(null);
    filasDe.sesion.ordenes_trabajo = [OT];
    expect((await (await leer()).json()).data).toEqual([OT]);
    expect(pedidos.every((p) => p.quien === "sesion")).toBe(true);
  });

  it("un limitado a otra sección, 403 sin leer nada", async () => {
    con(["planificacion"]);
    expect((await leer()).status).toBe(403);
    expect(pedidos).toEqual([]);
  });
});

describe("GET /api/mantenimiento/ordenes/[id]/repuestos", () => {
  const leer = () =>
    repuestos.GET(pedir("/api/mantenimiento/ordenes/ot-1/repuestos"), {
      params: Promise.resolve({ id: "ot-1" }),
    });

  it("el artículo de Inventario se lee con la sesión, nunca con el admin", async () => {
    con(["ordenes"]);
    filasDe.admin.ordenes_trabajo_repuestos = [{ id: "r-1", nombre: "Rodamiento", articulo_id: "a-1" }];
    filasDe.admin.inventario_articulos = [{ id: "a-1", codigo: "SECRETO" }];
    const cuerpo = JSON.stringify(await (await leer()).json());
    expect(cuerpo).toContain("Rodamiento");
    expect(cuerpo).not.toContain("SECRETO");
    expect(pedidos.filter((p) => p.quien === "admin" && p.columnas.includes("inventario_articulos"))).toEqual([]);
  });

  it("si su sesión puede leer Inventario, el artículo viene", async () => {
    con(["ordenes"]);
    filasDe.admin.ordenes_trabajo_repuestos = [{ id: "r-1", nombre: "Rodamiento", articulo_id: "a-1" }];
    filasDe.sesion.inventario_articulos = [{ id: "a-1", codigo: "6206", descripcion: "Rodamiento 6206" }];
    expect(JSON.stringify(await (await leer()).json())).toContain("Rodamiento 6206");
  });
});

describe("GET /api/mantenimiento/ordenes/reutilizar", () => {
  it("es para cargar una orden: un limitado recibe 403", async () => {
    con(["ordenes"]);
    const res = await reutilizar.GET(pedir("/api/mantenimiento/ordenes/reutilizar?numero=1"));
    expect(res.status).toBe(403);
    expect(pedidos).toEqual([]);
  });
});

describe("GET /api/mantenimiento/planificacion", () => {
  const PLAN = { id: "p-1", created_by_user: { nombre: "Luis", apellido: "Sosa" } };
  const leer = () => planes.GET(pedir("/api/mantenimiento/planificacion"));

  it("un limitado ve el plan sin el nombre de quien lo creó", async () => {
    con(["planificacion"]);
    filasDe.admin.planificacion_diaria = [PLAN];
    expect((await (await leer()).json()).data).toEqual([{ id: "p-1", created_by_user: null }]);
  });

  it("con el módulo entero, lo que conteste la sesión", async () => {
    con(null);
    filasDe.sesion.planificacion_diaria = [PLAN];
    expect((await (await leer()).json()).data).toEqual([PLAN]);
  });
});

describe("GET /api/mantenimiento/planificacion/[id]", () => {
  const PLAN = { id: "p-1", planificacion_diaria_items: [{ id: "i-1", repuesto: "Empalme ($680000)" }] };
  const leer = () =>
    plan.GET(pedir("/api/mantenimiento/planificacion/p-1"), { params: Promise.resolve({ id: "p-1" }) });

  it("un limitado recibe los ítems sin el monto del repuesto", async () => {
    con(["planificacion"]);
    filasDe.admin.planificacion_diaria = [PLAN];
    expect((await (await leer()).json()).data.planificacion_diaria_items)
      .toEqual([{ id: "i-1", repuesto: "Empalme" }]);
  });

  it("con el módulo entero, el texto completo", async () => {
    con(null);
    filasDe.sesion.planificacion_diaria = [PLAN];
    expect((await (await leer()).json()).data).toEqual(PLAN);
  });
});
