import { describe, expect, it } from "vitest";
import { DIAS_DE_LA_VENTANA, textoDeLaVentana, ventanaDe } from "./muestrasCercanas";

describe("ventanaDe", () => {
  it("abre tres días para cada lado", () => {
    expect(ventanaDe("2026-11-10")).toEqual({
      desde: "2026-11-07",
      hasta: "2026-11-13",
      dias: 3,
    });
  });

  it("cruza el fin de mes sin romperse", () => {
    expect(ventanaDe("2026-12-01").desde).toBe("2026-11-28");
    expect(ventanaDe("2026-11-29").hasta).toBe("2026-12-02");
  });

  // Marzo de 2027 no es bisiesto: el 1 menos tres días es el 26 de febrero.
  it("cruza el fin de año y el de febrero", () => {
    expect(ventanaDe("2027-01-02").desde).toBe("2026-12-30");
    expect(ventanaDe("2027-03-01").desde).toBe("2027-02-26");
  });

  it("acepta otra cantidad de días", () => {
    expect(ventanaDe("2026-11-10", 7)).toEqual({
      desde: "2026-11-03",
      hasta: "2026-11-17",
      dias: 7,
    });
  });

  // Con el día exacto, una de cada tres quejas no encuentra nada (medición 5
  // del spec). Cero días tiene que seguir siendo expresable igual.
  it("con cero días la ventana es el día solo", () => {
    expect(ventanaDe("2026-11-10", 0)).toEqual({
      desde: "2026-11-10",
      hasta: "2026-11-10",
      dias: 0,
    });
  });

  it("el valor por omisión es el que dice la constante", () => {
    expect(ventanaDe("2026-11-10").dias).toBe(DIAS_DE_LA_VENTANA);
    expect(DIAS_DE_LA_VENTANA).toBe(3);
  });
});

describe("textoDeLaVentana", () => {
  // Un listado que no nombra su ventana invita a leerlo como "todas las
  // muestras del producto".
  it("dice el rango en castellano", () => {
    expect(textoDeLaVentana(ventanaDe("2026-11-10"))).toBe(
      "del 07/11/2026 al 13/11/2026"
    );
  });

  it("con cero días dice el día y no un rango de un día a sí mismo", () => {
    expect(textoDeLaVentana(ventanaDe("2026-11-10", 0))).toBe("del 10/11/2026");
  });
});
