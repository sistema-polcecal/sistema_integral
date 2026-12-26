import { describe, it, expect, beforeEach, vi } from "vitest";
import { supabaseDeMentira } from "@/lib/core/supabaseDeMentira";

/**
 * Las dos rutas que cuelgan de `/api/despacho/recepciones` y un permiso limitado
 * no debe alcanzar. El portón se las deja pasar por el prefijo, así que las
 * cierra sólo la guarda de cada una: la orden de compra trae precios.
 *
 * Los permisos **no** se simulan: lo que se prueba es que la ruta use el bueno.
 */

const base = supabaseDeMentira();
const espias = vi.hoisted(() => ({ admin: vi.fn(), orden: vi.fn(), recibo: vi.fn() }));
const pedido = { ruta: null as string | null };

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "ana" } } }) },
    from: (t: string) => base.admin.from(t),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => { espias.admin(); return base.admin; },
}));
vi.mock("@/lib/core/rutaDelPedido", () => ({ rutaDelPedido: async () => pedido.ruta }));
vi.mock("@/lib/odoo/client", () => ({
  hayCredencialesOdoo: () => true,
  avisoDeCredencialesFaltantes: () => "",
}));
vi.mock("@/lib/odoo/pdfDeOrden", () => ({ pdfDeLaOrden: espias.orden }));
vi.mock("@/lib/odoo/pdfDeRemito", () => ({ pdfDelRemito: espias.recibo }));
vi.mock("@/lib/despacho/consultas", () => ({
  traerProveedoresDeRecepcion: async () => [],
  traerRecepcionesAbiertasAnteriores: async () => [],
  traerRecepcionesDelDia: async () => [],
}));

const pdf = await import("@/app/api/despacho/recepciones/[id]/pdf/route");
const remito = await import("@/app/api/despacho/recepciones/[id]/remito/route");
const lista = await import("@/app/api/despacho/recepciones/route");

const RAIZ = "/api/despacho/recepciones";
const params = { params: Promise.resolve({ id: "r-1" }) };
const pedir = {
  orden: () => { pedido.ruta = `${RAIZ}/r-1/pdf`; return pdf.GET(new Request("http://prueba"), params); },
  recibo: () => { pedido.ruta = `${RAIZ}/r-1/remito`; return remito.GET(new Request("http://prueba"), params); },
  lista: () => { pedido.ruta = RAIZ; return lista.GET(new Request(`http://prueba${RAIZ}`)); },
};

const preparar = (secciones: string[] | null) =>
  base.reiniciar({
    usuarios: [{ id: "ana", rol: "operario" }],
    usuario_modulos: [{ id: "g1", usuario_id: "ana", modulo: "despacho", nivel: "lectura", secciones }],
    despacho_recepciones: [
      { id: "r-1", odoo_purchase_order_id: 7, odoo_purchase_name: "P00007", odoo_picking_id: 9 },
    ],
  });

beforeEach(() => {
  vi.clearAllMocks();
  const archivo = { nombre: "papel.pdf", contenido: Buffer.from("pdf") };
  espias.orden.mockResolvedValue(archivo);
  espias.recibo.mockResolvedValue(archivo);
});

describe("un permiso limitado a «Recepción de material»", () => {
  beforeEach(() => preparar(["recepciones"]));

  it("no baja la orden de compra, ni se llega a leer nada", async () => {
    expect((await pedir.orden()).status).toBe(403);
    expect(espias.orden).not.toHaveBeenCalled();
    expect(espias.admin).not.toHaveBeenCalled();
  });

  it("no lista las recepciones por la API", async () => {
    expect((await pedir.lista()).status).toBe(403);
  });

  it("baja el recibo de entrega", async () => {
    expect((await pedir.recibo()).status).toBe(200);
  });
});

it("limitado a otra pestaña, tampoco baja el recibo", async () => {
  preparar(["movimientos", "ordenes"]);
  expect((await pedir.recibo()).status).toBe(403);
  expect(espias.recibo).not.toHaveBeenCalled();
});

it("la Lectura del módulo entero sigue pudiendo las tres", async () => {
  preparar(null);
  expect((await pedir.orden()).status).toBe(200);
  expect((await pedir.recibo()).status).toBe(200);
  expect((await pedir.lista()).status).toBe(200);
});
