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
  it("una fecha repetida en la URL llega como arreglo y cae al período por defecto", () => {
    // `?desde=2026-01-01&desde=2026-05-01` le da a Next un arreglo, no un
    // texto. La forma de fecha la pasaba igual —un regex sobre un arreglo de un
    // elemento compara su texto— y el arreglo seguXa viaje hasta el dominio de
    // Odoo.
    expect(periodoDeCostos({ desde: ["2026-01-01", "2026-05-01"], hasta: "2026-06-01" }, "2026-11-30")).toEqual({
      desde: "2025-12-01",
      hasta: "2026-11-30",
    });
  });

  it("un arreglo de un solo elemento también cae al período por defecto", () => {
    expect(periodoDeCostos({ desde: ["2026-01-01"], hasta: ["2026-06-01"] }, "2026-11-30")).toEqual({
      desde: "2025-12-01",
      hasta: "2026-11-30",
    });
  });

  it("un período de décadas se recorta a los últimos sesenta meses", () => {
    // Una columna por mes: sin tope, `?desde=0001-01-01` son 1.200 columnas y
    // una consulta a Odoo que no termina. Se conserva el `hasta` pedido, que es
    // la punta que la persona miraba.
    expect(periodoDeCostos({ desde: "2001-01-01", hasta: "2026-11-30" }, "2026-11-30")).toEqual({
      desde: "2021-12-01",
      hasta: "2026-11-30",
    });
  });

  it("sesenta meses justos se respetan enteros", () => {
    expect(periodoDeCostos({ desde: "2021-12-01", hasta: "2026-11-30" }, "2026-11-30")).toEqual({
      desde: "2021-12-01",
      hasta: "2026-11-30",
    });
  });
});
