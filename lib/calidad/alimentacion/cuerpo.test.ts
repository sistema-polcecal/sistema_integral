import { describe, expect, it } from "vitest";
import { validarEnsayo } from "./cuerpo";

const bueno = {
  molino: "Filler 1",
  fecha: "2026-11-25",
  muestra_inicial_g: 377.45,
  retenidos: [{ abertura_mm: 25.4, retenido_g: 170.16 }],
};

describe("validarEnsayo", () => {
  it("acepta un ensayo mínimo", () => {
    const r = validarEnsayo(bueno);
    expect("problema" in r).toBe(false);
  });

  it("pide el molino, y sólo acepta los dos que existen", () => {
    expect(validarEnsayo({ ...bueno, molino: undefined })).toMatchObject({ problema: expect.stringMatching(/molino/i) });
    expect(validarEnsayo({ ...bueno, molino: "Filler 3" })).toMatchObject({ problema: expect.stringMatching(/molino/i) });
  });

  it("pide la fecha en formato ISO", () => {
    expect(validarEnsayo({ ...bueno, fecha: "25/11/2026" })).toMatchObject({ problema: expect.stringMatching(/fecha/i) });
  });

  it("pide una muestra inicial positiva", () => {
    expect(validarEnsayo({ ...bueno, muestra_inicial_g: 0 })).toMatchObject({ problema: expect.stringMatching(/muestra inicial/i) });
    expect(validarEnsayo({ ...bueno, muestra_inicial_g: -3 })).toMatchObject({ problema: expect.stringMatching(/muestra inicial/i) });
  });

  it("rechaza una abertura que no es de los doce tamices", () => {
    const r = validarEnsayo({ ...bueno, retenidos: [{ abertura_mm: 9.9, retenido_g: 1 }] });
    expect(r).toMatchObject({ problema: expect.stringMatching(/tamiz|abertura/i) });
  });

  it("vacío y cero son dos cosas distintas y las conserva", () => {
    const r = validarEnsayo({
      ...bueno,
      retenidos: [
        { abertura_mm: 25.4, retenido_g: 0 },
        { abertura_mm: 22.6, retenido_g: null },
      ],
    });
    if ("problema" in r) throw new Error(r.problema);
    expect(r.retenidos.find((x) => x.abertura_mm === 25.4)!.retenido_g).toBe(0);
    expect(r.retenidos.find((x) => x.abertura_mm === 22.6)!.retenido_g).toBeNull();
  });

  it("completa los doce tamices: los que no vinieron entran en null", () => {
    const r = validarEnsayo(bueno);
    if ("problema" in r) throw new Error(r.problema);
    expect(r.retenidos).toHaveLength(12);
  });

  it("rechaza un retenido negativo", () => {
    expect(
      validarEnsayo({ ...bueno, retenidos: [{ abertura_mm: 25.4, retenido_g: -1 }] })
    ).toMatchObject({ problema: expect.stringMatching(/negativ/i) });
  });
});
