import { describe, it, expect, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * El permiso de Producción limitado a secciones.
 *
 * Lo que está en juego es con qué cliente se lee: el admin saltea RLS, así que
 * elegirlo de más abre los partes enteros sin que nada lo muestre.
 */

const pedido = vi.hoisted(() => ({ ruta: undefined as string | undefined }));
const admin = vi.hoisted(() => ({ soy: "el admin" }));
const createAdminClient = vi.hoisted(() => vi.fn());

vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => pedido.ruta }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const {
  esAdminProduccion,
  lecturaDeProduccion,
  nivelProduccionDe,
  puedeEditarProduccion,
  tieneAccesoProduccion,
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
  id: `g-${usuario_id}`, usuario_id, modulo: "produccion", nivel, secciones,
});

beforeEach(() => {
  pedido.ruta = undefined;
  createAdminClient.mockReset().mockReturnValue(admin);
  base.reiniciar({
    usuarios: [
      { id: "entero", rol: "encargado" },
      { id: "limitado", rol: "operario" },
      { id: "nadie", rol: "operario" },
      { id: "jefe", rol: "admin_sistema" },
    ],
    usuario_modulos: [
      grant("entero", null, "edicion"),
      grant("limitado", ["dia"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["dia"]),
    ],
  });
});

describe("lecturaDeProduccion", () => {
  it("con el módulo entero lee con el mismo cliente que recibió y conserva su nivel", async () => {
    pedido.ruta = "/produccion/resumenes";
    const r = await lecturaDeProduccion(db, "entero");
    expect(r?.db).toBe(db);
    expect(r?.nivel).toBe("edicion");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("admin_sistema lee con su sesión", async () => {
    pedido.ruta = "/produccion/resumenes";
    const r = await lecturaDeProduccion(db, "jefe");
    expect(r?.db).toBe(db);
    expect(r?.nivel).toBe("admin");
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("limitado, dentro de su sección: el cliente admin y nivel lectura", async () => {
    for (const ruta of ["/produccion/dia", "/produccion/parte/2026-12-24/manana"]) {
      pedido.ruta = ruta;
      const r = await lecturaDeProduccion(db, "limitado");
      expect(r?.db).toBe(admin);
      expect(r?.nivel).toBe("lectura");
    }
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    for (const ruta of ["/produccion/resumenes", "/produccion", "/turnos-semanales", undefined]) {
      pedido.ruta = ruta;
      expect(await lecturaDeProduccion(db, "limitado")).toBeNull();
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = "/produccion/dia";
    expect(await lecturaDeProduccion(db, "nadie")).toBeNull();
    expect(await lecturaDeProduccion(db, "no-existe")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("los niveles, según la ruta", () => {
  it("un limitado ve su sección y nada afuera", async () => {
    pedido.ruta = "/produccion/dia";
    expect(await nivelProduccionDe(db, "limitado")).toBe("lectura");
    expect(await tieneAccesoProduccion(db, "limitado")).toBe(true);
    pedido.ruta = "/produccion/molinos";
    expect(await nivelProduccionDe(db, "limitado")).toBeNull();
    expect(await tieneAccesoProduccion(db, "limitado")).toBe(false);
  });

  it("un limitado no edita ni administra, tampoco dentro de su sección", async () => {
    for (const ruta of ["/produccion/dia", "/api/produccion/partes", undefined]) {
      pedido.ruta = ruta;
      expect(await puedeEditarProduccion(db, "limitado")).toBe(false);
      expect(await esAdminProduccion(db, "limitado")).toBe(false);
    }
  });

  it("con el módulo entero la ruta no cambia nada", async () => {
    for (const ruta of ["/api/produccion/partes", undefined]) {
      pedido.ruta = ruta;
      expect(await nivelProduccionDe(db, "entero")).toBe("edicion");
      expect(await puedeEditarProduccion(db, "entero")).toBe(true);
    }
  });
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien: con todo fallando
 * el resultado es cerrado por casualidad.
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  it.each(["entero", "limitado", "jefe"])("cierra para «%s» y no crea el cliente admin", async (id) => {
    pedido.ruta = "/produccion/dia";
    const falla = conFallaEn(tabla);
    expect(await lecturaDeProduccion(falla, id)).toBeNull();
    expect(await nivelProduccionDe(falla, id)).toBeNull();
    expect(await puedeEditarProduccion(falla, id)).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
