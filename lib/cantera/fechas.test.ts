import { describe, it, expect } from "vitest";
import { leerFecha, recortarAlUltimoDiaDelMes } from "./fechas";

describe("leerFecha", () => {
  it("una fecha normal pasa, y vacío es 'sin fecha'", () => {
    expect(leerFecha("2026-10-16", "carga")).toEqual({ valor: "2026-10-16" });
    expect(leerFecha("", "carga")).toEqual({ valor: null });
    expect(leerFecha(null, "carga")).toEqual({ valor: null });
  });
  it("el año tipeado de a dos cifras (0026) se rechaza con un mensaje, no se guarda", () => {
    const r = leerFecha("0026-10-16", "carga de la voladura");
    expect(r.valor).toBeUndefined();
    expect(r.error).toMatch(/año 0026/);
  });
  it("un día que no existe se rechaza", () => {
    expect(leerFecha("2026-02-30", "voladura").error).toMatch(/no existe/);
    expect(leerFecha("2026-13-01", "voladura").error).toMatch(/no existe/);
  });
  it("lo que no tiene forma de fecha se rechaza", () => {
    expect(leerFecha("16/10/2026", "voladura").error).toMatch(/no es válida/);
    expect(leerFecha(46311, "voladura").error).toMatch(/no es válida/);
  });
});

describe("recortarAlUltimoDiaDelMes", () => {
  it("el 31 de un mes de 30 días pasa a ser el 30, que es lo que la base acepta", () => {
    expect(recortarAlUltimoDiaDelMes("2026-11-31")).toBe("2026-11-30");
    expect(recortarAlUltimoDiaDelMes("2026-04-31")).toBe("2026-04-30");
  });

  it("febrero respeta los años bisiestos", () => {
    expect(recortarAlUltimoDiaDelMes("2026-02-31")).toBe("2026-02-28");
    expect(recortarAlUltimoDiaDelMes("2028-02-31")).toBe("2028-02-29");
  });

  it("una fecha válida no se toca", () => {
    expect(recortarAlUltimoDiaDelMes("2026-10-31")).toBe("2026-10-31");
    expect(recortarAlUltimoDiaDelMes("2026-11-15")).toBe("2026-11-15");
    expect(recortarAlUltimoDiaDelMes("2026-11-30")).toBe("2026-11-30");
  });

  it("lo que no tiene forma de fecha pasa tal cual", () => {
    expect(recortarAlUltimoDiaDelMes("")).toBe("");
    expect(recortarAlUltimoDiaDelMes("mañana")).toBe("mañana");
  });
});
