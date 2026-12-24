import { describe, expect, it } from "vitest";
import { pisaLaIntervencion } from "./intervencion";

describe("pisaLaIntervencion", () => {
  // Escribirla por primera vez no destruye nada.
  it("no pisa cuando antes no había nada", () => {
    expect(pisaLaIntervencion(null, "Se reprocesó el lote")).toBe(false);
  });

  it("pisa cuando había texto y el nuevo es otro", () => {
    expect(pisaLaIntervencion("Se avisó al cliente", "Se reprocesó el lote")).toBe(true);
  });

  it("no pisa cuando el texto no cambió", () => {
    expect(pisaLaIntervencion("Se avisó al cliente", "Se avisó al cliente")).toBe(false);
  });

  // `undefined` es «no lo toques»; `null` es «vacialo», que sí destruye.
  it("un campo que no vino no pisa nada", () => {
    expect(pisaLaIntervencion("Se avisó al cliente", undefined)).toBe(false);
  });

  it("vaciar un texto que había sí pisa", () => {
    expect(pisaLaIntervencion("Se avisó al cliente", null)).toBe(true);
  });

  // Ésta es la que faltaba y por la que existe el archivo: la rama de cerrar
  // escribía `que_se_hizo` sin pasar por acá, así que el mismo destrozo
  // dejaba rastro por un botón y no por el otro.
  it("cerrar con un texto distinto del que había también pisa", () => {
    expect(pisaLaIntervencion("Se reprocesó el lote", "otra cosa")).toBe(true);
  });
});
