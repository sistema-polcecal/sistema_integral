import { describe, it, expect } from "vitest";
import { dondeReescribir, type FilaConNumero } from "./edicionDeCotizacion";

/** Una planilla con la columna ID SISTEMA en el índice 19. */
const IDX_ID = 19;

const conId = (numeroFila: number, id: string): FilaConNumero => {
  const fila = new Array(20).fill("");
  fila[0] = "2379";
  fila[IDX_ID] = id;
  return { fila, numeroFila };
};

const sinId = (numeroFila: number): FilaConNumero => {
  const fila = new Array(20).fill("");
  fila[0] = "2379";
  return { fila, numeroFila };
};

describe("dónde reescribir un presupuesto corregido", () => {
  it("lo ubica por su id", () => {
    const r = dondeReescribir({
      filas: [conId(362, "otro"), conId(363, "abc"), conId(364, "mas")],
      idxId: IDX_ID,
      idCotizacion: "abc",
      driveFila: 363,
    });
    expect(r).toEqual({ ok: true, numeroFila: 363, por: "id" });
  });

  /**
   * `drive_fila` envejece: en estas planillas se insertan filas en el medio.
   * El id dice dónde está hoy, y el número guardado hay que corregirlo.
   */
  it("el id le gana al número guardado cuando no coinciden", () => {
    const r = dondeReescribir({
      filas: [conId(370, "abc")],
      idxId: IDX_ID,
      idCotizacion: "abc",
      driveFila: 363,
    });
    expect(r).toEqual({ ok: true, numeroFila: 370, por: "id" });
  });

  /**
   * El daño que esto evita: la fila 363 puede ser hoy el presupuesto de otro
   * proveedor. Reescribirla deja una fila coherente con datos equivocados, que
   * es lo que no se nota nunca.
   */
  it("si el id no está en ninguna fila, no escribe y lo dice", () => {
    const r = dondeReescribir({
      filas: [conId(363, "de-otro"), sinId(364)],
      idxId: IDX_ID,
      idCotizacion: "abc",
      driveFila: 363,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toContain("363");
      expect(r.motivo).toContain("pisarle el presupuesto a otro");
    }
  });

  it("dos filas con el mismo id: gana la de más arriba, como en la relectura", () => {
    const r = dondeReescribir({
      filas: [conId(400, "abc"), conId(363, "abc")],
      idxId: IDX_ID,
      idCotizacion: "abc",
      driveFila: null,
    });
    expect(r).toEqual({ ok: true, numeroFila: 400, por: "id" });
  });

  it("compara como texto: un id numérico no se pierde por el tipo", () => {
    const fila = new Array(20).fill("");
    fila[IDX_ID] = "  1234  ";
    const r = dondeReescribir({
      filas: [{ fila, numeroFila: 10 }],
      idxId: IDX_ID,
      idCotizacion: "1234",
      driveFila: null,
    });
    expect(r).toEqual({ ok: true, numeroFila: 10, por: "id" });
  });

  describe("planillas viejas, sin columna ID SISTEMA", () => {
    // Es la misma cláusula de transición de `esEcoAlReleer`: sin id escrito, el
    // número guardado es el único vínculo que hay.
    it("usa el número guardado", () => {
      const r = dondeReescribir({
        filas: [sinId(15)],
        idxId: -1,
        idCotizacion: "abc",
        driveFila: 15,
      });
      expect(r).toEqual({ ok: true, numeroFila: 15, por: "numero-guardado" });
    });

    it("sin número guardado no hay nada que corregir", () => {
      const r = dondeReescribir({
        filas: [sinId(15)],
        idxId: -1,
        idCotizacion: "abc",
        driveFila: null,
      });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.motivo).toContain("Subir a la planilla");
    });
  });

  it("nunca escrito y nunca ubicable: manda al botón de subir", () => {
    const r = dondeReescribir({
      filas: [],
      idxId: IDX_ID,
      idCotizacion: "abc",
      driveFila: null,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain("Subir a la planilla");
  });
});
