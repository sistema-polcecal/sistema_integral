import { describe, expect, it } from "vitest";
import { TOPE_DE_DESTINATARIOS, leerDestinatarios } from "./destinatarios";

describe("leerDestinatarios", () => {
  it("separa por comas, puntos y comas y espacios", () => {
    expect(leerDestinatarios("a@polcecal.com, b@polcecal.com;c@polcecal.com")).toEqual({
      ok: true,
      destinatarios: ["a@polcecal.com", "b@polcecal.com", "c@polcecal.com"],
    });
  });

  it("sin nada adentro no pasa", () => {
    expect(leerDestinatarios("   ")).toEqual({
      ok: false,
      error: "Falta a quién mandárselo.",
    });
  });

  // Mandar afuera no se intenta con algo que no es una dirección: el error
  // vuelve antes, diciendo cuál, en vez de un fallo del Apps Script.
  it("algo que no es una dirección no pasa, y lo nombra", () => {
    expect(leerDestinatarios("a@polcecal.com, juan")).toEqual({
      ok: false,
      error: "«juan» no parece una dirección de correo.",
    });
  });

  // Un tope chico es el freno contra pegar una lista entera sin querer.
  it("más del tope no pasa", () => {
    const muchos = Array.from({ length: TOPE_DE_DESTINATARIOS + 1 }, (_, i) => `a${i}@x.com`);
    expect(leerDestinatarios(muchos.join(","))).toEqual({
      ok: false,
      error: `No se puede mandar a más de ${TOPE_DE_DESTINATARIOS} personas por vez.`,
    });
  });

  it("justo el tope sí pasa", () => {
    const justos = Array.from({ length: TOPE_DE_DESTINATARIOS }, (_, i) => `a${i}@x.com`);
    expect(leerDestinatarios(justos.join(",")).ok).toBe(true);
  });

  it("una dirección repetida entra una sola vez", () => {
    expect(leerDestinatarios("a@x.com, a@x.com")).toEqual({
      ok: true,
      destinatarios: ["a@x.com"],
    });
  });

  it("lo que no es texto no pasa", () => {
    expect(leerDestinatarios(undefined).ok).toBe(false);
  });
});
