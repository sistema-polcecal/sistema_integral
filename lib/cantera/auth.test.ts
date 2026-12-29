import { describe, it, expect, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * El permiso de Cantera limitado a secciones.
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
  esAdminCantera,
  lecturaDeCantera,
  nivelCanteraDe,
  permisosCanteraDe,
  puedeConciliarCantera,
  puedeEditarCantera,
  tieneAccesoCantera,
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
  id: `g-${usuario_id}`, usuario_id, modulo: "cantera", nivel, secciones,
});

beforeEach(() => {
  pedido.ruta = undefined;
  createAdminClient.mockReset().mockReturnValue(admin);
  base.reiniciar({
    usuarios: [
      { id: "entero", rol: "encargado" },
      { id: "lector", rol: "operario" },
      { id: "limitado", rol: "operario" },
      { id: "de-destape", rol: "operario" },
      { id: "nadie", rol: "operario" },
      { id: "jefe", rol: "admin_sistema" },
    ],
    usuario_modulos: [
      grant("entero", null, "edicion"),
      grant("lector", null),
      grant("limitado", ["registros", "acarreo"]),
      grant("de-destape", ["destape"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["registros", "acarreo"]),
    ],
    // `limitado` está a propósito: la lista no le alcanza para conciliar.
    cantera_finanzas: ["lector", "limitado", "nadie"].map((usuario_id) => ({ usuario_id })),
  });
});

describe("lecturaDeCantera", () => {
  it("con el módulo entero lee con el mismo cliente que recibió y conserva sus permisos", async () => {
    pedido.ruta = "/cantera/registros";
    for (const id of ["entero", "lector", "jefe"]) {
      const r = await lecturaDeCantera(db, id);
      expect(r?.db, id).toBe(db);
      expect(r, id).toEqual({ ...(await permisosCanteraDe(db, id)), db, limitado: false });
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("con el módulo entero, finanzas sigue saliendo de la lista", async () => {
    pedido.ruta = "/cantera/registros";
    expect((await lecturaDeCantera(db, "lector"))?.puedeFacturar).toBe(true);
    expect((await lecturaDeCantera(db, "entero"))?.puedeFacturar).toBe(false);
    // Ni admin_sistema concilia sin estar en la lista.
    expect((await lecturaDeCantera(db, "jefe"))?.puedeFacturar).toBe(false);
  });

  it("limitado, dentro de su sección: el cliente admin, lectura y nada más", async () => {
    for (const ruta of ["/cantera/registros", "/cantera/voladuras/V01D626", "/cantera/bochones/B01D626", "/cantera/acarreo"]) {
      pedido.ruta = ruta;
      const r = await lecturaDeCantera(db, "limitado");
      expect(r?.db, ruta).toBe(admin);
      expect(r, ruta).toMatchObject({
        limitado: true, tieneAcceso: true, nivel: "lectura",
        puedeEditar: false, esAdmin: false,
        // Está en `cantera_finanzas`, y aun así no concilia.
        puedeFacturar: false,
      });
    }
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    for (const ruta of [
      "/cantera/destape", "/cantera/informes", "/cantera", "/cantera/insumos",
      "/cantera/voladuras/nueva", "/cantera/bochones/nuevo", "/cantera/acarreo/cargar",
      "/api/cantera/acarreo/sync", undefined,
    ]) {
      pedido.ruta = ruta;
      expect(await lecturaDeCantera(db, "limitado"), ruta).toBeNull();
    }
    pedido.ruta = "/cantera/registros";
    expect(await lecturaDeCantera(db, "de-destape")).toBeNull();
    pedido.ruta = "/cantera/destape/cargar";
    expect(await lecturaDeCantera(db, "de-destape")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = "/cantera/registros";
    expect(await lecturaDeCantera(db, "nadie")).toBeNull();
    expect(await lecturaDeCantera(db, "no-existe")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("los niveles, según la ruta", () => {
  it("un limitado ve su sección y nada afuera", async () => {
    pedido.ruta = "/cantera/acarreo";
    expect(await nivelCanteraDe(db, "limitado")).toBe("lectura");
    expect(await tieneAccesoCantera(db, "limitado")).toBe(true);
    pedido.ruta = "/cantera/cubicacion";
    expect(await nivelCanteraDe(db, "limitado")).toBeNull();
    expect(await tieneAccesoCantera(db, "limitado")).toBe(false);
  });

  it("un limitado no edita ni administra, tampoco dentro de su sección", async () => {
    for (const ruta of ["/cantera/registros", "/cantera/acarreo", undefined]) {
      pedido.ruta = ruta;
      expect(await puedeEditarCantera(db, "limitado")).toBe(false);
      expect(await esAdminCantera(db, "limitado")).toBe(false);
    }
  });

  it("un limitado no relee la planilla ni crea el documento: las rutas le contestan 403", async () => {
    for (const ruta of ["/api/cantera/acarreo/sync", "/api/cantera/informes/docs"]) {
      pedido.ruta = ruta;
      expect(await tieneAccesoCantera(db, "limitado")).toBe(false);
      expect(await tieneAccesoCantera(db, "lector")).toBe(true);
    }
  });

  it("con el módulo entero la ruta no cambia nada", async () => {
    for (const ruta of ["/api/cantera/voladuras", undefined]) {
      pedido.ruta = ruta;
      expect(await nivelCanteraDe(db, "entero")).toBe("edicion");
      expect(await puedeEditarCantera(db, "entero")).toBe(true);
    }
  });
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien: con todo fallando
 * el resultado es cerrado por casualidad.
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  it.each(["entero", "limitado", "jefe"])("cierra para «%s» y no crea el cliente admin", async (id) => {
    pedido.ruta = "/cantera/registros";
    const falla = conFallaEn(tabla);
    expect(await lecturaDeCantera(falla, id)).toBeNull();
    expect(await nivelCanteraDe(falla, id)).toBeNull();
    expect(await puedeEditarCantera(falla, id)).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

it("si falla la lista de finanzas, se ve la pantalla y no se concilia", async () => {
  pedido.ruta = "/cantera/registros";
  const r = await lecturaDeCantera(conFallaEn("cantera_finanzas"), "lector");
  expect(r?.nivel).toBe("lectura");
  expect(r?.puedeFacturar).toBe(false);
});

describe("puedeConciliarCantera", () => {
  it("la lista alcanza, también sin tener Cantera", async () => {
    for (const id of ["lector", "nadie"]) expect(await puedeConciliarCantera(db, id), id).toBe(true);
    expect(await puedeConciliarCantera(db, "entero")).toBe(false);
  });

  it("un limitado que está en la lista no concilia, tampoco desde su sección", async () => {
    pedido.ruta = "/cantera/registros";
    expect(await puedeConciliarCantera(db, "limitado")).toBe(false);
  });

  it("si no se pudo leer el permiso, no", async () => {
    for (const tabla of ["usuarios", "usuario_modulos", "cantera_finanzas"]) {
      expect(await puedeConciliarCantera(conFallaEn(tabla), "lector"), tabla).toBe(false);
    }
  });
});
