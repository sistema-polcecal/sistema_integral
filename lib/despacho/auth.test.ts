import { describe, it, expect, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * El permiso de Despacho limitado a secciones.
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
  esAdminDespacho,
  lecturaDeDespacho,
  nivelDespachoDe,
  puedeEditarDespacho,
  tieneAccesoDespacho,
  tieneDespachoEntero,
} = await import("./auth");

const base = supabaseDeMentira();
const db = base.admin as unknown as SupabaseClient;

const RECEPCION = "/api/despacho/recepciones/3f0c2a4e-1111-4222-8333-444455556666";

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
  id: `g-${usuario_id}`, usuario_id, modulo: "despacho", nivel, secciones,
});

beforeEach(() => {
  pedido.ruta = undefined;
  createAdminClient.mockReset().mockReturnValue(admin);
  base.reiniciar({
    usuarios: [
      { id: "entero", rol: "encargado" },
      { id: "lector", rol: "operario" },
      { id: "limitado", rol: "operario" },
      { id: "de-ordenes", rol: "operario" },
      { id: "nadie", rol: "operario" },
      { id: "jefe", rol: "admin_sistema" },
    ],
    usuario_modulos: [
      grant("entero", null, "edicion"),
      grant("lector", null),
      grant("limitado", ["movimientos", "recepciones"]),
      grant("de-ordenes", ["ordenes"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["movimientos", "recepciones"]),
    ],
  });
});

describe("lecturaDeDespacho", () => {
  it("con el módulo entero lee con el mismo cliente que recibió y conserva su nivel", async () => {
    pedido.ruta = "/despacho/ordenes";
    const r = await lecturaDeDespacho(db, "entero");
    expect(r?.db).toBe(db);
    expect(r?.nivel).toBe("edicion");
    expect(r?.limitado).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("admin_sistema lee con su sesión", async () => {
    pedido.ruta = "/despacho/ordenes";
    const r = await lecturaDeDespacho(db, "jefe");
    expect(r?.db).toBe(db);
    expect(r?.nivel).toBe("admin");
    expect(r?.limitado).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("limitado, dentro de su sección: el cliente admin y nivel lectura", async () => {
    for (const ruta of ["/despacho/movimientos", "/despacho/recepciones"]) {
      pedido.ruta = ruta;
      const r = await lecturaDeDespacho(db, "limitado");
      expect(r?.db).toBe(admin);
      expect(r?.nivel).toBe("lectura");
      expect(r?.limitado).toBe(true);
    }
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    for (const ruta of ["/despacho/ordenes", "/despacho/recepciones/proveedores", "/despacho", "/api/despacho/remitos", undefined]) {
      pedido.ruta = ruta;
      expect(await lecturaDeDespacho(db, "limitado")).toBeNull();
    }
    pedido.ruta = "/despacho/movimientos";
    expect(await lecturaDeDespacho(db, "de-ordenes")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = "/despacho/movimientos";
    expect(await lecturaDeDespacho(db, "nadie")).toBeNull();
    expect(await lecturaDeDespacho(db, "no-existe")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("los niveles, según la ruta", () => {
  it("un limitado ve su sección y nada afuera", async () => {
    pedido.ruta = "/despacho/movimientos";
    expect(await nivelDespachoDe(db, "limitado")).toBe("lectura");
    expect(await tieneAccesoDespacho(db, "limitado")).toBe(true);
    pedido.ruta = "/despacho/ordenes";
    expect(await nivelDespachoDe(db, "limitado")).toBeNull();
    expect(await tieneAccesoDespacho(db, "limitado")).toBe(false);
  });

  it("un limitado no edita ni administra, tampoco dentro de su sección", async () => {
    for (const ruta of ["/despacho/recepciones", RECEPCION, undefined]) {
      pedido.ruta = ruta;
      expect(await puedeEditarDespacho(db, "limitado")).toBe(false);
      expect(await esAdminDespacho(db, "limitado")).toBe(false);
    }
  });

  it("el recibo de entrega: con la sección de recepciones sí, con otra no", async () => {
    pedido.ruta = `${RECEPCION}/remito`;
    expect(await tieneAccesoDespacho(db, "lector")).toBe(true);
    expect(await tieneAccesoDespacho(db, "limitado")).toBe(true);
    expect(await tieneAccesoDespacho(db, "de-ordenes")).toBe(false);
  });

  it("la orden de compra: la baja la Lectura entera, ningún limitado", async () => {
    pedido.ruta = `${RECEPCION}/pdf`;
    for (const id of ["entero", "lector", "jefe"]) expect(await tieneDespachoEntero(db, id), id).toBe(true);
    for (const id of ["limitado", "de-ordenes", "nadie", "no-existe"]) {
      expect(await tieneDespachoEntero(db, id), id).toBe(false);
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("con el módulo entero la ruta no cambia nada", async () => {
    for (const ruta of ["/api/despacho/remitos", undefined]) {
      pedido.ruta = ruta;
      expect(await nivelDespachoDe(db, "entero")).toBe("edicion");
      expect(await puedeEditarDespacho(db, "entero")).toBe(true);
    }
  });
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien: con todo fallando
 * el resultado es cerrado por casualidad.
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  it.each(["entero", "limitado", "jefe"])("cierra para «%s» y no crea el cliente admin", async (id) => {
    pedido.ruta = "/despacho/movimientos";
    const falla = conFallaEn(tabla);
    expect(await lecturaDeDespacho(falla, id)).toBeNull();
    expect(await nivelDespachoDe(falla, id)).toBeNull();
    expect(await tieneDespachoEntero(falla, id)).toBe(false);
    expect(await puedeEditarDespacho(falla, id)).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
