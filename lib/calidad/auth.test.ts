import { describe, it, expect, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * El permiso de Calidad limitado a secciones.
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
  esAdminCalidad,
  lecturaDeCalidad,
  nivelCalidadDe,
  puedeEditarCalidad,
  tieneAccesoCalidad,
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
  id: `g-${usuario_id}`, usuario_id, modulo: "calidad", nivel, secciones,
});

beforeEach(() => {
  pedido.ruta = undefined;
  createAdminClient.mockReset().mockReturnValue(admin);
  base.reiniciar({
    usuarios: [
      { id: "entero", rol: "encargado" },
      { id: "lector", rol: "operario" },
      { id: "limitado", rol: "operario" },
      { id: "nadie", rol: "operario" },
      { id: "jefe", rol: "admin_sistema" },
    ],
    usuario_modulos: [
      grant("entero", null, "edicion"),
      grant("lector", null),
      grant("limitado", ["envases", "ensayos"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["envases", "ensayos"]),
    ],
  });
});

describe("lecturaDeCalidad", () => {
  it("con el módulo entero lee con el mismo cliente que recibió y conserva su nivel", async () => {
    pedido.ruta = "/calidad/historico";
    const r = await lecturaDeCalidad(db, "entero");
    expect(r?.db).toBe(db);
    expect(r?.nivel).toBe("edicion");
    expect(r?.limitado).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("admin_sistema lee con su sesión", async () => {
    pedido.ruta = "/calidad/historico";
    const r = await lecturaDeCalidad(db, "jefe");
    expect(r?.db).toBe(db);
    expect(r?.nivel).toBe("admin");
    expect(r?.limitado).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("limitado, dentro de su sección: el cliente admin y nivel lectura", async () => {
    for (const ruta of ["/calidad/envases", "/calidad/ensayos/3f0c2a4e-1111-4222-8333-444455556666"]) {
      pedido.ruta = ruta;
      const r = await lecturaDeCalidad(db, "limitado");
      expect(r?.db).toBe(admin);
      expect(r?.nivel).toBe("lectura");
      expect(r?.limitado).toBe(true);
    }
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    for (const ruta of ["/calidad/envases/movimientos", "/calidad/ensayos/curva", "/calidad", "/api/calidad/envases/sync", undefined]) {
      pedido.ruta = ruta;
      expect(await lecturaDeCalidad(db, "limitado")).toBeNull();
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = "/calidad/envases";
    expect(await lecturaDeCalidad(db, "nadie")).toBeNull();
    expect(await lecturaDeCalidad(db, "no-existe")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("los niveles, según la ruta", () => {
  it("un limitado ve su sección y nada afuera", async () => {
    pedido.ruta = "/calidad/envases";
    expect(await nivelCalidadDe(db, "limitado")).toBe("lectura");
    expect(await tieneAccesoCalidad(db, "limitado")).toBe(true);
    pedido.ruta = "/calidad/envases/movimientos";
    expect(await nivelCalidadDe(db, "limitado")).toBeNull();
    expect(await tieneAccesoCalidad(db, "limitado")).toBe(false);
  });

  it("un limitado no edita ni administra, tampoco dentro de su sección", async () => {
    for (const ruta of ["/calidad/envases", "/api/calidad/envases/sync", undefined]) {
      pedido.ruta = ruta;
      expect(await puedeEditarCalidad(db, "limitado")).toBe(false);
      expect(await esAdminCalidad(db, "limitado")).toBe(false);
    }
  });

  it("la sincronización de envases: la dispara la Lectura entera, no un limitado", async () => {
    pedido.ruta = "/api/calidad/envases/sync";
    expect(await tieneAccesoCalidad(db, "lector")).toBe(true);
    expect(await puedeEditarCalidad(db, "lector")).toBe(false);
    expect(await tieneAccesoCalidad(db, "limitado")).toBe(false);
  });

  it("con el módulo entero la ruta no cambia nada", async () => {
    for (const ruta of ["/api/calidad/envases/sync", undefined]) {
      pedido.ruta = ruta;
      expect(await nivelCalidadDe(db, "entero")).toBe("edicion");
      expect(await puedeEditarCalidad(db, "entero")).toBe(true);
    }
  });
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien: con todo fallando
 * el resultado es cerrado por casualidad.
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  it.each(["entero", "limitado", "jefe"])("cierra para «%s» y no crea el cliente admin", async (id) => {
    pedido.ruta = "/calidad/envases";
    const falla = conFallaEn(tabla);
    expect(await lecturaDeCalidad(falla, id)).toBeNull();
    expect(await nivelCalidadDe(falla, id)).toBeNull();
    expect(await puedeEditarCalidad(falla, id)).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
