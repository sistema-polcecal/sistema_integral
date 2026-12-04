// lib/calidad/alimentacion/guardadoAMedias.test.ts
import { describe, expect, it } from "vitest";
import { camposQueCambiaron, textoDeLoInconsistente } from "./guardadoAMedias";

const antes = { molino: "Filler 1", fecha: "2026-07-08", muestra_inicial_g: 200.41, observaciones: null as string | null };

describe("camposQueCambiaron", () => {
  it("sólo los que cambiaron de valor, con su nombre de pantalla", () => {
    expect(camposQueCambiaron(antes, { ...antes, muestra_inicial_g: 999 })).toEqual(["muestra inicial"]);
    expect(camposQueCambiaron(antes, { ...antes, molino: "Filler 2", fecha: "2026-07-09" })).toEqual(["molino", "fecha"]);
  });

  it("un campo que se mandó igual no cuenta, y un número de la base como texto tampoco", () => {
    expect(camposQueCambiaron(antes, { ...antes })).toEqual([]);
    expect(camposQueCambiaron({ ...antes, muestra_inicial_g: "200.41" as unknown as number }, antes)).toEqual([]);
  });

  it("vacío y null son lo mismo en observaciones", () => {
    expect(camposQueCambiaron(antes, { ...antes, observaciones: "" })).toEqual([]);
    expect(camposQueCambiaron(antes, { ...antes, observaciones: "nueva" })).toEqual(["observaciones"]);
  });
});

const base = {
  cambios: ["muestra inicial"],
  encabezadoDevuelto: false,
  pesosDevueltos: true,
  errorDeLosPesos: "canceling statement due to statement timeout",
  errorAlDevolverElEncabezado: "connection reset",
  errorAlDevolverLosPesos: null as string | null,
};

describe("textoDeLoInconsistente", () => {
  it("dice qué cambió de verdad, sin nombrar lo que no cambió", () => {
    const t = textoDeLoInconsistente(base);
    expect(t).toContain("muestra inicial");
    expect(t).not.toMatch(/fecha|observaciones|molino/);
  });

  it("incluye el molino cuando es lo que cambió", () => {
    expect(textoDeLoInconsistente({ ...base, cambios: ["molino", "fecha"] })).toMatch(/molino, fecha/);
  });

  it("trae los errores de la base sin traducir", () => {
    const t = textoDeLoInconsistente(base);
    expect(t).toContain("canceling statement due to statement timeout");
    expect(t).toContain("connection reset");
  });

  it("cambió la muestra y los pesos son los viejos: los porcentajes son falsos, y se dice", () => {
    expect(textoDeLoInconsistente(base)).toMatch(/son falsos/);
  });

  it("no afirma que los porcentajes son falsos si la muestra inicial no cambió", () => {
    const t = textoDeLoInconsistente({ ...base, cambios: ["fecha"] });
    expect(t).not.toMatch(/falsos/);
  });

  it("si no se pudieron devolver los pesos, dice que pueden ser los nuevos o los de antes", () => {
    const t = textoDeLoInconsistente({
      ...base,
      encabezadoDevuelto: true,
      pesosDevueltos: false,
      errorAlDevolverElEncabezado: null,
      errorAlDevolverLosPesos: "se cayó",
    });
    expect(t).toContain("se cayó");
    expect(t).toMatch(/nuevos o los de antes/);
    // La muestra se devolvió, pero los pesos pueden ser los nuevos: puede ser falso.
    expect(t).toMatch(/pueden ser falsos/);
    // Y no dice que el encabezado quedó cambiado, porque se devolvió.
    expect(t).not.toMatch(/Quedaron cambiados/);
  });

  it("si fallaron las dos devoluciones, nombra las dos", () => {
    const t = textoDeLoInconsistente({
      ...base,
      pesosDevueltos: false,
      errorAlDevolverLosPesos: "se cayó",
    });
    expect(t).toContain("connection reset");
    expect(t).toContain("se cayó");
    expect(t).toMatch(/pueden ser falsos/);
  });

  it("indica qué hacer y avisa de no usar «Probar de nuevo»", () => {
    const t = textoDeLoInconsistente(base);
    expect(t).toMatch(/Corregilo de nuevo/);
    expect(t).toMatch(/no uses «Probar de nuevo»/);
  });
});
