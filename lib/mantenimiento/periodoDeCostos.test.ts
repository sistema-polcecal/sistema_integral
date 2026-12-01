import { describe, it, expect } from "vitest";
import { periodoDeCostos } from "./periodoDeCostos";

describe("el período que mira la pantalla de costos", () => {
  it("sin nada pedido, los últimos doce meses calendario", () => {
    expect(periodoDeCostos({}, "2026-11-30")).toEqual({
      desde: "2025-12-01",
      hasta: "2026-11-30",
    });
  });

  it("un texto que no es fecha cae al período por defecto", () => {
    expect(periodoDeCostos({ desde: "hola" }, "2026-11-30").desde).toBe("2025-12-01");
  });

  it("un mes 13 cae al período por defecto", () => {
    expect(periodoDeCostos({ desde: "2026-13-01" }, "2026-11-30").desde).toBe("2025-12-01");
  });

  it("un día 32 cae al período por defecto", () => {
    expect(periodoDeCostos({ desde: "2026-02-32" }, "2026-11-30").desde).toBe("2025-12-01");
  });

  it("desde posterior a hasta cae al período por defecto", () => {
    expect(periodoDeCostos({ desde: "2026-11-01", hasta: "2026-01-01" }, "2026-11-30").desde).toBe(
      "2025-12-01"
    );
  });

  it("un período válido se respeta", () => {
    expect(periodoDeCostos({ desde: "2026-01-01", hasta: "2026-03-31" }, "2026-11-30")).toEqual({
      desde: "2026-01-01",
      hasta: "2026-03-31",
    });
  });

  it("desde igual a hasta es un período válido de un día", () => {
    expect(periodoDeCostos({ desde: "2026-03-05", hasta: "2026-03-05" }, "2026-11-30")).toEqual({
      desde: "2026-03-05",
      hasta: "2026-03-05",
    });
  });

  it("con sólo uno de los dos no se inventa el otro: cae al período por defecto", () => {
    // Medio período es una pregunta a medias, y adivinar la otra punta sería
    // mostrar un número que nadie pidió.
    expect(periodoDeCostos({ desde: "2026-01-01" }, "2026-11-30")).toEqual({
      desde: "2025-12-01",
      hasta: "2026-11-30",
    });
  });

  it("el año nuevo no rompe el cálculo de los doce meses", () => {
    expect(periodoDeCostos({}, "2026-01-15")).toEqual({
      desde: "2025-02-01",
      hasta: "2026-01-15",
    });
  });
});
