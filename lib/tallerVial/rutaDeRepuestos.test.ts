import { describe, it, expect, beforeEach, vi } from "vitest";
import { supabaseDeMentira, type Fila } from "@/lib/core/supabaseDeMentira";

/**
 * `GET /api/taller-vial/repuestos` y el `POST` de sincronizar, para un permiso
 * limitado a secciones.
 *
 * La url de los repuestos es la misma para Services y Reparaciones, así que el
 * portón no distingue: lo que decide es qué id llegó. Los permisos **no** se
 * simulan. La sesión y el admin son dos bases distintas, para ver de cuál salió
 * cada dato: en la sesión está lo que RLS dejaría ver.
 */

const sesion = supabaseDeMentira();
const admin = supabaseDeMentira();
const espias = vi.hoisted(() => ({ admin: vi.fn(), sync: vi.fn() }));
const pedido = { ruta: "" };
let falla: string | null = null;

const conError = () => {
  const respuesta = { data: null, error: { message: "se cortó" } };
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) cadena[m] = () => cadena;
  cadena.maybeSingle = async () => respuesta;
  cadena.then = (ok: (r: unknown) => unknown) => Promise.resolve(respuesta).then(ok);
  return cadena;
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "ana" } } }) },
    from: (t: string) => (t === falla ? conError() : sesion.admin.from(t)),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => { espias.admin(); return admin.admin; },
}));
vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => pedido.ruta }));
vi.mock("@/lib/tallerVial/importar", () => ({ sincronizarTallerVialDesdeSheets: espias.sync }));

const repuestos = await import("@/app/api/taller-vial/repuestos/route");
const sync = await import("@/app/api/taller-vial/sync/route");

const pedir = async (query: string) => {
  pedido.ruta = "/api/taller-vial/repuestos";
  const res = await repuestos.GET(new Request(`http://prueba${pedido.ruta}?${query}`));
  return { status: res.status, data: (await res.json()).data };
};
const sincronizar = () => {
  pedido.ruta = "/api/taller-vial/sync";
  return sync.POST();
};

const RESERVAS: Fila[] = [
  { id: "x1", service_id: "s1", reparacion_id: null, articulo_id: "a1", cantidad: 2, estado: "reservado", cargado_por: "SECRETO" },
  { id: "x2", service_id: null, reparacion_id: "r1", articulo_id: "a1", cantidad: 3, estado: "reservado", cargado_por: "SECRETO" },
];
const ARTICULOS: Fila[] = [{ id: "a1", codigo: "F-1", descripcion: "Filtro" }];

/** `secciones` undefined: sin permiso de Taller Vial. */
function preparar(secciones: string[] | null | undefined, enLaSesion: Record<string, Fila[]> = {}) {
  sesion.reiniciar({
    usuarios: [{ id: "ana", rol: "operario" }],
    usuario_modulos: secciones === undefined
      ? []
      : [{ id: "g1", usuario_id: "ana", modulo: "taller_vial", nivel: "lectura", secciones }],
    ...enLaSesion,
  });
  // El artículo está también del lado del admin: si alguien lo lee de ahí, se nota.
  admin.reiniciar({ taller_vial_repuestos_asignados: [...RESERVAS], inventario_articulos: [...ARTICULOS] });
}

beforeEach(() => {
  vi.clearAllMocks();
  falla = null;
  espias.sync.mockResolvedValue({ cargas: {}, estados: { codigosSinMapear: new Set() } });
});

describe("los repuestos, limitado", () => {
  it.each([
    ["services", "service_id=s1", "x1", 2],
    ["reparaciones", "reparacion_id=r1", "x2", 3],
  ])("con «%s» ve los de los suyos, sin el artículo que no puede leer", async (seccion, query, id, cantidad) => {
    preparar([seccion]);
    expect(await pedir(query)).toEqual({
      status: 200,
      data: [{ id, cantidad, estado: "reservado", articulo_codigo: "", articulo_descripcion: "" }],
    });
    expect(admin.estado.lecturas).toEqual(["taller_vial_repuestos_asignados"]);
  });

  it("si además ve el artículo por Inventario, sale con su nombre", async () => {
    preparar(["services"], { inventario_articulos: ARTICULOS });
    expect((await pedir("service_id=s1")).data).toMatchObject([{ articulo_codigo: "F-1", articulo_descripcion: "Filtro" }]);
  });

  it.each([
    ["services", "reparacion_id=r1"],
    ["reparaciones", "service_id=s1"],
    ["services", "service_id=s1&reparacion_id=r1"],
    ["reparaciones", "service_id=s1&reparacion_id=r1"],
    ["cargas", "service_id=s1"],
  ])("con «%s» no ve %s: 403 y no se lee nada", async (seccion, query) => {
    preparar([seccion]);
    expect((await pedir(query)).status).toBe(403);
    expect(admin.estado.lecturas).toEqual([]);
    expect(sesion.estado.lecturas).not.toContain("taller_vial_repuestos_asignados");
  });

  it("el id de una reparación mandado como el de un service no trae la reparación", async () => {
    preparar(["services"]);
    expect(await pedir("service_id=r1")).toEqual({ status: 200, data: [] });
  });

  it("con las dos secciones puede mandar los dos ids", async () => {
    preparar(["services", "reparaciones"]);
    // Ninguna fila tiene los dos: contesta vacío, no 403.
    expect(await pedir("service_id=s1&reparacion_id=r1")).toEqual({ status: 200, data: [] });
  });
});

describe("los repuestos, sin limitar", () => {
  it.each([
    ["con el módulo entero", null],
    ["sin permiso de Taller Vial, que puede llegar por Inventario", undefined],
  ])("%s lee la sesión, con todas las columnas", async (_que, secciones) => {
    preparar(secciones, { taller_vial_repuestos_asignados: [...RESERVAS] });
    const { status, data } = await pedir("reparacion_id=r1");
    expect(status).toBe(200);
    expect(data).toMatchObject([{ id: "x2", articulo_id: "a1", cargado_por: "SECRETO", articulo_codigo: "" }]);
    expect(espias.admin).not.toHaveBeenCalled();
  });

  it("sin permiso ninguno contesta vacío, no 403: es lo que da RLS", async () => {
    preparar(undefined);
    expect(await pedir("service_id=s1")).toEqual({ status: 200, data: [] });
  });
});

it.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s no sale el admin: contesta la sesión", async (tabla) => {
  preparar(["services"]);
  falla = tabla;
  expect(await pedir("service_id=s1")).toEqual({ status: 200, data: [] });
  expect(espias.admin).not.toHaveBeenCalled();
});

describe("sincronizar", () => {
  it("un limitado no puede, tenga la sección que tenga", async () => {
    preparar(["cargas", "estados", "services", "reparaciones", "partes", "informes"]);
    expect((await sincronizar()).status).toBe(403);
    expect(espias.sync).not.toHaveBeenCalled();
    expect(espias.admin).not.toHaveBeenCalled();
  });

  it("la Lectura del módulo entero, sí", async () => {
    preparar(null);
    expect((await sincronizar()).status).toBe(200);
    expect(espias.sync).toHaveBeenCalledOnce();
  });
});
