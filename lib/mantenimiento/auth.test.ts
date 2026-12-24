import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SECCIONES } from "@/lib/core/access";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";
import type { UsuarioModulo } from "@/lib/core/types";

/**
 * El permiso de Mantenimiento limitado a secciones.
 *
 * Lo que está en juego es con qué cliente se lee: el admin saltea RLS, así que
 * elegirlo de más abre las 30 tablas del módulo sin que nada lo muestre.
 */

const pedido = vi.hoisted(() => ({ ruta: undefined as string | undefined }));
const admin = vi.hoisted(() => ({ soy: "el admin" }));
const createAdminClient = vi.hoisted(() => vi.fn());

vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => pedido.ruta }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient }));

const {
  mantenimientoLimitado,
  esMantenimientoLimitado,
  tieneMantenimientoEntero,
  nivelMantenimientoDe,
  lecturaDeMantenimiento,
  usuariosConAccesoMantenimiento,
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
  id: `g-${usuario_id}`, usuario_id, modulo: "mantenimiento", nivel, secciones,
});

const seccionesDeVerdad = SECCIONES.mantenimiento;

beforeEach(() => {
  // Un catálogo propio: el de verdad llega con otra tarea y puede cambiar.
  SECCIONES.mantenimiento = [
    { clave: "mtbf", label: "MTBF", paginas: ["/mantenimiento/mtbf"], apis: ["/api/mantenimiento/mtbf"] },
  ];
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
      grant("limitado", ["mtbf"]),
      // Un admin del sistema no se limita aunque alguien le deje la fila puesta.
      grant("jefe", ["mtbf"]),
    ],
  });
});

afterEach(() => {
  if (seccionesDeVerdad) SECCIONES.mantenimiento = seccionesDeVerdad;
  else delete SECCIONES.mantenimiento;
});

describe("mantenimientoLimitado", () => {
  const g = (secciones: string[] | null) => grant("ana", secciones) as UsuarioModulo;

  it("lo decide el grant de Mantenimiento, sin mirar la ruta", () => {
    expect(mantenimientoLimitado("operario", [g(["mtbf"])])).toBe(true);
    expect(mantenimientoLimitado("operario", [g(null)])).toBe(false);
    expect(mantenimientoLimitado("operario", [])).toBe(false);
    expect(mantenimientoLimitado("operario", [{ ...g(["mtbf"]), modulo: "compras" }])).toBe(false);
  });

  it("admin_sistema nunca está limitado", () => {
    expect(mantenimientoLimitado("admin_sistema", [g(["mtbf"])])).toBe(false);
  });
});

describe("lecturaDeMantenimiento", () => {
  it("con el módulo entero lee con el mismo cliente que recibió", async () => {
    pedido.ruta = "/mantenimiento/mtbf";
    const r = await lecturaDeMantenimiento(db, "entero");
    expect(r?.db).toBe(db);
    expect(r?.limitado).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("limitado, en una página o una API de su sección: el cliente admin", async () => {
    for (const ruta of ["/mantenimiento/mtbf", "/api/mantenimiento/mtbf"]) {
      pedido.ruta = ruta;
      const r = await lecturaDeMantenimiento(db, "limitado");
      expect(r?.db).toBe(admin);
      expect(r?.limitado).toBe(true);
    }
  });

  it("limitado, fuera de su sección o sin ruta: nada, ni se crea el admin", async () => {
    for (const ruta of ["/mantenimiento/costos", "/mantenimiento", "/api/mensajes", undefined]) {
      pedido.ruta = ruta;
      expect(await lecturaDeMantenimiento(db, "limitado")).toBeNull();
    }
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("sin permiso, o sin usuario, nada", async () => {
    pedido.ruta = "/mantenimiento/mtbf";
    expect(await lecturaDeMantenimiento(db, "nadie")).toBeNull();
    expect(await lecturaDeMantenimiento(db, "no-existe")).toBeNull();
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("admin_sistema lee con su sesión y no está limitado", async () => {
    pedido.ruta = "/mantenimiento/mtbf";
    const r = await lecturaDeMantenimiento(db, "jefe");
    expect(r?.db).toBe(db);
    expect(r?.limitado).toBe(false);
  });
});

describe("nivelMantenimientoDe", () => {
  it("un limitado tiene lectura en su sección y nada afuera", async () => {
    pedido.ruta = "/mantenimiento/mtbf";
    expect(await nivelMantenimientoDe(db, "limitado")).toBe("lectura");
    pedido.ruta = "/mantenimiento/costos";
    expect(await nivelMantenimientoDe(db, "limitado")).toBeNull();
  });

  // `lib/mensajes` pregunta por OTRAS personas y la ruta es la de quien pide.
  it("preguntado desde una ruta de otro lado, un limitado da null", async () => {
    pedido.ruta = "/api/mensajes";
    expect(await nivelMantenimientoDe(db, "limitado")).toBeNull();
    expect(await nivelMantenimientoDe(db, "entero")).toBe("edicion");
  });
});

describe("esMantenimientoLimitado y tieneMantenimientoEntero", () => {
  it("no dependen de la ruta", async () => {
    pedido.ruta = "/mantenimiento/mtbf";
    expect(await esMantenimientoLimitado(db, "limitado")).toBe(true);
    expect(await tieneMantenimientoEntero(db, "limitado")).toBe(false);
    expect(await esMantenimientoLimitado(db, "entero")).toBe(false);
    expect(await tieneMantenimientoEntero(db, "entero")).toBe(true);
    expect(await esMantenimientoLimitado(db, "jefe")).toBe(false);
    expect(await tieneMantenimientoEntero(db, "jefe")).toBe(true);
  });

  it("sin permiso no es limitado ni lo tiene entero", async () => {
    expect(await esMantenimientoLimitado(db, "nadie")).toBe(false);
    expect(await tieneMantenimientoEntero(db, "nadie")).toBe(false);
  });
});

/*
 * Falla **una** de las dos lecturas y la otra contesta bien. Con todo fallando
 * el rol tampoco llega y el resultado es cerrado por casualidad: el caso que
 * importa es el del rol leído y los grants perdidos, que se ven como «sin
 * limitar».
 */
describe.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s", (tabla) => {
  beforeEach(() => { pedido.ruta = "/mantenimiento/mtbf"; });

  it.each(["entero", "limitado"])("cierra todo para «%s» y no crea el cliente admin", async (id) => {
    const falla = conFallaEn(tabla);
    expect(await lecturaDeMantenimiento(falla, id)).toBeNull();
    expect(await nivelMantenimientoDe(falla, id)).toBeNull();
    expect(await esMantenimientoLimitado(falla, id)).toBe(true);
    expect(await tieneMantenimientoEntero(falla, id)).toBe(false);
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("usuariosConAccesoMantenimiento", () => {
  it("un limitado no es asignable; un admin del sistema sí, aunque su grant lo esté", async () => {
    const persona = (id: string, rol: string) => ({ id, nombre: id, apellido: "P", rol, activo: true });
    // El de mentira no resuelve un embed sin alias, así que la fila lo trae
    // puesto con el nombre que le da el select.
    const conUsuario = (g: object, u: object) => ({ ...g, "usuarios(id, nombre, apellido, rol, activo)": u });
    base.reiniciar({
      usuarios: [persona("jefe", "admin_sistema")],
      usuario_modulos: [
        conUsuario(grant("entero", null), persona("entero", "encargado")),
        conUsuario(grant("limitado", ["mtbf"]), persona("limitado", "operario")),
        conUsuario(grant("jefe", ["mtbf"]), persona("jefe", "admin_sistema")),
      ],
    });
    // Y acá se le devuelve la clave con la que PostgREST contesta.
    const cliente = {
      from: (t: string) => {
        const q = base.admin.from(t) as { then: (ok: (r: unknown) => unknown) => unknown };
        if (t !== "usuario_modulos") return q;
        const then = q.then.bind(q);
        q.then = (ok) =>
          then((r) => {
            const { data } = r as { data: Record<string, unknown>[] };
            return ok({ data: data.map((f) => ({ usuarios: Object.values(f)[0] })), error: null });
          });
        return q;
      },
    } as unknown as SupabaseClient;

    const ids = (await usuariosConAccesoMantenimiento(cliente)).map((u) => u.id);
    expect(ids).toEqual(["entero", "jefe"]);
  });
});
