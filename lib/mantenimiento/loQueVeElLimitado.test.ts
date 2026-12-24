import { describe, it, expect } from "vitest";
import { sinCostos, sinMontos, sinPersonas } from "./loQueVeElLimitado";

describe("sinMontos", () => {
  // Los primeros son textos de producción, medidos el 24/12/2026.
  it.each([
    ["$240,000.00", null],
    ["$190,000", null],
    ["$920,000", null],
    ["$1.142.000", null],
    ["Empalme ($680000)", "Empalme"],
    ["2 parches de 200 (vulcanizado $240000)", "2 parches de 200 (vulcanizado)"],
    ["1 parche de 200x200 ($190000)", "1 parche de 200x200"],
    ["Costo de materiales utilizados $52684.76", "Costo de materiales utilizados"],
    ["FRA ($96099.88 remito N° 00001-00000362)", "FRA (remito N° 00001-00000362)"],
    ["$ 240.000", null],
    ["Empalme $ 240.000 y 3 bulones", "Empalme y 3 bulones"],
    ["Empalme ($240.000) ($1.234,50)", "Empalme"],
    ["Empalme $1 142 000", "Empalme"],
    ["Bomba U$S 500", "Bomba"],
  ])("%s → %s", (texto, queda) => {
    expect(sinMontos(texto)).toBe(queda);
  });

  it("un texto sin montos vuelve idéntico", () => {
    for (const t of ["Paño de zaranda (RI 230)", "2 parches de 200x200  6206", ""]) {
      expect(sinMontos(t)).toBe(t);
    }
  });
});

describe("sinCostos", () => {
  it("saca la columna costo y los montos de repuesto, haya costo o no", () => {
    expect(sinCostos({ id: "ot-1", costo: 240000, repuesto: "$240,000.00", horas: 4 }))
      .toEqual({ id: "ot-1", repuesto: null, horas: 4 });
    expect(sinCostos({ costo: null, repuesto: "Empalme ($680000)" })).toEqual({ repuesto: "Empalme" });
  });

  it("llega a los ítems de un plan y a una orden embebida", () => {
    expect(sinCostos([{
      planificacion_diaria_items: [{ repuesto: "Empalme ($680000)", orden: 1 }],
      orden: { costo: 5, repuesto: null },
    }])).toEqual([{
      planificacion_diaria_items: [{ repuesto: "Empalme", orden: 1 }],
      orden: { repuesto: null },
    }]);
  });
});

describe("sinPersonas", () => {
  it("anula las personas, también adentro de los ítems de un plan", () => {
    const plan = {
      id: "p-1",
      created_by_user: { nombre: "Ana", apellido: "Paz" },
      planificacion_diaria_items: [
        { id: "i-1", assigned_user: { nombre: "Luis", apellido: "Sosa" }, assigned_name: "Luis" },
      ],
    };
    expect(sinPersonas(plan)).toEqual({
      id: "p-1",
      created_by_user: null,
      planificacion_diaria_items: [{ id: "i-1", assigned_user: null, assigned_name: "Luis" }],
    });
    // No toca lo que recibió.
    expect(plan.created_by_user.nombre).toBe("Ana");
  });

  it("deja lo demás como está", () => {
    const filas = [{ equipo: { code: "C1" }, horas: 3, fecha: null, ids: ["a"] }];
    expect(sinPersonas(filas)).toEqual(filas);
    expect(sinPersonas(null)).toBeNull();
  });
});
