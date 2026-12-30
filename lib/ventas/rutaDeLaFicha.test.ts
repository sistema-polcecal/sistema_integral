import { describe, it, expect, beforeEach, vi } from "vitest";
import { supabaseDeMentira, type Fila } from "@/lib/core/supabaseDeMentira";

/**
 * `GET /api/ventas/clientes/[id]`, la ficha, para un permiso limitado a
 * secciones; y las dos rutas de al lado que el prefijo de «Clientes» no debe abrir.
 *
 * Los permisos **no** se simulan. La sesión y el admin son dos bases distintas,
 * para ver de cuál salió cada dato: en la sesión está lo que RLS dejaría ver.
 */

const sesion = supabaseDeMentira();
const admin = supabaseDeMentira();
const espias = vi.hoisted(() => ({ admin: vi.fn() }));
const pedido = { ruta: "" };
let falla: string | null = null;
let fallaEnElAdmin: string | null = null;

const conError = () => {
  const respuesta = { data: null, error: { message: "se cortó" } };
  const cadena: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order"]) cadena[m] = () => cadena;
  cadena.maybeSingle = async () => respuesta;
  cadena.then = (ok: (r: unknown) => unknown) => Promise.resolve(respuesta).then(ok);
  return cadena;
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "ana" } } }) },
    from: (t: string) => (t === falla ? conError() : sesion.admin.from(t)),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    espias.admin();
    return { from: (t: string) => (t === fallaEnElAdmin ? conError() : admin.admin.from(t)) };
  },
}));
vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => pedido.ruta }));

const ficha = await import("@/app/api/ventas/clientes/[id]/route");
const listado = await import("@/app/api/ventas/clientes/route");
const plantilla = await import("@/app/api/ventas/clientes/importar/plantilla/route");

const ID = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";

const pedir = async (id = ID) => {
  pedido.ruta = `/api/ventas/clientes/${id}`;
  const res = await ficha.GET(new Request(`http://prueba${pedido.ruta}`), { params: Promise.resolve({ id }) });
  return { status: res.status, cuerpo: await res.json() };
};

const CLIENTE = {
  id: ID, numero: 9, razon_social: "Cal SRL", nombre_fantasia: null, cuit: "30", estado: "activo", vendedor_id: "u1",
  localidad: "Olavarría", provincia: "BA", rubro: null, telefono: null, email: null, sitio_web: "web-oculta",
  origen: "origen-oculto", notas: "nota del cliente", creado_en: "2026-11-01", creado_por: "u9",
};
const CONTACTO = {
  id: "k1", nombre: "Beto", cargo: null, telefono: "1", email: null, es_principal: true, activo: true, notas: "nota-oculta",
};
const OPORTUNIDAD = {
  id: "o1", numero: 7, titulo: "Filler", producto_id: "p1", toneladas_estimadas: 30, monto_estimado: 987654, moneda: "ARS",
  etapa: "cotizada", vendedor_id: "u1", fecha_estimada_cierre: null, cerrada_el: null, motivo_perdida: null, notas: "nota-oculta",
};
const ACTIVIDAD = {
  id: "a1", contacto_id: "k1", oportunidad_id: "o1", tipo: "llamado", fecha: "2026-12-01", resumen: "lo conversado",
  proximo_paso: null, proximo_paso_el: null, cumplido_el: null, hecha_por: "u1", creada_en: "2026-12-02",
};

const datos = (): Record<string, Fila[]> => ({
  ventas_clientes: [{ ...CLIENTE }],
  ventas_contactos: [{ ...CONTACTO, cliente_id: ID }],
  ventas_oportunidades: [{ ...OPORTUNIDAD, cliente_id: ID }],
  ventas_actividades: [{ ...ACTIVIDAD, cliente_id: ID }],
});

/** `secciones` undefined: sin permiso de Ventas. */
function preparar(secciones: string[] | null | undefined, enLaSesion: Record<string, Fila[]> = {}) {
  sesion.reiniciar({
    usuarios: [{ id: "ana", rol: "operario" }],
    usuario_modulos: secciones === undefined
      ? []
      : [{ id: "g1", usuario_id: "ana", modulo: "ventas", nivel: "lectura", secciones }],
    ...enLaSesion,
  });
  admin.reiniciar(datos());
}

beforeEach(() => {
  vi.clearAllMocks();
  falla = null;
  fallaEnElAdmin = null;
});

describe("la ficha, limitado a Clientes", () => {
  it("trae el cliente y los contactos recortados; lo demás ni se consulta", async () => {
    preparar(["clientes"]);
    const { status, cuerpo } = await pedir();
    expect(status).toBe(200);
    expect(cuerpo).toEqual({
      cliente: {
        id: ID, razon_social: "Cal SRL", nombre_fantasia: null, cuit: "30", estado: "activo", vendedor_id: "u1",
        localidad: "Olavarría", provincia: "BA", rubro: null, telefono: null, email: null, notas: "nota del cliente",
      },
      contactos: [{ id: "k1", nombre: "Beto", cargo: null, telefono: "1", email: null, es_principal: true, activo: true }],
      oportunidades: null,
      actividades: null,
    });
    expect(admin.estado.lecturas).toEqual(["ventas_clientes", "ventas_contactos"]);
  });

  it("con Oportunidades además, las trae sin producto ni notas; el historial sigue afuera", async () => {
    preparar(["clientes", "oportunidades"]);
    const { cuerpo } = await pedir();
    expect(cuerpo.oportunidades).toEqual([{
      id: "o1", numero: 7, titulo: "Filler", toneladas_estimadas: 30, monto_estimado: 987654, moneda: "ARS",
      etapa: "cotizada", fecha_estimada_cierre: null, motivo_perdida: null,
    }]);
    expect(cuerpo.actividades).toBeNull();
    expect(admin.estado.lecturas).not.toContain("ventas_actividades");
  });

  it("con Seguimiento además, trae lo que se habló y ningún monto", async () => {
    preparar(["clientes", "seguimiento"]);
    const { cuerpo } = await pedir();
    expect(cuerpo.actividades).toEqual([{
      id: "a1", tipo: "llamado", fecha: "2026-12-01", resumen: "lo conversado", proximo_paso: null,
      proximo_paso_el: null, cumplido_el: null, hecha_por: "u1",
    }]);
    expect(cuerpo.oportunidades).toBeNull();
    expect(JSON.stringify(cuerpo)).not.toContain("987654");
    expect(admin.estado.lecturas).not.toContain("ventas_oportunidades");
  });

  it.each(["ventas_contactos", "ventas_oportunidades", "ventas_actividades"])(
    "si falla la lectura de %s contesta 503, y no una lista vacía",
    async (tabla) => {
      preparar(["clientes", "oportunidades", "seguimiento"]);
      fallaEnElAdmin = tabla;
      const { status, cuerpo } = await pedir();
      expect(status).toBe(503);
      expect(cuerpo.error).toContain("se cortó");
    }
  );

  it("un cliente que no existe sigue siendo 404", async () => {
    preparar(["clientes"]);
    expect((await pedir(OTRO)).status).toBe(404);
  });
});

it.each([
  ["seguimiento", ["seguimiento"]],
  ["oportunidades", ["oportunidades"]],
  ["las dos", ["seguimiento", "oportunidades"]],
  ["sin permiso de Ventas", undefined],
])("la ficha con %s: 403 y no se lee nada", async (_que, secciones) => {
  preparar(secciones);
  expect((await pedir()).status).toBe(403);
  expect(espias.admin).not.toHaveBeenCalled();
  expect(sesion.estado.lecturas).toEqual(["usuarios", "usuario_modulos"]);
});

it("con el módulo entero la ficha es la de siempre, con la sesión", async () => {
  preparar(null, datos());
  expect(await pedir()).toEqual({
    status: 200,
    cuerpo: { cliente: CLIENTE, contactos: [CONTACTO], oportunidades: [OPORTUNIDAD], actividades: [ACTIVIDAD] },
  });
  expect(sesion.estado.lecturas).toEqual([
    "usuarios", "usuario_modulos", "ventas_clientes", "ventas_contactos", "ventas_oportunidades", "ventas_actividades",
  ]);
  expect(espias.admin).not.toHaveBeenCalled();
});

it.each(["usuarios", "usuario_modulos"])("si falla la lectura de %s contesta 503, no 403, y no sale el admin", async (tabla) => {
  preparar(["clientes"]);
  falla = tabla;
  const { status, cuerpo } = await pedir();
  expect(status).toBe(503);
  expect(cuerpo.error).toContain("se cortó");
  expect(espias.admin).not.toHaveBeenCalled();
});

describe("lo que el prefijo de «Clientes» alcanza y no abre", () => {
  const TODAS = ["seguimiento", "clientes", "oportunidades"];

  it.each([
    ["el listado", "/api/ventas/clientes", () => listado.GET()],
    ["la plantilla", "/api/ventas/clientes/importar/plantilla", () => plantilla.GET()],
  ])("%s: 403 al limitado, tenga la sección que tenga", async (_que, ruta, get) => {
    preparar(TODAS);
    pedido.ruta = ruta;
    expect((await get()).status).toBe(403);
    expect(espias.admin).not.toHaveBeenCalled();
    expect(sesion.estado.lecturas).not.toContain("ventas_clientes");
  });

  // El portón no mira el método: el que cierra la escritura es cada ruta.
  it.each([
    ["crear", () => listado.POST(new Request("http://prueba", { method: "POST", body: "{}" }))],
    ["corregir", () => ficha.PATCH(new Request("http://prueba", { method: "PATCH", body: "{}" }), { params: Promise.resolve({ id: ID }) })],
    ["borrar", () => ficha.DELETE(new Request("http://prueba", { method: "DELETE" }), { params: Promise.resolve({ id: ID }) })],
  ])("%s un cliente: 403 al limitado", async (_que, escribir) => {
    preparar(TODAS);
    pedido.ruta = `/api/ventas/clientes/${ID}`;
    expect((await escribir()).status).toBe(403);
    expect(espias.admin).not.toHaveBeenCalled();
  });
});
