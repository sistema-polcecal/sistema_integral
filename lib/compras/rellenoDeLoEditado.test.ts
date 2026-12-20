import { describe, it, expect } from "vitest";
import { rellenoDeLoEditado, ORDEN_DE_COMPRA } from "./rellenoDeLoEditado";
import { COLUMNAS_TABLERO } from "./constants";

/** Un RI que la app ya tocó y que todavía no tiene nada de la compra cargado. */
const vacio = {
  costo_iva: null,
  costo_envio: null,
  proveedor_id: null,
  estado_compra: "EN_COMPARATIVA" as const,
};

/** Lo que la planilla trae cuando Compras no escribió nada en esa fila. */
const sinNada = {
  costo_iva: null,
  costo_envio: null,
  proveedor_id: null,
  estado_compra: null,
};

describe("rellenoDeLoEditado", () => {
  describe("rellena el hueco", () => {
    it("trae el costo cuando acá no hay ninguno", () => {
      const parche = rellenoDeLoEditado({ ...sinNada, costo_iva: 1_576_331.69 }, vacio);
      expect(parche).toEqual({ costo_iva: 1_576_331.69 });
    });

    it("trae el costo de envío", () => {
      const parche = rellenoDeLoEditado({ ...sinNada, costo_envio: 11_666.67 }, vacio);
      expect(parche).toEqual({ costo_envio: 11_666.67 });
    });

    it("trae el proveedor", () => {
      const parche = rellenoDeLoEditado({ ...sinNada, proveedor_id: "prov-1" }, vacio);
      expect(parche).toEqual({ proveedor_id: "prov-1" });
    });

    it("trae las tres cosas juntas cuando la planilla las tiene todas", () => {
      const parche = rellenoDeLoEditado(
        { costo_iva: 30_492, costo_envio: 11_666.67, proveedor_id: "prov-1", estado_compra: "APROBADO" },
        vacio
      );
      expect(parche).toEqual({
        costo_iva: 30_492,
        costo_envio: 11_666.67,
        proveedor_id: "prov-1",
        estado_compra: "APROBADO",
      });
    });
  });

  describe("nunca pisa lo que ya hay", () => {
    it("no toca el costo cuando acá ya hay uno, aunque la planilla diga otro", () => {
      const parche = rellenoDeLoEditado(
        { ...sinNada, costo_iva: 999 },
        { ...vacio, costo_iva: 445_280 }
      );
      expect(parche).toBeNull();
    });

    it("no toca el proveedor cuando acá ya hay uno", () => {
      const parche = rellenoDeLoEditado(
        { ...sinNada, proveedor_id: "el-de-la-planilla" },
        { ...vacio, proveedor_id: "el-del-sistema" }
      );
      expect(parche).toBeNull();
    });

    /**
     * Un costo de verdad en cero no existe, pero una celda vacía leída como
     * número sí da 0 — y escribirlo taparía el hueco para siempre, porque la
     * próxima corrida ya no lo vería vacío.
     */
    it("un cero de la planilla no es un costo", () => {
      expect(rellenoDeLoEditado({ ...sinNada, costo_iva: 0 }, vacio)).toBeNull();
      expect(rellenoDeLoEditado({ ...sinNada, costo_envio: 0 }, vacio)).toBeNull();
    });

    it("sin nada que rellenar no devuelve un parche vacío", () => {
      expect(rellenoDeLoEditado(sinNada, vacio)).toBeNull();
    });
  });

  describe("el estado sólo avanza", () => {
    it("avanza de EN_COMPARATIVA a PEDIDO, que es lo que hace Compras en la planilla", () => {
      const parche = rellenoDeLoEditado({ ...sinNada, estado_compra: "PEDIDO" }, vacio);
      expect(parche).toEqual({ estado_compra: "PEDIDO" });
    });

    /**
     * ESTO ES LO QUE PROTEGE 1.806 RECEPCIONES. Recibir es una acción del SdG
     * —Despacho cierra la recepción y valida el remito en Odoo— y la planilla
     * nunca se entera: medido el 17/12/2026, dice `PEDIDO` donde el sistema
     * dice `RECIBIDO` en 1.806 RI. Sin esta guarda, una sola corrida las
     * desharía todas.
     */
    it("no retrocede de RECIBIDO a PEDIDO", () => {
      const parche = rellenoDeLoEditado(
        { ...sinNada, estado_compra: "PEDIDO" },
        { ...vacio, estado_compra: "RECIBIDO" }
      );
      expect(parche).toBeNull();
    });

    it("no se queda quieto cuando los dos dicen lo mismo", () => {
      const parche = rellenoDeLoEditado(
        { ...sinNada, estado_compra: "PEDIDO" },
        { ...vacio, estado_compra: "PEDIDO" }
      );
      expect(parche).toBeNull();
    });

    /** `DENEGADO` y `EN_ESPERA` son desvíos, no etapas: no están en el orden. */
    it("no deniega desde la planilla un RI que el sistema tiene en curso", () => {
      const parche = rellenoDeLoEditado({ ...sinNada, estado_compra: "DENEGADO" }, vacio);
      expect(parche).toBeNull();
    });

    it("no frena desde la planilla un RI que el sistema tiene en curso", () => {
      const parche = rellenoDeLoEditado({ ...sinNada, estado_compra: "EN_ESPERA" }, vacio);
      expect(parche).toBeNull();
    });

    it("no saca de EN_ESPERA un RI que alguien frenó a propósito en el sistema", () => {
      const parche = rellenoDeLoEditado(
        { ...sinNada, estado_compra: "PEDIDO" },
        { ...vacio, estado_compra: "EN_ESPERA" }
      );
      expect(parche).toBeNull();
    });

    it("tampoco lo saca de DENEGADO", () => {
      const parche = rellenoDeLoEditado(
        { ...sinNada, estado_compra: "PEDIDO" },
        { ...vacio, estado_compra: "DENEGADO" }
      );
      expect(parche).toBeNull();
    });

    /**
     * El costo viaja aunque el estado no: son decisiones separadas, y el caso
     * existe de verdad —un RI `RECIBIDO` acá al que Compras le cargó el costo
     * en la planilla después—.
     */
    it("trae el costo aunque el estado tenga que quedarse quieto", () => {
      const parche = rellenoDeLoEditado(
        { ...sinNada, costo_iva: 116_084.1, estado_compra: "PEDIDO" },
        { ...vacio, estado_compra: "RECIBIDO" }
      );
      expect(parche).toEqual({ costo_iva: 116_084.1 });
    });
  });

  describe("el orden de las etapas", () => {
    /**
     * El orden no se escribe dos veces: el tablero ya lo fija en
     * `COLUMNAS_TABLERO` y este test ata los dos, como el 27 del GUT.
     * `RECIBIDO` es el único que el tablero no muestra —no tiene columna
     * porque no hay nada que hacerle— y por eso va al final a mano.
     */
    it("es el mismo del tablero, más RECIBIDO al final", () => {
      const delTablero = COLUMNAS_TABLERO.map((e) => ORDEN_DE_COMPRA[e]);
      expect(delTablero).toEqual([...delTablero].sort((a, b) => a - b));
      expect(ORDEN_DE_COMPRA.RECIBIDO).toBeGreaterThan(ORDEN_DE_COMPRA.PEDIDO);
    });

    it("deja los dos desvíos fuera del orden", () => {
      expect(ORDEN_DE_COMPRA.EN_ESPERA).toBeLessThan(0);
      expect(ORDEN_DE_COMPRA.DENEGADO).toBeLessThan(0);
    });
  });
});
