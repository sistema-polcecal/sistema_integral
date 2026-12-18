import { describe, it, expect } from "vitest";
import { soloLasUsables } from "./catalogos";

const j = (id: string, activo: boolean) => ({ id, nombre: id.toUpperCase(), activo });

describe("soloLasUsables", () => {
  it("deja pasar las activas", () => {
    expect(soloLasUsables([j("a", true), j("b", true)], new Set()).map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("saca las inactivas que nadie usa", () => {
    expect(soloLasUsables([j("a", true), j("vieja", false)], new Set()).map((x) => x.id)).toEqual(["a"]);
  });

  it("deja pasar una inactiva si alguna fila de la semana la usa", () => {
    // El caso que importa: se desactiva una jornada y las filas que la tenían
    // siguen apuntándola. Si no viaja, el desplegable no tiene su opción, el
    // renglón se lee como «sin cargar» y reguardarlo por otra cosa lo pisa.
    const usables = soloLasUsables([j("a", true), j("vieja", false)], new Set(["vieja"]));
    expect(usables.map((x) => x.id)).toEqual(["a", "vieja"]);
  });

  it("no inventa una fila para un id usado que no está en el catálogo", () => {
    expect(soloLasUsables([j("a", true)], new Set(["fantasma"])).map((x) => x.id)).toEqual(["a"]);
  });
});
