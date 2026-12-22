import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { supabaseDeMentira, type Fila } from "@/lib/core/supabaseDeMentira";

/**
 * Las rutas de una tarjeta, con un Supabase de mentira.
 *
 * **Son tests de ruta porque prueban cableado y no reglas.** A quién avisar y qué
 * dice el correo ya lo prueba `avisoDeAsignacion.test.ts`; lo que acá se mira es
 * la unión, que no se puede sacar a `lib/`: que la ruta llame al correo con el
 * responsable **anterior** (sin él, cada guardado manda un mail), que lo que el
 * envío contestó llegue a la respuesta, que el motivo se exija antes de escribir
 * y que reabrir limpie el cierre en la fila.
 *
 * Lo que NO prueba: que las tablas, los foreign keys del embed ni las policies
 * existan como el código cree. Para eso hace falta la base.
 */

// El foreign key de un paso a su tarjeta, que el fake no conoce.
const base = supabaseDeMentira({
  alInsertar: (tabla, fila) =>
    tabla === "tareas_pasos" && !base.estado.tablas.tareas.some((t) => t.id === fila.tarea_id)
      ? { code: "23503", message: "violates foreign key constraint" }
      : null,
});

const sesion = { usuario: { id: "ana" } as { id: string } | null };

const enviar = vi.fn<(m: { para: string; asunto: string; cuerpo: string }) =>
  Promise<{ estado: "enviado" | "sin-configurar" | "fallo"; detalle?: string }>>();

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: sesion.usuario } }) },
    from: (tabla: string) => base.admin.from(tabla),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => base.admin }));
vi.mock("@/lib/core/correo", () => ({ enviarCorreo: (m: never) => enviar(m) }));

import { GET, POST } from "@/app/api/tareas/route";
import { PATCH, DELETE } from "@/app/api/tareas/[id]/route";
import { POST as AGREGAR } from "@/app/api/tareas/[id]/pasos/route";
import { PATCH as TILDAR, DELETE as SACAR } from "@/app/api/tareas/[id]/pasos/[pasoId]/route";

const pedir = (metodo: string, cuerpo?: unknown) =>
  new Request("http://prueba/api/tareas", {
    method: metodo,
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
const en = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (cuerpo: unknown) => POST(pedir("POST", cuerpo));
const patch = (cuerpo: unknown, id = "t1") => PATCH(pedir("PATCH", cuerpo), en(id));
const borrar = (id = "t1") => DELETE(pedir("DELETE"), en(id));

const BETO = "11111111-1111-4111-8111-111111111111";
const CARO = "22222222-2222-4222-8222-222222222222";

const alta = (p: Fila = {}) => ({
  titulo: "Mudar el pañol", area: "inventario", responsable_id: BETO, vence: "2026-12-30", ...p,
});

const tarjeta = (p: Fila = {}): Fila => ({
  id: "t1", numero: 12, titulo: "Mudar el pañol", descripcion: null, estado: "PARA_HACER",
  area: "inventario", responsable_id: BETO, creado_por: "ana", vence: null,
  cerrada_el: null, motivo_cancelacion: null, ...p,
});

const guardada = () => base.estado.tablas.tareas[0];

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sdg.ejemplo");
  sesion.usuario = { id: "ana" };
  enviar.mockReset();
  enviar.mockResolvedValue({ estado: "enviado" });
  base.reiniciar({
    tareas: [tarjeta()],
    usuarios: [
      { id: "ana", nombre: "Ana", apellido: "Paz", email: "ana@polcecal.com" },
      { id: BETO, nombre: "Beto", apellido: "Ríos", email: "beto@polcecal.com" },
      { id: CARO, nombre: "Caro", apellido: null, email: "caro@polcecal.com" },
    ],
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/tareas", () => {
  // PostgREST corta en 1.000 sin avisar, y el fake también.
  it("trae todas aunque pasen de mil", async () => {
    base.estado.tablas.tareas = Array.from({ length: 1001 }, (_, i) => tarjeta({ id: `t${i}` }));
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).data).toHaveLength(1001);
  });

  // La columna «Hecho» se ordena por el cierre.
  it("trae cerrada_el", async () => {
    base.estado.tablas.tareas = [tarjeta({ estado: "HECHA", cerrada_el: "2026-12-01T10:00:00Z" })];
    const { data } = await (await GET()).json();
    expect(data[0].cerrada_el).toBe("2026-12-01T10:00:00Z");
  });

  it("sin sesión: 401", async () => {
    sesion.usuario = null;
    expect((await GET()).status).toBe(401);
  });
});

describe("POST /api/tareas", () => {
  beforeEach(() => base.reiniciar({ ...base.estado.tablas, tareas: [] }));

  it("manda el correo al responsable, con quién asigna y un enlace absoluto", async () => {
    const res = await post(alta());
    expect(res.status).toBe(201);
    expect(enviar).toHaveBeenCalledTimes(1);
    const correo = enviar.mock.calls[0][0];
    expect(correo.para).toBe("beto@polcecal.com");
    expect(correo.cuerpo).toContain("Ana Paz te asignó");
    expect(correo.cuerpo).toContain(`https://sdg.ejemplo/agenda/tareas?tarea=${guardada().id}`);
    expect((await res.json()).correo_fallo).toBeNull();
  });

  // RLS exige `creado_por = auth.uid()`: sale de la sesión y nunca del cuerpo.
  it("la firma la pone la sesión", async () => {
    await post(alta({ creado_por: CARO }));
    expect(guardada().creado_por).toBe("ana");
  });

  it("no manda correo si se la asignó a sí mismo", async () => {
    sesion.usuario = { id: BETO };
    await post(alta());
    expect(enviar).not.toHaveBeenCalled();
  });

  it("si el correo falla, la tarjeta igual queda creada y la respuesta lo dice", async () => {
    enviar.mockResolvedValue({ estado: "fallo", detalle: '{"ok":false,"error":"dominio no permitido"}' });
    const res = await post(alta());
    expect(res.status).toBe(201);
    expect(base.estado.tablas.tareas).toHaveLength(1);
    expect((await res.json()).correo_fallo).toBe('{"ok":false,"error":"dominio no permitido"}');
  });

  it("si el correo no está configurado, también lo dice", async () => {
    enviar.mockResolvedValue({ estado: "sin-configurar" });
    const { correo_fallo } = await (await post(alta())).json();
    expect(correo_fallo).toMatch(/no está configurado/);
  });

  it("un responsable sin correo cargado se informa", async () => {
    base.estado.tablas.usuarios[1].email = null;
    const { correo_fallo } = await (await post(alta())).json();
    expect(correo_fallo).toMatch(/No tiene correo/);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("sin título, área ni responsable: 400 con todo junto y nada escrito", async () => {
    const res = await post({ titulo: "  " });
    expect(res.status).toBe(400);
    const { problemas } = await res.json();
    expect(problemas).toHaveLength(3);
    expect(base.estado.tablas.tareas).toHaveLength(0);
  });

  it("nacer cancelada sin motivo se rechaza", async () => {
    expect((await post(alta({ estado: "CANCELADA" }))).status).toBe(400);
    expect(base.estado.tablas.tareas).toHaveLength(0);
  });

  it("nacer hecha deja la fecha de cierre", async () => {
    await post(alta({ estado: "HECHA" }));
    expect(guardada().cerrada_el).toEqual(expect.any(String));
  });

  it("sin sesión: 401", async () => {
    sesion.usuario = null;
    expect((await post(alta())).status).toBe(401);
  });
});

describe("PATCH /api/tareas/[id]", () => {
  it("cancelar sin motivo se rechaza con 400 y la fila no cambia", async () => {
    const res = await patch({ estado: "CANCELADA", motivo_cancelacion: "   " });
    expect(res.status).toBe(400);
    expect(guardada()).toEqual(tarjeta());
  });

  it("cancelar con motivo guarda el motivo y la fecha de cierre", async () => {
    const res = await patch({ estado: "CANCELADA", motivo_cancelacion: "Ya no hace falta" });
    expect(res.status).toBe(200);
    expect(guardada()).toMatchObject({ estado: "CANCELADA", motivo_cancelacion: "Ya no hace falta" });
    expect(guardada().cerrada_el).toEqual(expect.any(String));
  });

  it("reabrir una cerrada limpia cerrada_el y el motivo", async () => {
    base.estado.tablas.tareas = [
      tarjeta({ estado: "CANCELADA", cerrada_el: "2026-12-01T10:00:00Z", motivo_cancelacion: "x" }),
    ];
    await patch({ estado: "EN_CURSO" });
    expect(guardada()).toMatchObject({ estado: "EN_CURSO", cerrada_el: null, motivo_cancelacion: null });
  });

  // Corregir una cerrada no la vuelve a cerrar: «Hecho» se ordena por esa fecha.
  it("editar una hecha no le mueve la fecha de cierre", async () => {
    base.estado.tablas.tareas = [tarjeta({ estado: "HECHA", cerrada_el: "2026-12-01T10:00:00Z" })];
    await patch({ titulo: "Otro", estado: "HECHA" });
    expect(guardada().cerrada_el).toBe("2026-12-01T10:00:00Z");
  });

  it("a una cancelada no se le puede borrar el motivo", async () => {
    base.estado.tablas.tareas = [tarjeta({ estado: "CANCELADA", motivo_cancelacion: "x" })];
    expect((await patch({ motivo_cancelacion: null })).status).toBe(400);
    expect(guardada().motivo_cancelacion).toBe("x");
  });

  it("cambiarle el responsable manda el correo al nuevo", async () => {
    await patch({ responsable_id: CARO });
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0][0].para).toBe("caro@polcecal.com");
  });

  // La ficha puede mandar el formulario entero, con el mismo responsable.
  it("cambiarle el título no manda ningún correo", async () => {
    await patch({ titulo: "Mudar el pañol nuevo", responsable_id: BETO });
    expect(guardada().titulo).toBe("Mudar el pañol nuevo");
    expect(enviar).not.toHaveBeenCalled();
  });

  it("si el correo falla, el cambio queda y la respuesta lo dice", async () => {
    enviar.mockResolvedValue({ estado: "fallo", detalle: "cupo agotado" });
    const res = await patch({ responsable_id: CARO });
    expect(res.status).toBe(200);
    expect(guardada().responsable_id).toBe(CARO);
    expect((await res.json()).correo_fallo).toBe("cupo agotado");
  });

  // Hay un trigger que lo rechaza: ni siquiera tiene que viajar.
  it("no reasigna la autoría", async () => {
    await patch({ titulo: "Otro", creado_por: CARO });
    expect(guardada().creado_por).toBe("ana");
  });

  it("un cuerpo sin nada para cambiar es 400", async () => {
    expect((await patch({})).status).toBe(400);
  });

  it("una que no existe es 404", async () => {
    expect((await patch({ titulo: "x" }, "no-esta")).status).toBe(404);
  });
});

describe("DELETE /api/tareas/[id]", () => {
  it("la borra quien la creó", async () => {
    expect((await borrar()).status).toBe(200);
    expect(base.estado.tablas.tareas).toHaveLength(0);
  });

  it("a cualquier otro: 403 y sigue estando", async () => {
    sesion.usuario = { id: BETO };
    expect((await borrar()).status).toBe(403);
    expect(base.estado.tablas.tareas).toHaveLength(1);
  });

  it("una que no existe es 404", async () => {
    expect((await borrar("no-esta")).status).toBe(404);
  });
});

describe("los pasos de una tarea", () => {
  const paso = (p: Fila): Fila => ({ tarea_id: "t1", texto: "Vaciar", hecho: false, orden: 1, ...p });
  const pasos = () => base.estado.tablas.tareas_pasos;

  const enPaso = (pasoId: string, id = "t1") => ({ params: Promise.resolve({ id, pasoId }) });
  const agregar = (cuerpo: unknown, id = "t1") => AGREGAR(pedir("POST", cuerpo), en(id));
  const tildar = (cuerpo: unknown, pasoId: string) => TILDAR(pedir("PATCH", cuerpo), enPaso(pasoId));
  const sacar = (pasoId: string) => SACAR(pedir("DELETE"), enPaso(pasoId));

  beforeEach(() => {
    base.estado.tablas.tareas = [tarjeta(), tarjeta({ id: "t2", numero: 13 })];
    base.estado.tablas.tareas_pasos = [
      paso({ id: "p1", orden: 1 }),
      // Con un hueco: se sacó uno del medio. Contar filas repetiría un `orden`.
      paso({ id: "p5", orden: 5 }),
      paso({ id: "ajeno", tarea_id: "t2", orden: 9 }),
    ];
  });

  it("un paso nuevo va al final", async () => {
    const res = await agregar({ texto: "  Cortar la luz  " });
    expect(res.status).toBe(201);
    const { data } = await res.json();
    expect(data).toMatchObject({ texto: "Cortar la luz", orden: 6 });
    expect(pasos().at(-1)).toMatchObject({ tarea_id: "t1", texto: "Cortar la luz", orden: 6 });
  });

  it("el primero de una tarjeta es el 1", async () => {
    base.estado.tablas.tareas_pasos = [];
    await agregar({ texto: "Cortar la luz" });
    expect(pasos()[0].orden).toBe(1);
  });

  it("sin texto: 400 y nada escrito", async () => {
    expect((await agregar({ texto: "   " })).status).toBe(400);
    expect(pasos()).toHaveLength(3);
  });

  it("a una tarjeta que no existe no se le agrega: 404", async () => {
    expect((await agregar({ texto: "x" }, "no-esta")).status).toBe(404);
    expect(pasos()).toHaveLength(3);
  });

  it("tildar un paso no toca los otros", async () => {
    const res = await tildar({ hecho: true }, "p1");
    expect(res.status).toBe(200);
    expect(pasos().map((p) => p.hecho)).toEqual([true, false, false]);
    await tildar({ hecho: false }, "p1");
    expect(pasos()[0].hecho).toBe(false);
  });

  it("tildar sin decir si está hecho: 400", async () => {
    expect((await tildar({ hecho: "si" }, "p1")).status).toBe(400);
    expect((await tildar({}, "p1")).status).toBe(400);
  });

  it("sacar un paso deja los demás", async () => {
    expect((await sacar("p1")).status).toBe(200);
    expect(pasos().map((p) => p.id)).toEqual(["p5", "ajeno"]);
  });

  it("un paso de otra tarea no se puede tocar desde esta ruta", async () => {
    expect((await tildar({ hecho: true }, "ajeno")).status).toBe(404);
    expect((await sacar("ajeno")).status).toBe(404);
    expect(pasos()).toHaveLength(3);
    expect(pasos()[2].hecho).toBe(false);
  });

  it("sin sesión: 401 en las tres", async () => {
    sesion.usuario = null;
    expect((await agregar({ texto: "x" })).status).toBe(401);
    expect((await tildar({ hecho: true }, "p1")).status).toBe(401);
    expect((await sacar("p1")).status).toBe(401);
    expect(pasos()).toHaveLength(3);
  });
});
