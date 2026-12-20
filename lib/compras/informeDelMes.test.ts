import { describe, it, expect } from "vitest";
import { bordesDelMes, mesAnterior, nombreDelMes } from "./informeDelMes";

/*
 * Las tres son de calendario y las tres se rompen en el mismo lugar: diciembre.
 * Un `mes + 1` sin pensar da el mes 13 y el filtro deja de traer nada, que es
 * un informe vacío sin ningún error.
 */
describe("bordesDelMes", () => {
  it("va del día 1 al día 1 del siguiente", () => {
    expect(bordesDelMes("2026-11")).toEqual({ desde: "2026-11-01", hasta: "2026-12-01" });
  });

  it("diciembre termina en enero del año que viene", () => {
    expect(bordesDelMes("2026-12")).toEqual({ desde: "2026-12-01", hasta: "2027-01-01" });
  });

  it("un mes de un dígito lleva su cero", () => {
    expect(bordesDelMes("2026-08").hasta).toBe("2026-09-01");
  });
});

describe("mesAnterior", () => {
  it("resta uno", () => {
    expect(mesAnterior("2026-11")).toBe("2026-10");
  });

  it("enero vuelve a diciembre del año pasado", () => {
    expect(mesAnterior("2026-01")).toBe("2025-12");
  });

  it("conserva el cero a la izquierda", () => {
    expect(mesAnterior("2026-10")).toBe("2026-09");
  });
});

describe("nombreDelMes", () => {
  it("lo escribe en castellano y en minúscula", () => {
    expect(nombreDelMes("2026-11")).toBe("noviembre de 2026");
  });

  /*
   * El mes 1 es enero y no febrero. El error clásico —leer el número como
   * índice de un array— sale en el informe como un título equivocado que nadie
   * revisa, porque el resto de los números están bien.
   */
  it("el 01 es enero y el 12 es diciembre", () => {
    expect(nombreDelMes("2026-01")).toBe("enero de 2026");
    expect(nombreDelMes("2026-12")).toBe("diciembre de 2026");
  });
});
