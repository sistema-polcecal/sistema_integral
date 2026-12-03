import { describe, it, expect } from "vitest";
import { periodoDelInforme } from "./informePeriodo";

describe("periodoDelInforme", () => {
  it("un mes completo se llama «INFORME CANTERA - MES AÑO», en mayúsculas", () => {
    const p = periodoDelInforme("2026-10-01", "2026-10-31");
    expect(p.nombreDelArchivo).toBe("INFORME CANTERA - OCTUBRE 2026");
    expect(p.tituloDelEncabezado).toBe("INFORME DE CANTERA - OCTUBRE 2026");
    expect(p.palabra).toBe("mes");
  });

  it("el nombre sale del mes del informe, no del de hoy", () => {
    expect(periodoDelInforme("2026-02-01", "2026-02-28").nombreDelArchivo).toBe("INFORME CANTERA - FEBRERO 2026");
    expect(periodoDelInforme("2025-12-01", "2025-12-31").nombreDelArchivo).toBe("INFORME CANTERA - DICIEMBRE 2025");
  });

  it("un mes de 30 días con el hasta en 31 —como lo arma rangoDelMes— sigue siendo ese mes", () => {
    expect(periodoDelInforme("2026-11-01", "2026-11-31").nombreDelArchivo).toBe("INFORME CANTERA - NOVIEMBRE 2026");
  });

  it("un período a mano se nombra por sus fechas, sin barras en el nombre del archivo", () => {
    const p = periodoDelInforme("2026-10-01", "2026-10-15");
    expect(p.nombreDelArchivo).toBe("INFORME CANTERA - 01-10-2026 a 15-10-2026");
    expect(p.tituloDelEncabezado).toBe("INFORME DE CANTERA - 01/10/2026 a 15/10/2026");
    expect(p.palabra).toBe("período");
  });
});
