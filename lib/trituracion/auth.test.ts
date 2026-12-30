import { describe, it, expect, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * El permiso de Trituración limitado a secciones.
 *
 * Lo que está en juego es con qué cliente se lee: el admin saltea RLS, así que
 * elegirlo de más abre el módulo entero sin que nada lo muestre.
 */

const pedido = vi.hoisted(() => ({ ruta: undefined as string | undefined }));
const admin = vi.hoisted(() => ({ soy: "el admin" }));
const createAdminClient = vi.hoisted(() => vi.fn());

vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => pedido.ruta }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const {
  esAdminTrituracion,
  lecturaDeTrituracion,
  nivelTrituracionDe,
  permisosTrituracionDe,
  puedeEditarTrituracion,
  tieneAccesoTrituracion,
} = await import("./auth");

const base = supabaseDeMentira();
const db = base.admin as unknown as SupabaseClient;

/** El mismo cliente, con una sola tabla que contesta error. */
function conFallaEn(tabla: string): SupabaseClient {
  const respuesta = { data: null, error: { message: "se cortó" } };
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) cadena[m] = () => cadena;
  for (const m of ["single", "maybeSingle"]) cadena[m] = async () => respuesta;
  cadena.then = (ok: (r: unknown) => unknown) => Promise.resolve(respuesta).then(ok);
  return {
    from: (t: string) => (t === tabla ? cadena : base.admin.from(t)),
  } as unknown as SupabaseClient;
}

const grant = (usuario_id: string, secciones: string[] | null, nivel = "lectura") => ({
  id: `g-${usuario_id}`, usuario_id, modulo: "trituracion", nivel, secciones,
});

beforeEach(() => {
  pedido.ruta = undefined;
  createAdminClient.mockReset().mockReturnValue(admin);
  base.reiniciar({
    usuarios: [
      { id: "entero", rol: "encargado" },
      { id: "lector", rol: "operario" },
      { id: "de-partes", rol: "operario" },
      { id: "de-informes", rol: "operario" },
      { id: "nadie", rol: "operario" },
      { id: "jefe", rol: "admin_sistema" },
    ],
    usuario_modulos: [
      grant("entero", null, "edicion"),
      grant("lector", null),
      grant("de-partes", ["partes"]),
      grant("de-informes", ["informes"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["partes"]),
    ],
  });
});

describe("lecturaDeTrituracion", () => {
  it("con el módulo entero lee con el mismo cliente que recibió y conserva sus permisos", async () => {
    pedido.ruta = "/trituracion/partes";
    for (const id of ["entero", "lector", "jefe"]) {
      const r = await lecturaDeTrituracion(db, id);
      expect(r?.db, id).toBe(db);
      expect(r, id).toEqual({ ...(await permisosTrituracionDe(db, id)), db, limitado: false });
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("limitado, dentro de su sección: el cliente admin, lectura y nada más", async () => {
    for (const [id, ruta] of [
      ["de-partes", "/trituracion/partes"],
      ["de-informes", "/trituracion/informes"],
      ["de-informes", "/api/trituracion/informes/export"],
    ]) {
      pedido.ruta = ruta;
      const r = await lecturaDeTrituracion(db, id);
      expect(r?.db, ruta).toBe(admin);
      expect(r, ruta).toMatchObject({
        limitado: true, tieneAcceso: true, nivel: "lectura", puedeEditar: false, esAdmin: false,
      });
    }
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    const afuera = ["/trituracion", "/trituracion/plantas", "/api/trituracion/partes", "/api/trituracion/plantas", undefined];
    for (const [id, rutas] of [
      ["de-partes", [...afuera, "/trituracion/informes", "/api/trituracion/informes/export"]],
      ["de-informes", [...afuera, "/trituracion/partes"]],
    ] as const) {
      for (const ruta of rutas) {
        pedido.ruta = ruta;
        expect(await lecturaDeTrituracion(db, id), `${id} en ${ruta}`).toBeNull();
      }
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = "/trituracion/partes";
    expect(await lecturaDeTrituracion(db, "nadie")).toBeNull();
    expect(await lecturaDeTrituracion(db, "no-existe")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("los niveles, según la ruta", () => {
  it("un limitado ve su sección y nada afuera", async () => {
    pedido.ruta = "/trituracion/partes";
    expect(await nivelTrituracionDe(db, "de-partes")).toBe("lectura");
    expect(await tieneAccesoTrituracion(db, "de-partes")).toBe(true);
    pedido.ruta = "/api/trituracion/partes";
    expect(await nivelTrituracionDe(db, "de-partes")).toBeNull();
    expect(await tieneAccesoTrituracion(db, "de-partes")).toBe(false);
  });

  it("un limitado no edita ni administra, tampoco dentro de su sección", async () => {
    for (const ruta of ["/trituracion/partes", "/api/trituracion/partes", undefined]) {
      pedido.ruta = ruta;
      expect(await puedeEditarTrituracion(db, "de-partes")).toBe(false);
      expect(await esAdminTrituracion(db, "de-partes")).toBe(false);
    }
  });

  it("con el módulo entero la ruta no cambia nada", async () => {
    for (const ruta of ["/api/trituracion/partes", undefined]) {
      pedido.ruta = ruta;
      expect(await nivelTrituracionDe(db, "entero")).toBe("edicion");
      expect(await puedeEditarTrituracion(db, "entero")).toBe(true);
      expect(await esAdminTrituracion(db, "jefe")).toBe(true);
    }
  });
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien: con todo fallando
 * el resultado es cerrado por casualidad.
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  it.each(["entero", "de-partes", "jefe"])("cierra para «%s» y no crea el cliente admin", async (id) => {
    pedido.ruta = "/trituracion/partes";
    const falla = conFallaEn(tabla);
    expect(await lecturaDeTrituracion(falla, id)).toBeNull();
    expect(await nivelTrituracionDe(falla, id)).toBeNull();
    expect(await puedeEditarTrituracion(falla, id)).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
