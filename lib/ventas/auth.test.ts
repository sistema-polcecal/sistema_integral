import { describe, it, expect, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * El permiso de Ventas limitado a secciones.
 *
 * Lo que está en juego es con qué cliente se lee: el admin saltea RLS, así que
 * elegirlo de más abre el módulo entero sin que nada lo muestre.
 */

const pedido = vi.hoisted(() => ({ ruta: undefined as string | undefined }));
const admin = vi.hoisted(() => ({ soy: "el admin" }));
const createAdminClient = vi.hoisted(() => vi.fn());

vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => pedido.ruta }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const { esAdminVentas, lecturaDeVentas, nivelVentasDe, puedeEditarVentas, tieneAccesoVentas } = await import("./auth");

const base = supabaseDeMentira();
const db = base.admin as unknown as SupabaseClient;

/** El mismo cliente, con una sola tabla que contesta error. */
function conFallaEn(tabla: string): SupabaseClient {
  const respuesta = { data: null, error: { message: "se cortó" } };
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) cadena[m] = () => cadena;
  cadena.maybeSingle = async () => respuesta;
  cadena.then = (ok: (r: unknown) => unknown) => Promise.resolve(respuesta).then(ok);
  return {
    from: (t: string) => (t === tabla ? cadena : base.admin.from(t)),
  } as unknown as SupabaseClient;
}

const grant = (usuario_id: string, secciones: string[] | null, nivel = "lectura") => ({
  id: `g-${usuario_id}`, usuario_id, modulo: "ventas", nivel, secciones,
});

const SEGUIMIENTO = "/ventas/crm/seguimiento";
const CLIENTES = "/ventas/crm/clientes";
const OPORTUNIDADES = "/ventas/crm/oportunidades";
const FICHA = "/api/ventas/clientes/c1";
const NADA = { ok: true, lectura: null };

beforeEach(() => {
  pedido.ruta = undefined;
  createAdminClient.mockReset().mockReturnValue(admin);
  base.reiniciar({
    usuarios: [
      { id: "entero", rol: "encargado" },
      { id: "lector", rol: "operario" },
      { id: "de-seguimiento", rol: "operario" },
      { id: "de-clientes", rol: "operario" },
      { id: "de-dos", rol: "operario" },
      { id: "nadie", rol: "operario" },
      { id: "jefe", rol: "admin_sistema" },
    ],
    usuario_modulos: [
      grant("entero", null, "edicion"),
      grant("lector", null),
      grant("de-seguimiento", ["seguimiento"]),
      grant("de-clientes", ["clientes"]),
      grant("de-dos", ["clientes", "oportunidades"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["clientes"]),
    ],
  });
});

describe("lecturaDeVentas", () => {
  it.each([
    ["entero", "edicion", true, false],
    ["lector", "lectura", false, false],
    ["jefe", "admin", true, true],
  ])("con el módulo entero, «%s» lee con el cliente que recibió y ve las tres", async (id, nivel, puedeEditar, esAdmin) => {
    for (const ruta of [CLIENTES, "/ventas", undefined]) {
      pedido.ruta = ruta;
      const r = await lecturaDeVentas(db, id);
      expect(r.ok && r.lectura?.db).toBe(db);
      expect(r).toEqual({
        ok: true,
        lectura: { db, limitado: false, nivel, puedeEditar, esAdmin, veClientes: true, veOportunidades: true, veSeguimiento: true },
      });
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it.each([
    ["de-seguimiento", SEGUIMIENTO, { veClientes: false, veOportunidades: false, veSeguimiento: true }],
    ["de-clientes", CLIENTES, { veClientes: true, veOportunidades: false, veSeguimiento: false }],
    ["de-clientes", FICHA, { veClientes: true, veOportunidades: false, veSeguimiento: false }],
    ["de-dos", FICHA, { veClientes: true, veOportunidades: true, veSeguimiento: false }],
    ["de-dos", OPORTUNIDADES, { veClientes: true, veOportunidades: true, veSeguimiento: false }],
  ])("limitado, «%s» en %s: el cliente admin, lectura y sus secciones", async (id, ruta, ve) => {
    pedido.ruta = ruta;
    const r = await lecturaDeVentas(db, id);
    expect(r.ok && r.lectura?.db).toBe(admin);
    expect(r).toEqual({
      ok: true,
      lectura: { db: admin, limitado: true, nivel: "lectura", puedeEditar: false, esAdmin: false, ...ve },
    });
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    const afuera = ["/ventas", "/api/ventas/actividades", "/api/ventas/oportunidades", "/api/ventas/clientes/importar/plantilla", undefined];
    for (const [id, rutas] of [
      ["de-seguimiento", [...afuera, CLIENTES, OPORTUNIDADES, FICHA]],
      ["de-clientes", [...afuera, SEGUIMIENTO, OPORTUNIDADES]],
    ] as const) {
      for (const ruta of rutas) {
        pedido.ruta = ruta;
        expect(await lecturaDeVentas(db, id), `${id} en ${ruta}`).toEqual(NADA);
      }
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("la ruta que se le pasa pisa a la del pedido", async () => {
    pedido.ruta = CLIENTES;
    expect(await lecturaDeVentas(db, "de-clientes", SEGUIMIENTO)).toEqual(NADA);
    expect(createAdminClient).not.toHaveBeenCalled();
    pedido.ruta = SEGUIMIENTO;
    const r = await lecturaDeVentas(db, "de-clientes", CLIENTES);
    expect(r.ok && r.lectura?.db).toBe(admin);
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = CLIENTES;
    expect(await lecturaDeVentas(db, "nadie")).toEqual(NADA);
    expect(await lecturaDeVentas(db, "no-existe")).toEqual(NADA);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

/** Es lo que le cierra el resto de las rutas a un limitado, también en su sección. */
it("las otras cuatro contestan por el módulo entero, sin mirar la ruta", async () => {
  for (const ruta of [CLIENTES, "/api/ventas/clientes", undefined]) {
    pedido.ruta = ruta;
    expect(await nivelVentasDe(db, "de-clientes")).toEqual({ ok: true, nivel: null });
    for (const f of [tieneAccesoVentas, puedeEditarVentas, esAdminVentas]) {
      expect(await f(db, "de-clientes")).toEqual({ ok: true, si: false });
    }
    expect(await nivelVentasDe(db, "entero")).toEqual({ ok: true, nivel: "edicion" });
    expect(await puedeEditarVentas(db, "entero")).toEqual({ ok: true, si: true });
    expect(await esAdminVentas(db, "jefe")).toEqual({ ok: true, si: true });
  }
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien: con todo fallando
 * el resultado es cerrado por casualidad.
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  it.each(["entero", "de-clientes", "jefe"])("para «%s» dice que no se pudo averiguar y no crea el admin", async (id) => {
    pedido.ruta = CLIENTES;
    const falla = conFallaEn(tabla);
    const NO_SE_SABE = { ok: false, error: "se cortó" };
    expect(await lecturaDeVentas(falla, id)).toEqual(NO_SE_SABE);
    expect(await nivelVentasDe(falla, id)).toEqual(NO_SE_SABE);
    expect(await puedeEditarVentas(falla, id)).toEqual(NO_SE_SABE);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
