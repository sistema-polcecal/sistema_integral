import { describe, it, expect, vi, beforeEach } from "vitest";
import { supabaseDeMentira } from "./supabaseDeMentira";

/**
 * LAS TRES PUERTAS QUE DEJAN A ALGUIEN ACTIVO EN EL PADRÓN.
 *
 * Esto es un test de ruta, que en este repo son cuatro y cada uno dice por qué
 * existe. El de acá es el cableado: la regla —«si Google no reconoce la
 * casilla, no se crea»— vive en `comprobarElBuzon` y se prueba sola en
 * `buzonDelWorkspace.test.ts`. Lo que no se puede sacar a `lib/` es **que las
 * tres puertas le hagan caso**, y sobre todo el `PUT`:
 *
 * > El `PUT` es el que se escapa, y por un motivo concreto: es el único donde
 * > el email **no se escribe** sino que ya estaba. Una validación colgada del
 * > cuerpo del request no lo ve, porque el cuerpo no trae `email` — así que lo
 * > que la dispara es **el estado resultante** y no lo que vino en el request.
 *
 * No es una plantilla: la vara para el próximo test de ruta sigue siendo que
 * la regla no se pueda sacar a `lib/`, no que probarla ahí sea incómodo.
 */

const base = supabaseDeMentira();
const adminAuth = {
  createUser: vi.fn(),
  deleteUser: vi.fn(),
};

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/core/route-utils", () => ({ es_admin_check: vi.fn() }));
vi.mock("@/lib/remises/route-utils", () => ({ es_admin_check: vi.fn() }));
vi.mock("@/lib/core/auth-links", () => ({
  generarLinkAcceso: vi.fn(),
  intentarEnviarCorreo: vi.fn(),
  urlBase: () => "https://www.polcecalpolysan.app",
}));
vi.mock("./google", async (original) => ({
  ...(await original<typeof import("./google")>()),
  obtenerToken: vi.fn(),
  hayCredencialesGoogle: () => true,
}));

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { es_admin_check } from "@/lib/core/route-utils";
import { es_admin_check as es_admin_remises } from "@/lib/remises/route-utils";
import { generarLinkAcceso, intentarEnviarCorreo } from "@/lib/core/auth-links";
import { obtenerToken } from "./google";

import { POST as crearUsuario } from "@/app/api/administracion/usuarios/route";
import { PUT as editarUsuario } from "@/app/api/administracion/usuarios/[id]/route";
import { POST as crearCuentaDeChofer } from "@/app/api/remises/empleados/[id]/cuenta/route";

const TEXTO_SIN_BUZON =
  'Google OAuth: {"error":"invalid_grant","error_description":"Invalid email or User ID"}';
const MALA = "prueba.compras@polcecal.com";

const pedido = (cuerpo: unknown) =>
  new Request("https://www.polcecalpolysan.app/api/administracion/usuarios", {
    method: "POST",
    body: JSON.stringify(cuerpo),
    headers: { "Content-Type": "application/json" },
  });

const conId = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.mocked(createClient).mockResolvedValue({
    ...base.admin,
    auth: { resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }) },
  } as never);
  vi.mocked(createAdminClient).mockReturnValue({ ...base.admin, auth: { admin: adminAuth } } as never);
  vi.mocked(es_admin_check).mockResolvedValue(null as never);
  vi.mocked(es_admin_remises).mockResolvedValue(null as never);
  vi.mocked(generarLinkAcceso).mockResolvedValue({ link: "https://x", error: null } as never);
  vi.mocked(intentarEnviarCorreo).mockResolvedValue(null as never);
  adminAuth.createUser.mockReset().mockResolvedValue({ data: { user: { id: "nuevo" } }, error: null });
  adminAuth.deleteUser.mockResolvedValue({ error: null });
  vi.mocked(obtenerToken).mockReset();
  base.reiniciar({
    usuarios: [
      { id: "u1", email: "ana@polcecal.com", nombre: "Ana", apellido: "G", rol: "operario", activo: true, puede_usar_asistente: false },
      { id: "u2", email: MALA, nombre: "Prueba", apellido: "C", rol: "operario", activo: false, puede_usar_asistente: false },
    ],
    empleados: [{ id: "e1", nombre: "Juan", apellido: "P" }],
  });
});

describe("el alta de administracion", () => {
  it("se niega con 400, nombra la casilla y no crea nada", async () => {
    vi.mocked(obtenerToken).mockRejectedValue(new Error(TEXTO_SIN_BUZON));

    const r = await crearUsuario(
      pedido({ email: "nueva.prueba@polcecal.com", nombre: "N", apellido: "P", rol: "operario" })
    );

    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain("nueva.prueba@polcecal.com");
    expect(adminAuth.createUser).not.toHaveBeenCalled();
    expect(base.estado.tablas.usuarios).toHaveLength(2);
  });

  it("sigue, con aviso, si Google no contesta", async () => {
    vi.mocked(obtenerToken).mockRejectedValue(new Error("Google no contestó el canje del token"));

    const r = await crearUsuario(
      pedido({ email: "nueva@polcecal.com", nombre: "N", apellido: "P", rol: "operario" })
    );

    expect(r.status).toBe(200);
    expect((await r.json()).aviso).toContain("No se pudo comprobar");
    expect(base.estado.tablas.usuarios).toHaveLength(3);
  });

  it("una casilla que existe entra sin aviso", async () => {
    vi.mocked(obtenerToken).mockResolvedValue("ya29.token");

    const r = await crearUsuario(
      pedido({ email: "nueva@polcecal.com", nombre: "N", apellido: "P", rol: "operario" })
    );

    expect(r.status).toBe(200);
    expect((await r.json()).aviso).toBeNull();
  });
});

describe("el alta de un chofer de Remises", () => {
  it("se niega igual, con la misma firma", async () => {
    vi.mocked(obtenerToken).mockRejectedValue(new Error(TEXTO_SIN_BUZON));

    const r = await crearCuentaDeChofer(pedido({ email: "chofer@polcecal.com" }), conId("e1"));

    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain("chofer@polcecal.com");
    expect(adminAuth.createUser).not.toHaveBeenCalled();
  });

  it("si Google no contesta, la cuenta se crea y la respuesta trae el aviso", async () => {
    // El tercer final tiene que LLEGAR a alguien: un aviso que la ruta calcula
    // y nadie dibuja es el mismo silencio que esta rama vino a sacar.
    vi.mocked(obtenerToken).mockRejectedValue(new Error("timeout"));

    const r = await crearCuentaDeChofer(pedido({ email: "chofer@polcecal.com" }), conId("e1"));

    expect(r.status).toBe(200);
    expect((await r.json()).aviso).toContain("No se pudo comprobar");
  });
});

describe("el PUT que reactiva", () => {
  it("valida aunque el cuerpo solo mande activo:true, sin email", async () => {
    // El agujero que no da error: una validación colgada del cuerpo del
    // request no ve nada acá, porque el cuerpo no trae `email`.
    vi.mocked(obtenerToken).mockRejectedValue(new Error(TEXTO_SIN_BUZON));

    const r = await editarUsuario(pedido({ activo: true }), conId("u2"));

    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain(MALA);
    expect(base.estado.tablas.usuarios.find((u) => u.id === "u2")?.activo).toBe(false);
  });

  it("un PUT que no reactiva no le pregunta nada a Google", async () => {
    const r = await editarUsuario(pedido({ nombre: "Anita" }), conId("u1"));

    expect(r.status).toBe(200);
    expect(obtenerToken).not.toHaveBeenCalled();
  });

  it("desactivar tampoco le pregunta nada a Google", async () => {
    // Es el camino de ARREGLO: pedirle permiso a Google para apagar la casilla
    // que Google no reconoce sería negarse a arreglar el problema.
    const r = await editarUsuario(pedido({ activo: false }), conId("u1"));

    expect(r.status).toBe(200);
    expect(obtenerToken).not.toHaveBeenCalled();
  });

  it("reactivar una casilla que existe sigue andando", async () => {
    vi.mocked(obtenerToken).mockResolvedValue("ya29.token");

    const r = await editarUsuario(pedido({ activo: true }), conId("u2"));

    expect(r.status).toBe(200);
    expect(base.estado.tablas.usuarios.find((u) => u.id === "u2")?.activo).toBe(true);
  });

  it("si Google no contesta, reactivar no se frena", async () => {
    vi.mocked(obtenerToken).mockRejectedValue(new Error("timeout"));

    const r = await editarUsuario(pedido({ activo: true }), conId("u2"));

    expect(r.status).toBe(200);
    expect(base.estado.tablas.usuarios.find((u) => u.id === "u2")?.activo).toBe(true);
  });
});
