import { describe, expect, it } from "vitest";
import {
  materiaPrimaValida,
  materiasDesdeTexto,
  normalizarMateriasPrimas,
} from "./materiasPrimas";

const DE_FILLER_1 = ["Chocolata", "Caliza", "Dolomita"];

describe("normalizarMateriasPrimas", () => {
  it("limpia los bordes y descarta los vacíos", () => {
    expect(normalizarMateriasPrimas([" Chocolata ", "", "   ", "Caliza"]).materias).toEqual([
      "Chocolata",
      "Caliza",
    ]);
  });

  it("no reordena: el orden es el del desplegable y no el alfabeto", () => {
    // Las mallas sí se ordenan, porque tienen un orden físico. Un material no.
    expect(normalizarMateriasPrimas(["Dolomita", "Caliza", "Chocolata"]).materias).toEqual([
      "Dolomita",
      "Caliza",
      "Chocolata",
    ]);
  });

  it("el repetido se mide sin mayúsculas ni espacios, y gana la primera forma", () => {
    expect(normalizarMateriasPrimas(["Dolomita", "dolomita ", "DOLOMITA"]).materias).toEqual([
      "Dolomita",
    ]);
  });

  it("rechaza lo que no es texto y lo que es un párrafo", () => {
    expect(normalizarMateriasPrimas([42]).problema).toBeTruthy();
    expect(normalizarMateriasPrimas(["x".repeat(41)]).problema).toBeTruthy();
    expect(normalizarMateriasPrimas(["x".repeat(40)]).problema).toBeUndefined();
  });

  it("lo que no es una lista no es un error: es ninguna", () => {
    expect(normalizarMateriasPrimas(undefined)).toEqual({ materias: [] });
    expect(normalizarMateriasPrimas("Chocolata")).toEqual({ materias: [] });
  });
});

describe("materiasDesdeTexto", () => {
  it("separa por coma y por punto y coma", () => {
    expect(materiasDesdeTexto("Chocolata, Caliza; Dolomita").materias).toEqual(DE_FILLER_1);
  });

  it("NO separa por espacios: un material puede llamarse «Caliza galpón»", () => {
    // Es la diferencia con el campo de las mallas, donde el espacio sí separa.
    expect(materiasDesdeTexto("Caliza galpón, Chocolata 0-2").materias).toEqual([
      "Caliza galpón",
      "Chocolata 0-2",
    ]);
  });

  it("un campo vacío deja la lista vacía", () => {
    expect(materiasDesdeTexto("  ").materias).toEqual([]);
    expect(materiasDesdeTexto(",,;").materias).toEqual([]);
  });
});

describe("materiaPrimaValida", () => {
  it("vacío es null y es válido: la muestra puede cargarse sin saberlo", () => {
    for (const vacio of [null, undefined, "", "   "]) {
      expect(materiaPrimaValida(vacio, DE_FILLER_1)).toEqual({ materia: null });
    }
  });

  it("devuelve la forma declarada y no la que llegó", () => {
    // Sin esto la columna junta tres variantes del mismo material, que es
    // exactamente la enfermedad del Excel que este módulo reemplaza.
    expect(materiaPrimaValida("dolomita", DE_FILLER_1)).toEqual({ materia: "Dolomita" });
    expect(materiaPrimaValida("  CALIZA ", DE_FILLER_1)).toEqual({ materia: "Caliza" });
  });

  it("una que el producto no declara no entra, y el mensaje dice cuáles sí", () => {
    const r = materiaPrimaValida("Membranero", DE_FILLER_1);
    expect("problema" in r && r.problema).toContain("Chocolata, Caliza, Dolomita");
  });

  it("un producto que no declara ninguna rechaza cualquier valor", () => {
    // Fail-closed a propósito: es lo que sostiene que esto lo decida el
    // producto. Si se guardara igual, la lista del producto no decidiría nada.
    expect("problema" in materiaPrimaValida("Dolomita", [])).toBe(true);
    // Pero no pedir ninguna sigue estando bien.
    expect(materiaPrimaValida(null, [])).toEqual({ materia: null });
  });
});
