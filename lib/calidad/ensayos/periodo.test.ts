import { describe, expect, it } from "vitest";
import {
  comoSeLeeElPeriodo,
  mesesParaElegir,
  periodoDeLaUrl,
  DIAS_POR_OMISION,
} from "./periodo";

const HOY = "2026-12-17";

describe("periodoDeLaUrl", () => {
  it("sin nada, deja la ventana que la pantalla ya tenía", () => {
    const p = periodoDeLaUrl({}, HOY);
    expect(p.clave).toBe("doce-meses");
    expect(p.desde).toBe("2025-12-17");
    // Sin techo: una muestra cargada con la fecha de mañana tiene que verse
    // en algún lado para poder corregirla.
    expect(p.hasta).toBeNull();
    expect(DIAS_POR_OMISION).toBe(365);
  });

  it("un mes son sus dos extremos, el último día incluido", () => {
    expect(periodoDeLaUrl({ mes: "2026-11" }, HOY)).toEqual({
      desde: "2026-11-01",
      hasta: "2026-11-30",
      clave: "2026-11",
    });
  });

  it("febrero de un año bisiesto termina el 29", () => {
    expect(periodoDeLaUrl({ mes: "2024-02" }, HOY).hasta).toBe("2024-02-29");
  });

  it("«todo» no pone piso ni techo", () => {
    expect(periodoDeLaUrl({ periodo: "todo" }, HOY)).toEqual({
      desde: null,
      hasta: null,
      clave: "todo",
    });
  });

  it("toma dos fechas sueltas", () => {
    expect(periodoDeLaUrl({ desde: "2026-11-03", hasta: "2026-11-09" }, HOY)).toEqual({
      desde: "2026-11-03",
      hasta: "2026-11-09",
      clave: "entre",
    });
  });

  it("acepta una sola punta", () => {
    expect(periodoDeLaUrl({ desde: "2026-11-03" }, HOY)).toEqual({
      desde: "2026-11-03",
      hasta: null,
      clave: "entre",
    });
    expect(periodoDeLaUrl({ hasta: "2026-11-03" }, HOY)).toEqual({
      desde: null,
      hasta: "2026-11-03",
      clave: "entre",
    });
  });

  it("dos fechas al revés se dan vuelta, en vez de no traer nada", () => {
    // Un rango con el piso más alto que el techo devuelve cero filas, y una
    // pantalla vacía se lee como «no se ensayó nada».
    expect(periodoDeLaUrl({ desde: "2026-11-09", hasta: "2026-11-03" }, HOY)).toEqual({
      desde: "2026-11-03",
      hasta: "2026-11-09",
      clave: "entre",
    });
  });

  it("el mes le gana a las dos fechas cuando llegan juntos", () => {
    const p = periodoDeLaUrl({ mes: "2026-11", desde: "2026-01-01", hasta: "2026-01-31" }, HOY);
    expect(p.clave).toBe("2026-11");
  });

  it("lo que no se entiende se descarta y cae al período de siempre", () => {
    // Esta pantalla sólo lee: un 400 por un enlace viejo dejaría sin
    // indicadores a quien no escribió esa URL.
    for (const params of [
      { desde: "noviembre" },
      { desde: "2026-02-30" },
      { mes: "2026-13" },
      { mes: "2026-11-03" },
      { periodo: "siempre" },
    ]) {
      expect(periodoDeLaUrl(params, HOY).clave).toBe("doce-meses");
    }
  });

  it("una punta rota no se lleva puesta a la otra", () => {
    expect(periodoDeLaUrl({ desde: "2026-11-03", hasta: "nunca" }, HOY)).toEqual({
      desde: "2026-11-03",
      hasta: null,
      clave: "entre",
    });
  });
});

describe("comoSeLeeElPeriodo", () => {
  it("nombra el mes en castellano", () => {
    expect(comoSeLeeElPeriodo(periodoDeLaUrl({ mes: "2026-11" }, HOY))).toBe("noviembre de 2026");
  });

  it("dice las dos puntas, o la que haya", () => {
    const entre = (desde?: string, hasta?: string) =>
      comoSeLeeElPeriodo(periodoDeLaUrl({ desde, hasta }, HOY));
    expect(entre("2026-11-03", "2026-11-09")).toBe("del 03/11/2026 al 09/11/2026");
    expect(entre("2026-11-03", undefined)).toBe("desde el 03/11/2026");
    expect(entre(undefined, "2026-11-09")).toBe("hasta el 09/11/2026");
  });

  it("los dos períodos con nombre", () => {
    expect(comoSeLeeElPeriodo(periodoDeLaUrl({ periodo: "todo" }, HOY))).toBe("todo el historial");
    expect(comoSeLeeElPeriodo(periodoDeLaUrl({}, HOY))).toBe("los últimos 365 días");
  });
});

describe("mesesParaElegir", () => {
  it("va del mes de hoy al de la primera muestra, del más nuevo al más viejo", () => {
    expect(mesesParaElegir("2026-10-06", HOY)).toEqual(["2026-12", "2026-11", "2026-10"]);
  });

  it("cruza el fin de año sin saltearse diciembre ni enero", () => {
    expect(mesesParaElegir("2025-11-20", "2026-02-03")).toEqual([
      "2026-02",
      "2026-01",
      "2025-12",
      "2025-11",
    ]);
  });

  it("incluye los meses sin ninguna muestra, que son los que hay que poder preguntar", () => {
    expect(mesesParaElegir("2026-09-01", "2026-12-17")).toContain("2026-10");
  });

  it("todo en el mismo mes da un solo mes", () => {
    expect(mesesParaElegir("2026-12-01", HOY)).toEqual(["2026-12"]);
  });

  it("sin muestras no hay meses que ofrecer", () => {
    expect(mesesParaElegir(null, HOY)).toEqual([]);
  });

  it("una primera muestra con fecha futura no devuelve una lista vacía", () => {
    // Pasa con un dedazo en el año. Sin esto el `while` no entra nunca y el
    // selector se queda sin meses justo cuando hay un dato que corregir.
    expect(mesesParaElegir("2027-05-01", HOY)).toEqual(["2026-12"]);
  });
});
