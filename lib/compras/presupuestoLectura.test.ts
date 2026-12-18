import { describe, expect, it } from "vitest";
import { normalizarRenglones, rescatarDelTexto } from "./presupuestoLectura";

describe("normalizarRenglones", () => {
  it("el precio viaja como texto y lo convierte numerosDelRenglon", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Ficha macho 32A", cantidad: "4", precio_unitario: "16.809,03", iva: "21", moneda: "ARS" },
    ]});
    expect(renglones[0].precio_unitario).toBe(16809.03);
    expect(renglones[0].iva).toBe(0.21);
    expect(renglones[0].dudoso).toBe(false);
  });

  it("un precio que no se pudo leer queda dudoso y SIN número", () => {
    const { renglones, problemas } = normalizarRenglones({ renglones: [
      { descripcion: "Prensacable PG-16", cantidad: "10", precio_unitario: "3.9OO", iva: "21", moneda: "ARS" },
    ]});
    expect(renglones[0].dudoso).toBe(true);
    expect(renglones[0].precio_unitario).toBeNull();
    expect(renglones[0].loQueDecia).toContain("3.9OO");
    expect(problemas.join(" ")).toMatch(/no es un número/);
  });

  it("un IVA ilegible no vale cero: viaja en null para que la pantalla lo pida", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Cable", cantidad: "2", precio_unitario: "100", iva: "veintiuno", moneda: "ARS" },
    ]});
    expect(renglones[0].dudoso).toBe(true);
    expect(renglones[0].iva).toBeNull();
  });

  it("el «%» pegado al número es el caso real: «21%» no es 0", () => {
    // El modelo copia el signo del papel y `numeroDeCampo` lo rechaza. Es el
    // renglón que entraba a IVA 0 y ganaba la comparativa por un 21%.
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Cable", cantidad: "2", precio_unitario: "100", iva: "21%", moneda: "ARS" },
    ]});
    expect(renglones[0].iva).toBeNull();
    expect(renglones[0].loQueDecia).toContain("21%");
    // Y el precio sí se leyó: el renglón es dudoso por el IVA, no por él.
    expect(renglones[0].precio_unitario).toBe(100);
  });

  it("un IVA que el papel no nombra sí vale cero, y el renglón no es dudoso", () => {
    // «Vacío» y «no se entendió» son dos cosas distintas: sólo la segunda
    // queda sin número.
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Cable", cantidad: "2", precio_unitario: "100", iva: null, descuento: null, moneda: "ARS" },
    ]});
    expect(renglones[0].iva).toBe(0);
    expect(renglones[0].descuento).toBe(0);
    expect(renglones[0].dudoso).toBe(false);
  });

  it("un descuento ilegible tampoco vale cero", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Cable", cantidad: "2", precio_unitario: "100", descuento: "10 %", iva: "21", moneda: "ARS" },
    ]});
    expect(renglones[0].descuento).toBeNull();
    expect(renglones[0].iva).toBe(0.21);
  });

  it("una moneda que no es ARS se conserva tal cual, y NO es un renglón dudoso", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Rodamiento SKF", cantidad: "1", precio_unitario: "1.200", iva: "21", moneda: "USD" },
    ]});
    expect(renglones[0].moneda).toBe("USD");
    expect(renglones[0].precio_unitario).toBe(1200);
    // `dudoso` quiere decir «no se pudo leer el número», no «está en otra
    // moneda». Un presupuesto en dólares es legítimo y su número se leyó bien;
    // lo que no puede pasar es que la moneda se pierda de vista, y de eso se
    // ocupa la pantalla (Tarea 6).
    expect(renglones[0].dudoso).toBe(false);
  });

  it("sin moneda en el papel asume ARS", () => {
    const { renglones } = normalizarRenglones({ renglones: [
      { descripcion: "Cable", cantidad: "2", precio_unitario: "100", iva: "21", moneda: null },
    ]});
    expect(renglones[0].moneda).toBe("ARS");
  });

  it("sin renglones devuelve lista vacía y lo dice", () => {
    const { renglones, problemas } = normalizarRenglones({ renglones: [] });
    expect(renglones).toEqual([]);
    expect(problemas.join(" ")).toMatch(/no se encontró ningún renglón/i);
  });
});

describe("rescatarDelTexto", () => {
  it("rescata la lista cuando un solo renglón no valida contra el esquema", () => {
    const r = rescatarDelTexto('{"renglones":[{"descripcion":"A","precio_unitario":"100"},{"nada":1}]}');
    expect(r.esJson).toBe(true);
    expect(r.renglones).toHaveLength(2);
    expect(r.renglones[1].dudoso).toBe(true);
  });

  it("sobre prosa dice que no hay nada que rescatar", () => {
    expect(rescatarDelTexto("No puedo leer esta imagen.").esJson).toBe(false);
  });
});
