import { describe, it, expect, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * El permiso de Taller Vial limitado a secciones.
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
  esAdminTallerVial,
  lecturaDeTallerVial,
  nivelTallerVialDe,
  permisosTallerVialDe,
  puedeEditarTallerVial,
  tieneAccesoTallerVial,
  tieneTallerVialLimitado,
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
  id: `g-${usuario_id}`, usuario_id, modulo: "taller_vial", nivel, secciones,
});

beforeEach(() => {
  pedido.ruta = undefined;
  createAdminClient.mockReset().mockReturnValue(admin);
  base.reiniciar({
    usuarios: [
      { id: "entero", rol: "encargado" },
      { id: "lector", rol: "operario" },
      { id: "de-services", rol: "operario" },
      { id: "de-informes", rol: "operario" },
      { id: "nadie", rol: "operario" },
      { id: "jefe", rol: "admin_sistema" },
    ],
    usuario_modulos: [
      grant("entero", null, "edicion"),
      grant("lector", null),
      grant("de-services", ["services"]),
      grant("de-informes", ["informes"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["services"]),
    ],
  });
});

describe("lecturaDeTallerVial", () => {
  it("con el módulo entero lee con el mismo cliente que recibió y conserva sus permisos", async () => {
    pedido.ruta = "/taller-vial/services";
    for (const id of ["entero", "lector", "jefe"]) {
      const r = await lecturaDeTallerVial(db, id);
      expect(r?.db, id).toBe(db);
      expect(r, id).toEqual({ ...(await permisosTallerVialDe(db, id)), db, limitado: false, puedeSincronizar: true });
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("limitado, dentro de su sección: el cliente admin, lectura y nada más", async () => {
    for (const [id, ruta] of [
      ["de-services", "/taller-vial/services"],
      ["de-informes", "/taller-vial/informes"],
      ["de-informes", "/api/taller-vial/informes/export"],
    ]) {
      pedido.ruta = ruta;
      const r = await lecturaDeTallerVial(db, id);
      expect(r?.db, ruta).toBe(admin);
      expect(r, ruta).toMatchObject({
        limitado: true, tieneAcceso: true, nivel: "lectura", puedeEditar: false, esAdmin: false, puedeSincronizar: false,
      });
    }
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    const afuera = ["/taller-vial", "/taller-vial/cargas", "/api/taller-vial/services", "/api/taller-vial/cargas", "/api/taller-vial/sync", undefined];
    for (const [id, rutas] of [
      ["de-services", [...afuera, "/taller-vial/informes", "/api/taller-vial/informes/export"]],
      ["de-informes", [...afuera, "/taller-vial/services"]],
    ] as const) {
      for (const ruta of rutas) {
        pedido.ruta = ruta;
        expect(await lecturaDeTallerVial(db, id), `${id} en ${ruta}`).toBeNull();
      }
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("la ruta que se le pasa pisa a la del pedido, en los dos sentidos", async () => {
    pedido.ruta = "/api/taller-vial/repuestos";
    expect((await lecturaDeTallerVial(db, "de-services", "/taller-vial/services"))?.db).toBe(admin);
    createAdminClient.mockClear();
    expect(await lecturaDeTallerVial(db, "de-services", "/taller-vial/reparaciones")).toBeNull();
    pedido.ruta = "/taller-vial/services";
    expect(await lecturaDeTallerVial(db, "de-services", "/taller-vial/reparaciones")).toBeNull();
    expect(await nivelTallerVialDe(db, "de-services", "/taller-vial/reparaciones")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = "/taller-vial/services";
    expect(await lecturaDeTallerVial(db, "nadie")).toBeNull();
    expect(await lecturaDeTallerVial(db, "no-existe")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("los niveles, según la ruta", () => {
  it("un limitado ve su sección y nada afuera", async () => {
    pedido.ruta = "/taller-vial/services";
    expect(await nivelTallerVialDe(db, "de-services")).toBe("lectura");
    expect(await tieneAccesoTallerVial(db, "de-services")).toBe(true);
    pedido.ruta = "/api/taller-vial/services";
    expect(await nivelTallerVialDe(db, "de-services")).toBeNull();
    expect(await tieneAccesoTallerVial(db, "de-services")).toBe(false);
  });

  it("un limitado no edita ni administra, tampoco dentro de su sección", async () => {
    for (const ruta of ["/taller-vial/services", "/api/taller-vial/services", undefined]) {
      pedido.ruta = ruta;
      expect(await puedeEditarTallerVial(db, "de-services")).toBe(false);
      expect(await esAdminTallerVial(db, "de-services")).toBe(false);
    }
  });

  it("con el módulo entero la ruta no cambia nada", async () => {
    for (const ruta of ["/api/taller-vial/services", undefined]) {
      pedido.ruta = ruta;
      expect(await nivelTallerVialDe(db, "entero")).toBe("edicion");
      expect(await puedeEditarTallerVial(db, "entero")).toBe(true);
      expect(await esAdminTallerVial(db, "jefe")).toBe(true);
    }
  });
});

it("tieneTallerVialLimitado: sólo quien tiene la fila con secciones", async () => {
  for (const [id, es] of [
    ["de-services", true], ["de-informes", true],
    ["entero", false], ["lector", false], ["jefe", false], ["nadie", false], ["no-existe", false],
  ] as const) {
    expect(await tieneTallerVialLimitado(db, id), id).toBe(es);
  }
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien: con todo fallando
 * el resultado es cerrado por casualidad.
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  it.each(["entero", "de-services", "jefe"])("cierra para «%s» y no crea el cliente admin", async (id) => {
    pedido.ruta = "/taller-vial/services";
    const falla = conFallaEn(tabla);
    expect(await lecturaDeTallerVial(falla, id)).toBeNull();
    expect(await nivelTallerVialDe(falla, id)).toBeNull();
    expect(await puedeEditarTallerVial(falla, id)).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
