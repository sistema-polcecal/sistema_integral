import { describe, it, expect } from "vitest";
import { anotarYRecordar, datosParaElStock, type FilaParaElStock } from "./recepcionAlStock";

/** Un camión pesado y con su orden ya creada. */
const BASE: FilaParaElStock = {
  id: "rec-1",
  proveedor_id: "prov-1",
  fecha: "2026-12-03",
  peso_bruto_kg: 30_000,
  peso_tara_kg: 12_000,
  odoo_purchase_order_id: 4231,
  odoo_purchase_name: "P02620",
  cargado_por: "u1",
  actualizado_por: null,
};

describe("datosParaElStock", () => {
  it("arma los datos del camión pesado", () => {
    const r = datosParaElStock(BASE);
    expect(r).toEqual({
      datos: {
        recepcionId: "rec-1",
        proveedorId: "prov-1",
        odooPurchaseOrderId: 4231,
        odooPurchaseName: "P02620",
        fecha: "2026-12-03",
        toneladas: 18,
        cargadoPor: "u1",
      },
    });
  });

  it("toma el último que la tocó, y si no el que la cargó", () => {
    const conAmbos = datosParaElStock({ ...BASE, cargado_por: "u1", actualizado_por: "u2" });
    expect(conAmbos).toHaveProperty("datos.cargadoPor", "u2");

    const soloCargado = datosParaElStock({ ...BASE, cargado_por: "u1", actualizado_por: null });
    expect(soloCargado).toHaveProperty("datos.cargadoPor", "u1");

    // Los dos en null es válido: la recepción pudo entrar por un proceso.
    const ninguno = datosParaElStock({ ...BASE, cargado_por: null, actualizado_por: null });
    expect(ninguno).toHaveProperty("datos.cargadoPor", null);
  });

  it("sin orden de compra no hay nada que anotar", () => {
    const r = datosParaElStock({ ...BASE, odoo_purchase_order_id: null });
    expect(r).not.toHaveProperty("datos");
    expect((r as { falta: string }).falta).toContain("no está cerrada");
  });

  it("con la tara mayor que el bruto devuelve el problema del neto", () => {
    const r = datosParaElStock({ ...BASE, peso_tara_kg: 31_000 });
    expect(r).not.toHaveProperty("datos");
    // El texto es el de `netoDeLaRecepcion`, no uno propio: si el neto no
    // cierra, el motivo que sirve es el suyo.
    expect((r as { falta: string }).falta).toContain("31000");
  });

  it("sin pesaje todavía no hay neto", () => {
    const r = datosParaElStock({ ...BASE, peso_tara_kg: null });
    expect(r).not.toHaveProperty("datos");
    expect((r as { falta: string }).falta).toContain("neto");
  });

  it("un nombre de orden todavía sin resolver pasa como null, no rompe", () => {
    const r = datosParaElStock({ ...BASE, odoo_purchase_name: null });
    expect(r).toHaveProperty("datos.odooPurchaseName", null);
  });
});

/*
 * `anotarYRecordar` habla con la base y con Calidad, así que acá se le pasa un
 * cliente de mentira: lo único que se prueba es **qué hace con lo que le
 * contestan**, que es donde estaba el agujero.
 *
 * Importa porque `supabase-js` NO lanza ante un error de la base: devuelve
 * `{ error }`. Un `update` que falla en silencio deja la fila con `stock_error`
 * en null, o sea «el camión entró», y ni el cartel rojo ni el botón aparecen.
 */
function clienteQueFalla(mensaje: string) {
  return {
    from: () => ({
      update: () => ({ eq: async () => ({ error: { message: mensaje } }) }),
    }),
  } as unknown as Parameters<typeof anotarYRecordar>[0];
}

describe("anotarYRecordar", () => {
  it("avisa cuando no se pudo anotar el resultado en la recepción", async () => {
    // Sin orden de compra el camión no llega a Calidad: la ruta corta antes,
    // así que lo único que corre es el `update` — que es lo que se quiere mirar.
    const { aviso } = await anotarYRecordar(clienteQueFalla("column does not exist"), {
      ...BASE,
      odoo_purchase_order_id: null,
    });

    expect(aviso).toContain("no está cerrada");
    expect(aviso).toContain("no se pudo anotar");
    expect(aviso).toContain("column does not exist");
  });
});
