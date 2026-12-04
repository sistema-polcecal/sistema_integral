// lib/calidad/alimentacion/pantalla.test.ts
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ensayos-2026-12-03.json";
import type { EnsayoDeLaBase, EstadoDeLaPlanilla } from "./consultas";
import {
  RENGLONES_DE_LOS_SEIS,
  cuerpoDelEnsayo,
  laFranja,
  losSeisPorMolino,
  porcentajeLegible,
  tablaDeUnMolino,
  valoresDeUnEnsayo,
  valoresVacios,
  vistaPrevia,
} from "./pantalla";
import { TAMICES } from "./tamices";
import { validarEnsayo } from "./cuerpo";
import { losSeis } from "./promedios";
import type { Molino } from "./tipos";

const base = (fixture.ensayos as EnsayoDeLaBase[]).map((e) => ({ ...e, sheets_pendiente: false }));
const de = (m: Molino) => base.filter((e) => e.molino === m);

describe("porcentajeLegible", () => {
  it("dos decimales, con coma", () => {
    expect(porcentajeLegible(12.7123)).toBe("12,71");
    expect(porcentajeLegible(5)).toBe("5,00");
  });
  it("un tamiz que nadie pesó es un guión y no un 0,00", () => {
    expect(porcentajeLegible(null)).toBe("—");
  });
  it("un negativo se muestra negativo: es lo que hay que corregir", () => {
    expect(porcentajeLegible(-0.5)).toBe("-0,50");
  });
});

describe("los renglones de los seis, con los tamices nombrados", () => {
  it("dicen lo que el usuario pidió, letra por letra", () => {
    expect(RENGLONES_DE_LOS_SEIS.map((r) => r.rotulo)).toEqual([
      'Piedra (1/2" y arriba)',
      'Binder (3/8")',
      "Arena (#4 y más fino)",
    ]);
  });

  it("los tamices que nombran son los que TAMICES pone en cada balde", () => {
    const piedra = TAMICES.filter((t) => t.balde === "piedra");
    const binder = TAMICES.filter((t) => t.balde === "binder");
    const arena = TAMICES.filter((t) => t.balde === "arena");
    expect(piedra[piedra.length - 1].rotulo).toBe('1/2"');
    expect(binder.map((t) => t.rotulo)).toEqual(['3/8"']);
    expect(arena[0].rotulo).toBe("#4");
  });
});

describe("losSeisPorMolino", () => {
  it("trae los dos molinos y sobre cuántos ensayos están hechos", () => {
    const r = losSeisPorMolino(base);
    expect(r["Filler 1"].cuantos).toBe(de("Filler 1").length);
    expect(r["Filler 2"].cuantos).toBe(de("Filler 2").length);
    expect(r["Filler 1"].piedra).toBe(losSeis(de("Filler 1")).piedra);
  });
});

describe("tablaDeUnMolino", () => {
  const tabla = tablaDeUnMolino(de("Filler 1"));

  it("una columna por ensayo, en el orden en que llegan, y una fila por tamiz", () => {
    expect(tabla.columnas.map((c) => c.id)).toEqual(de("Filler 1").map((e) => e.id));
    expect(tabla.filas.map((f) => f.rotulo)).toEqual(TAMICES.map((t) => t.rotulo));
    for (const f of tabla.filas) expect(f.porEnsayo).toHaveLength(tabla.columnas.length);
  });

  it("los promedios son los del motor, tamiz por tamiz", () => {
    expect(tabla.filas[0].simple).not.toBeUndefined();
    expect(tabla.filas).toHaveLength(12);
  });

  it("lleva el pasante de cada ensayo", () => {
    expect(tabla.pasante.porEnsayo).toHaveLength(tabla.columnas.length);
  });

  it("un ensayo con problema lo trae en su columna", () => {
    const roto: EnsayoDeLaBase = { ...base[0], id: "x", muestra_inicial_g: 0 };
    const t = tablaDeUnMolino([roto]);
    expect(t.columnas[0].problema).toMatch(/mayor que cero/);
  });

  it("sin ensayos no explota", () => {
    const t = tablaDeUnMolino([]);
    expect(t.columnas).toEqual([]);
    expect(t.filas).toHaveLength(12);
  });
});

describe("el formulario", () => {
  it("nace vacío, con la fecha de hoy y doce lugares para los gramos", () => {
    const v = valoresVacios("2026-12-04");
    expect(v.fecha).toBe("2026-12-04");
    expect(v.molino).toBe("");
    expect(v.retenidos).toHaveLength(12);
    expect(v.retenidos.every((r) => r === "")).toBe(true);
  });

  it("lo que arma lo acepta la validación del servidor, con coma decimal incluida", () => {
    const v = { ...valoresVacios("2026-12-04"), molino: "Filler 1", muestra_inicial_g: "1000,5" };
    v.retenidos = v.retenidos.map((_, i) => (i === 0 ? "12,5" : i === 1 ? "0" : ""));
    const validado = validarEnsayo(cuerpoDelEnsayo(v));
    expect("problema" in validado).toBe(false);
    if ("problema" in validado) return;
    expect(validado.ensayo.muestra_inicial_g).toBe(1000.5);
    expect(validado.retenidos[0].retenido_g).toBe(12.5);
    // Cero es «no quedó nada»; vacío es «no se pesó». No se convierten.
    expect(validado.retenidos[1].retenido_g).toBe(0);
    expect(validado.retenidos[2].retenido_g).toBeNull();
  });

  it("mandar los doce vacíos no inventa ceros", () => {
    const v = { ...valoresVacios("2026-12-04"), molino: "Filler 2", muestra_inicial_g: "500" };
    const validado = validarEnsayo(cuerpoDelEnsayo(v));
    if ("problema" in validado) throw new Error(validado.problema);
    expect(validado.retenidos.every((r) => r.retenido_g === null)).toBe(true);
  });

  it("corregir un ensayo arranca con sus valores, un campo por tamiz y en orden", () => {
    const e = de("Filler 1")[0];
    const v = valoresDeUnEnsayo(e);
    expect(v.molino).toBe(e.molino);
    expect(v.fecha).toBe(e.fecha);
    expect(v.retenidos).toHaveLength(12);
    const g = e.retenidos[0].retenido_g;
    expect(v.retenidos[0]).toBe(g === null ? "" : String(g));
  });

  it("un tamiz sin pesar vuelve al formulario vacío y no como 0", () => {
    const e: EnsayoDeLaBase = {
      ...base[0],
      retenidos: base[0].retenidos.map((r, i) => (i === 3 ? { ...r, retenido_g: null } : r)),
    };
    expect(valoresDeUnEnsayo(e).retenidos[3]).toBe("");
  });

  it("ida y vuelta: corregir sin tocar nada manda lo mismo que había", () => {
    const e = de("Filler 2")[0];
    const validado = validarEnsayo(cuerpoDelEnsayo(valoresDeUnEnsayo(e)));
    if ("problema" in validado) throw new Error(validado.problema);
    expect(validado.retenidos.map((r) => r.retenido_g)).toEqual(e.retenidos.map((r) => r.retenido_g));
    expect(validado.ensayo.muestra_inicial_g).toBe(e.muestra_inicial_g);
  });
});

describe("vistaPrevia", () => {
  it("con lo mínimo todavía no hay nada que mostrar", () => {
    expect(vistaPrevia(valoresVacios("2026-12-04"))).toBeNull();
  });

  it("con muestra y gramos muestra piedra, binder y arena de ese ensayo", () => {
    const v = { ...valoresVacios("2026-12-04"), molino: "Filler 1", muestra_inicial_g: "1000" };
    v.retenidos = v.retenidos.map((_, i) => (i === 0 ? "100" : i === 4 ? "200" : ""));
    const p = vistaPrevia(v);
    expect(p?.piedra).toBeCloseTo(10, 5);
    expect(p?.binder).toBeCloseTo(20, 5);
    expect(p?.arena).toBeCloseTo(70, 5);
  });

  it("lo retenido de más que la muestra se señala", () => {
    const v = { ...valoresVacios("2026-12-04"), molino: "Filler 1", muestra_inicial_g: "100" };
    v.retenidos = v.retenidos.map((_, i) => (i === 0 ? "500" : ""));
    expect(vistaPrevia(v)?.problema).toMatch(/más que la muestra/);
  });
});

describe("laFranja: qué se dice de la planilla", () => {
  const pendiente = (id: string, molino: Molino, fecha: string): EnsayoDeLaBase => ({
    ...base[0],
    id,
    molino,
    fecha,
    sheets_pendiente: true,
  });
  const alDia = base.map((e) => ({ ...e, sheets_pendiente: false }));

  it("nada que decir cuando está todo al día", () => {
    expect(laFranja(alDia, null)).toBeNull();
    expect(laFranja(alDia, { ok: true })).toBeNull();
  });

  it("sólo con la marca de la base, dice cuáles ensayos faltan y ofrece reintentar", () => {
    const f = laFranja([...alDia, pendiente("p1", "Filler 2", "2026-12-01")], null);
    expect(f?.tipo).toBe("pendiente");
    expect(f?.puedeReintentar).toBe(true);
    expect(f?.pendientes).toEqual([{ molino: "Filler 2", fecha: "2026-12-01" }]);
    expect(f?.detalle).toBeNull();
  });

  it("tras recargar no se sabe si fue Google o el freno, y el texto no promete lo que sólo vale para uno", () => {
    const f = laFranja([pendiente("p1", "Filler 2", "2026-12-01")], null);
    // Dice las dos posibilidades: una se arregla volviendo a probar y la otra no.
    expect(f?.explicacion).toMatch(/Google/);
    expect(f?.explicacion).toMatch(/fechas que el sistema no tiene/);
    expect(f?.explicacion).toMatch(/no se arregla|no lo arregla/);
    // Ni promete ni afirma que reintentar la repone.
    expect(f?.explicacion).not.toMatch(/se repone|queda al día|se arregla solo/);
  });

  it("el freno dice que reintentar no lo arregla", () => {
    const f = laFranja([], {
      ok: false,
      reintentable: false,
      error: "x",
      fechasQueSobran: [{ molino: "Filler 1", fecha: "2026-11-30" }],
    });
    expect(f?.explicacion).toMatch(/reintentar no lo arregla/);
  });

  it("un fallo de Google lleva su texto sin traducir y el botón", () => {
    const ultimo: EstadoDeLaPlanilla = { ok: false, reintentable: true, error: "The caller does not have permission" };
    const f = laFranja([pendiente("p1", "Filler 1", "2026-12-01")], ultimo);
    expect(f?.tipo).toBe("fallo");
    expect(f?.detalle).toBe("The caller does not have permission");
    expect(f?.puedeReintentar).toBe(true);
  });

  it("la negativa del freno nombra las fechas y NO ofrece reintentar", () => {
    const ultimo: EstadoDeLaPlanilla = {
      ok: false,
      reintentable: false,
      error: "La planilla tiene fechas que el sistema no.",
      fechasQueSobran: [{ molino: "Filler 1", fecha: "2026-11-30" }],
    };
    const f = laFranja(alDia, ultimo);
    expect(f?.tipo).toBe("freno");
    expect(f?.fechasQueSobran).toEqual([{ molino: "Filler 1", fecha: "2026-11-30" }]);
    expect(f?.puedeReintentar).toBe(false);
  });

  it("el freno gana aunque haya marcas viejas: reintentar no lo cura", () => {
    const ultimo: EstadoDeLaPlanilla = {
      ok: false,
      reintentable: false,
      error: "x",
      fechasQueSobran: [{ molino: "Filler 2", fecha: "2026-11-30" }],
    };
    const f = laFranja([pendiente("p1", "Filler 1", "2026-12-01")], ultimo);
    expect(f?.tipo).toBe("freno");
    expect(f?.puedeReintentar).toBe(false);
  });

  it("un reintento que salió bien apaga el fallo aunque la base todavía no se haya refrescado", () => {
    expect(laFranja([pendiente("p1", "Filler 1", "2026-12-01")], { ok: true })).toBeNull();
  });
});
