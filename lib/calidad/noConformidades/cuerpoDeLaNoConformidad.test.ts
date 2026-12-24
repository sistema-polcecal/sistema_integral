import { describe, expect, it } from "vitest";
import {
  validarCierre,
  validarCorreccion,
  validarQueja,
} from "./cuerpoDeLaNoConformidad";

const quejaMinima = { cliente: "Techflex", descripcion: "Vino con grumos" };

describe("validarQueja", () => {
  it("acepta cliente, descripción y producto", () => {
    const r = validarQueja({ ...quejaMinima, producto_id: "11111111-1111-4111-8111-111111111111" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.queja.cliente).toBe("Techflex");
  });

  // REG-T-15: todos los campos faltantes a la vez, no de a uno.
  it("informa todos los problemas juntos y en castellano", () => {
    const r = validarQueja({});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores).toEqual([
        "Falta el cliente que reclamó.",
        "Falta decir qué pasó.",
      ]);
    }
  });

  it("sin cliente no pasa: una queja externa se ancla en quién reclamó", () => {
    const r = validarQueja({ descripcion: "Vino con grumos" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual(["Falta el cliente que reclamó."]);
  });

  it("sin descripción no pasa", () => {
    const r = validarQueja({ cliente: "Techflex" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual(["Falta decir qué pasó."]);
  });

  // Los tres campos del despacho son texto suelto a propósito: hoy no se
  // cruzan con nada, así que exigirlos sería exigir un dato que no sirve.
  it("acepta remito y fecha de carga vacíos", () => {
    const r = validarQueja(quejaMinima);
    expect(r.ok).toBe(true);
    if (r.ok) expect([r.queja.remito, r.queja.fecha_carga]).toEqual([null, null]);
  });

  it("recorta los espacios de cliente y remito", () => {
    const r = validarQueja({ ...quejaMinima, cliente: "  Techflex  ", remito: " 0001-77045 " });
    expect(r.ok).toBe(true);
    if (r.ok) expect([r.queja.cliente, r.queja.remito]).toEqual(["Techflex", "0001-77045"]);
  });

  // Un cliente de puros espacios no es un cliente.
  it("un cliente en blanco se trata como ausente", () => {
    const r = validarQueja({ cliente: "   ", descripcion: "algo" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual(["Falta el cliente que reclamó."]);
  });

  it("una fecha de carga con forma rara no pasa", () => {
    const r = validarQueja({ ...quejaMinima, fecha_carga: "10/11/2026" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual(["La fecha de carga tiene que ser AAAA-MM-DD."]);
  });
});

describe("validarCierre", () => {
  // Un cierre vacío afirma que se intervino. Es el anti-goal del spec.
  it("sin que_se_hizo no pasa", () => {
    expect(validarCierre({})).toEqual({ ok: false, errores: ["Falta decir qué se hizo."] });
  });

  it("con que_se_hizo en blanco tampoco pasa", () => {
    expect(validarCierre({ que_se_hizo: "   " })).toEqual({
      ok: false,
      errores: ["Falta decir qué se hizo."],
    });
  });

  it("con que_se_hizo pasa y lo recorta", () => {
    expect(validarCierre({ que_se_hizo: "  Se reprocesó el lote  " })).toEqual({
      ok: true,
      cierre: { que_se_hizo: "Se reprocesó el lote" },
    });
  });
});

describe("validarCorreccion", () => {
  it("acepta cambiar qué se hizo y cuándo se respondió", () => {
    const r = validarCorreccion({ que_se_hizo: "Se habló con el cliente", respondida_el: "2026-12-20" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.correccion.respondida_el).toBe("2026-12-20");
  });

  // Cerrar es su propia acción, con su propia regla. Si corregir pudiera
  // escribir `estado`, se cerraría sin decir qué se hizo por la puerta de al
  // lado — que es justo lo que el check de la tabla y validarCierre frenan.
  it("no deja tocar el estado", () => {
    const r = validarCorreccion({ estado: "cerrada" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores).toEqual(["Sobra: estado."]);
  });

  it("un cuerpo vacío es una corrección que no cambia nada, y pasa", () => {
    const r = validarCorreccion({});
    expect(r.ok).toBe(true);
  });
});
