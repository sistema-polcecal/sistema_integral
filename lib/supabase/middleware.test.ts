import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * El portón entero, con una base de mentira. Lo que se prueba acá no es
 * ninguna función suelta —ésas están en `porton.test.ts`— sino **el empalme**:
 * qué contesta `updateSession` cuando la lectura del permiso falla una vez,
 * dos, o siempre. Es lo que no se puede probar a mano, porque el fallo real es
 * un 401 suelto que pasó 2 veces en 20.262 lecturas (22/12 y 23/12/2026).
 *
 * De `@supabase/ssr` se reemplaza sólo `createServerClient`: el resto del
 * módulo (las funciones con que `porton.ts` lee las cookies) queda el de verdad.
 */

type Respuesta = { data: unknown; error: unknown };

const guion = {
  /** El access token de la cookie; `null` = `getSession()` no encuentra sesión. */
  token: null as string | null,
  /** Lo que devuelve `getUser()`, que es la sesión verificada. */
  usuario: null as { id: string } | null,
  /** Lo que contesta cada lectura, en orden; la última se repite. */
  respuestas: { usuario_modulos: [] as Respuesta[], usuarios: [] as Respuesta[] },
  lecturas: { usuario_modulos: 0, usuarios: 0 },
  /** De quién se pidió el permiso en cada lectura de `usuario_modulos`, en orden. */
  pedidosDe: [] as string[],
};

vi.mock("@supabase/ssr", async (original) => ({
  ...(await original<typeof import("@supabase/ssr")>()),
  createServerClient: () => ({
    auth: {
      getSession: async () => ({
        data: { session: guion.token ? { access_token: guion.token } : null },
      }),
      getUser: async () => ({ data: { user: guion.usuario } }),
    },
    from(tabla: "usuario_modulos" | "usuarios") {
      const cadena = {
        select: () => cadena,
        eq: (columna: string, valor: string) => {
          if (columna === "usuario_id") guion.pedidosDe.push(valor);
          return cadena;
        },
        maybeSingle: async () => {
          const cola = guion.respuestas[tabla];
          const r = cola[Math.min(guion.lecturas[tabla], cola.length - 1)];
          guion.lecturas[tabla]++;
          return r;
        },
      };
      return cadena;
    },
  }),
}));

import { updateSession } from "./middleware";

const ID = "5a2e49e2-0000-4000-8000-000000000001";
const tokenDe = (sub: string) => `x.${btoa(JSON.stringify({ sub }))}.y`;

const FALLO: Respuesta = { data: null, error: { code: "PGRST301", message: "JWT expired" } };
const SIN_PERMISO: Respuesta = { data: null, error: null };
const ENTERO: Respuesta = { data: { modulo: "mantenimiento", nivel: "escritura", secciones: null }, error: null };
const SOLO_EQUIPOS: Respuesta = {
  data: { modulo: "mantenimiento", nivel: "lectura", secciones: ["equipos"] },
  error: null,
};
const OPERARIO: Respuesta = { data: { rol: "operario" }, error: null };
const ADMIN: Respuesta = { data: { rol: "admin_sistema" }, error: null };

const pedir = (ruta: string) => updateSession(new NextRequest("https://sdg.test" + ruta));
/** `NextResponse.next()` se reconoce por este encabezado: el pedido sigue a la app. */
const pasa = (r: Response) => r.headers.get("x-middleware-next") === "1";
const destino = (r: Response) => new URL(r.headers.get("location") ?? "", "https://sdg.test").pathname;

let avisos: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://prueba.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "clave-de-prueba";
  guion.token = tokenDe(ID);
  guion.usuario = { id: ID };
  guion.respuestas = { usuario_modulos: [ENTERO], usuarios: [OPERARIO] };
  guion.lecturas = { usuario_modulos: 0, usuarios: 0 };
  guion.pedidosDe = [];
  avisos = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  avisos.mockRestore();
});

describe("el portón cuando todo anda", () => {
  it("lee el permiso una sola vez y no avisa de nada", async () => {
    expect(pasa(await pedir("/mantenimiento/ordenes"))).toBe(true);
    expect(guion.lecturas).toEqual({ usuario_modulos: 1, usuarios: 0 });
    expect(avisos).not.toHaveBeenCalled();
  });

  it("una ruta sin módulo no lee ningún permiso", async () => {
    expect(pasa(await pedir("/mi-cuenta"))).toBe(true);
    expect(guion.lecturas).toEqual({ usuario_modulos: 0, usuarios: 0 });
  });

  it("sin sesión manda al login sin leer nada", async () => {
    guion.token = null;
    guion.usuario = null;
    const r = await pedir("/mantenimiento/ordenes");
    expect(r.status).toBe(307);
    expect(destino(r)).toBe("/login");
    expect(guion.lecturas.usuario_modulos).toBe(0);
  });
});

describe("el portón cuando la lectura del permiso falla", () => {
  it("un fallo suelto no saca a nadie de la pantalla: se lee de nuevo y pasa", async () => {
    guion.respuestas.usuario_modulos = [FALLO, ENTERO];
    expect(pasa(await pedir("/mantenimiento/ordenes"))).toBe(true);
    expect(guion.lecturas.usuario_modulos).toBe(2);
  });

  it("dos fallos seguidos tampoco: la lectura de respaldo se reintenta una vez", async () => {
    guion.respuestas.usuario_modulos = [FALLO, FALLO, ENTERO];
    expect(pasa(await pedir("/mantenimiento/ordenes"))).toBe(true);
    expect(guion.lecturas.usuario_modulos).toBe(3);
  });

  it("sin lectura adelantada, la única que hay también se reintenta", async () => {
    // `getSession()` no dio token, así que no se adelantó nada; `getUser()` sí verificó.
    guion.token = null;
    guion.respuestas.usuario_modulos = [FALLO, ENTERO];
    expect(pasa(await pedir("/mantenimiento/ordenes"))).toBe(true);
    expect(guion.lecturas.usuario_modulos).toBe(2);
  });

  it("si la base no contesta nunca, una página vuelve al inicio: el fallo no abre", async () => {
    guion.respuestas.usuario_modulos = [FALLO];
    const r = await pedir("/mantenimiento/ordenes");
    expect(r.status).toBe(307);
    expect(destino(r)).toBe("/");
    expect(guion.lecturas.usuario_modulos).toBe(3);
  });

  it("y una API contesta 503, no 200", async () => {
    guion.respuestas.usuario_modulos = [FALLO];
    const r = await pedir("/api/mantenimiento/ordenes");
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "No se pudo comprobar el permiso" });
  });

  it("el reintento decide con el permiso de verdad: un limitado no pasa por haber fallado antes", async () => {
    guion.respuestas.usuario_modulos = [FALLO, FALLO, SOLO_EQUIPOS];
    const r = await pedir("/mantenimiento/ordenes");
    expect(r.status).toBe(307);
    expect(destino(r)).toBe("/mantenimiento/equipos");
  });

  it("que no haya permiso no es un fallo: no se lee dos veces", async () => {
    guion.respuestas.usuario_modulos = [SIN_PERMISO];
    expect(pasa(await pedir("/mantenimiento/ordenes"))).toBe(true);
    expect(guion.lecturas.usuario_modulos).toBe(1);
  });

  it("deja dicho en el registro qué contestó la base, sin el id de nadie", async () => {
    guion.respuestas.usuario_modulos = [FALLO, ENTERO];
    await pedir("/mantenimiento/ordenes");
    expect(avisos).toHaveBeenCalledTimes(1);
    const texto = avisos.mock.calls[0].join(" ");
    expect(texto).toContain("PGRST301: JWT expired");
    expect(texto).toContain("mantenimiento");
    expect(texto).not.toContain(ID);
  });
});

describe("el portón cuando el token dice una persona y la sesión es de otra", () => {
  const OTRO = "99999999-0000-4000-8000-000000000002";

  it("no usa el permiso que leyó por adelantado: decide con el del id verificado", async () => {
    guion.token = tokenDe(OTRO);
    // La primera lectura es la adelantada (la del otro, con el módulo entero);
    // la segunda es la de quien de verdad tiene la sesión, que está limitado.
    guion.respuestas.usuario_modulos = [ENTERO, SOLO_EQUIPOS];
    const r = await pedir("/mantenimiento/ordenes");
    expect(guion.pedidosDe).toEqual([OTRO, ID]);
    expect(r.status).toBe(307);
    expect(destino(r)).toBe("/mantenimiento/equipos");
  });

  it("y el reintento también pregunta por el id verificado", async () => {
    guion.token = tokenDe(OTRO);
    guion.respuestas.usuario_modulos = [ENTERO, FALLO, SOLO_EQUIPOS];
    const r = await pedir("/mantenimiento/ordenes");
    expect(guion.pedidosDe).toEqual([OTRO, ID, ID]);
    expect(destino(r)).toBe("/mantenimiento/equipos");
  });
});

describe("el portón cuando falla la lectura del rol (permiso limitado)", () => {
  beforeEach(() => {
    guion.respuestas.usuario_modulos = [SOLO_EQUIPOS];
  });

  it("un fallo suelto se reintenta y la sección propia pasa", async () => {
    guion.respuestas.usuarios = [FALLO, OPERARIO];
    expect(pasa(await pedir("/mantenimiento/equipos"))).toBe(true);
    expect(guion.lecturas.usuarios).toBe(2);
  });

  it("tras el reintento, fuera de la sección se lo lleva a la suya y no al inicio", async () => {
    guion.respuestas.usuarios = [FALLO, OPERARIO];
    const r = await pedir("/mantenimiento/ordenes");
    expect(r.status).toBe(307);
    expect(destino(r)).toBe("/mantenimiento/equipos");
  });

  it("tras el reintento, un administrador pasa aunque tenga la fila limitada", async () => {
    guion.respuestas.usuarios = [FALLO, ADMIN];
    expect(pasa(await pedir("/mantenimiento/ordenes"))).toBe(true);
  });

  it("si falla las dos veces no se decide a ciegas: vuelve al inicio", async () => {
    guion.respuestas.usuarios = [FALLO];
    const r = await pedir("/mantenimiento/equipos");
    expect(r.status).toBe(307);
    expect(destino(r)).toBe("/");
    expect(guion.lecturas.usuarios).toBe(2);
  });

  it("con el módulo entero el rol ni se lee", async () => {
    guion.respuestas.usuario_modulos = [ENTERO];
    await pedir("/mantenimiento/ordenes");
    expect(guion.lecturas.usuarios).toBe(0);
  });
});
