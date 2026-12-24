import { describe, it, expect } from "vitest";
import { otSinCosto, sinPersonas } from "./loQueVeElLimitado";
import { textoDeRepuesto } from "./costoEnRepuesto";

describe("otSinCosto", () => {
  it("saca la columna y deja el resto igual", () => {
    expect(otSinCosto({ id: "ot-1", costo: 920000, repuesto: null, horas: 4 }))
      .toEqual({ id: "ot-1", repuesto: null, horas: 4 });
  });

  it("saca también el monto que el cuaderno escribió en repuesto", () => {
    const repuesto = textoDeRepuesto(240000, "2 parches de 200");
    expect(otSinCosto({ costo: 240000, repuesto })).toEqual({ repuesto: "2 parches de 200" });
    expect(otSinCosto({ costo: 240000, repuesto: textoDeRepuesto(240000, null) }))
      .toEqual({ repuesto: null });
  });

  it("entiende el costo aunque llegue como texto", () => {
    expect(otSinCosto({ costo: "240000", repuesto: "Empalme ($240.000)" }))
      .toEqual({ repuesto: "Empalme" });
  });

  it("sin costo no toca el repuesto, ni inventa la columna", () => {
    expect(otSinCosto({ costo: null, repuesto: "Paño (RI 230)" })).toEqual({ repuesto: "Paño (RI 230)" });
    expect(otSinCosto({ costo: 5000 })).toEqual({});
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
