import { describe, expect, it } from "vitest";
import { avisoDeLaFechaDeLaMuestra } from "./fechaDeLaMuestra";

describe("avisoDeLaFechaDeLaMuestra", () => {
  const hoy = "2026-12-29";

  it("no dice nada de hoy ni de una fecha pasada", () => {
    expect(avisoDeLaFechaDeLaMuestra("2026-12-29", hoy)).toBeNull();
    expect(avisoDeLaFechaDeLaMuestra("2026-12-28", hoy)).toBeNull();
    // El histórico trae muestras de años atrás: son legítimas.
    expect(avisoDeLaFechaDeLaMuestra("2019-03-04", hoy)).toBeNull();
  });

  it("avisa el año mal tipeado, que es el caso que entró callado", () => {
    const aviso = avisoDeLaFechaDeLaMuestra("2030-01-15", hoy);
    expect(aviso).toContain("15/01/2030");
    expect(aviso).toContain("29/12/2026");
  });

  it("avisa también mañana", () => {
    expect(avisoDeLaFechaDeLaMuestra("2026-12-30", hoy)).not.toBeNull();
    // El cambio de año se compara bien como texto.
    expect(avisoDeLaFechaDeLaMuestra("2027-01-01", hoy)).not.toBeNull();
  });

  it("no opina de una fecha a medio tipear o vacía", () => {
    expect(avisoDeLaFechaDeLaMuestra("", hoy)).toBeNull();
    expect(avisoDeLaFechaDeLaMuestra("2030-01", hoy)).toBeNull();
    expect(avisoDeLaFechaDeLaMuestra("2030-01-15", "")).toBeNull();
  });
});
