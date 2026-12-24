import { describe, it, expect, beforeEach, vi } from "vitest";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * Las dos escrituras de Mantenimiento que un permiso limitado alcanzaba sin
 * tener nivel de edición: registrar una ejecución, que sólo pedía sesión, y
 * decidir una orden de servicio, que alcanza con estar en `os_aprobadores`.
 *
 * Los permisos **no** se simulan: lo que se prueba es que la ruta use el bueno.
 */

const base = supabaseDeMentira();
const sesion = { id: "ana" };
/** Tabla cuya lectura con la sesión contesta error, o null. */
const falla = { en: null as string | null };

function cadenaRota() {
  const r = { data: null, error: { message: "se cortó" } };
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) c[m] = () => c;
  c.maybeSingle = async () => r;
  c.then = (ok: (x: unknown) => unknown) => Promise.resolve(r).then(ok);
  return c;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: sesion.id } } }) },
    from: (t: string) => (t === falla.en ? cadenaRota() : base.admin.from(t)),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => base.admin }));
vi.mock("@/lib/mantenimiento/planillaDeOS", () => ({ escribirEnLaFilaDeLaOS: async () => null }));

const ejecuciones = await import("@/app/api/mantenimiento/ejecuciones/route");
const ordenesDeServicio = await import("@/app/api/mantenimiento/ordenes-servicio/route");

const pedido = (method: string, cuerpo: unknown) =>
  new Request("http://prueba/api", { method, body: JSON.stringify(cuerpo) });

const preparar = (grants: { nivel: string; secciones: string[] | null }[], aprueba = false) =>
  base.reiniciar({
    usuarios: [{ id: "ana", rol: "operario" }],
    usuario_modulos: grants.map((g) => ({ id: "g1", usuario_id: "ana", modulo: "mantenimiento", ...g })),
    os_aprobadores: aprueba ? [{ usuario_id: "ana" }] : [],
    ordenes_trabajo: [{ id: "ot-1", equipment_id: "eq-1" }],
    mantenimientos_ejecuciones: [],
    ordenes_servicio: [{ id: "os-1", os_number: 1, estado: "PENDIENTE", motivo_rechazo: null }],
  });

const LIMITADO = { nivel: "lectura", secciones: ["ordenes-servicio"] };

beforeEach(() => { falla.en = null; });

describe("POST /api/mantenimiento/ejecuciones", () => {
  const registrar = () =>
    ejecuciones.POST(pedido("POST", { work_order_id: "ot-1", execution_status: "parcial" }));

  it("un limitado recibe 403 y no se escribe nada", async () => {
    preparar([LIMITADO]);
    expect((await registrar()).status).toBe(403);
    expect(base.estado.inserts).toEqual([]);
  });

  it("sin el módulo, también", async () => {
    preparar([]);
    expect((await registrar()).status).toBe(403);
  });

  it("con lectura del módulo entero sigue igual que siempre", async () => {
    preparar([{ nivel: "lectura", secciones: null }]);
    expect((await registrar()).status).toBe(200);
    expect(base.estado.inserts).toHaveLength(1);
  });
});

describe("PATCH /api/mantenimiento/ordenes-servicio", () => {
  const denegar = () =>
    ordenesDeServicio.PATCH(
      pedido("PATCH", { id: "os-1", estado: "DENEGADO", motivo_rechazo: "no hace falta" })
    );
  const estado = () => base.estado.tablas.ordenes_servicio[0].estado;

  it("un limitado que está en os_aprobadores recibe 403", async () => {
    preparar([LIMITADO], true);
    expect((await denegar()).status).toBe(403);
    expect(estado()).toBe("PENDIENTE");
  });

  it("si no se pudo leer el permiso, también", async () => {
    preparar([LIMITADO], true);
    falla.en = "usuario_modulos";
    expect((await denegar()).status).toBe(403);
    expect(estado()).toBe("PENDIENTE");
  });

  it("un aprobador sin Mantenimiento sigue decidiendo", async () => {
    preparar([], true);
    expect((await denegar()).status).toBe(200);
    expect(estado()).toBe("DENEGADO");
  });
});
