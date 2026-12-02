import { describe, it, expect } from "vitest";
import { leerFecha } from "./fechas";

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
