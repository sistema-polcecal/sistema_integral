// lib/calidad/alimentacion/pantalla.test.ts
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ensayos-2026-12-03.json";
import type { EnsayoDeLaBase, EstadoDeLaPlanilla } from "./consultas";
import {
  RENGLONES_DE_LOS_SEIS,
  cuerpoDelEnsayo,
  desenlaceDelGuardado,
  elEnsayoDeLaColumna,
  laFranja,
  loQueHayQueRevisarEnLosSeis,
  mensajeDeBorrado,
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

describe("desenlaceDelGuardado", () => {
  it("un guardado que salió bien trae lo que dijo la ruta sobre la planilla", () => {
    expect(desenlaceDelGuardado(true, { planilla: { ok: true } })).toEqual({ tipo: "guardado", planilla: { ok: true } });
  });

  it("un 400 `inconsistente` es un ensayo mezclado en la base: el formulario se queda y la pantalla tiene que refrescarse", () => {
    const r = desenlaceDelGuardado(false, {
      error: "El ensayo quedó inconsistente.",
      planilla: { ok: false, reintentable: true, error: "x" },
      inconsistente: true,
    });
    expect(r).toEqual({ tipo: "a-medias", error: "El ensayo quedó inconsistente." });
  });

  it("un 400 donde la ruta devolvió el encabezado a como estaba es un rechazo limpio: no hay nada mezclado ni que refrescar", () => {
    expect(desenlaceDelGuardado(false, { error: "No se cambió nada: …" })).toEqual({
      tipo: "rechazado",
      error: "No se cambió nada: …",
    });
  });

  it("un 400 sin `planilla` es un rechazo limpio: no se guardó nada y no hay nada que refrescar", () => {
    expect(desenlaceDelGuardado(false, { error: "Falta la fecha." })).toEqual({ tipo: "rechazado", error: "Falta la fecha." });
    expect(desenlaceDelGuardado(false, {})).toEqual({ tipo: "rechazado", error: "No se pudo guardar." });
  });
});

describe("mensajeDeBorrado", () => {
  it("dice que no se deshace y que la auditoría NO guarda los doce pesos", () => {
    const m = mensajeDeBorrado({ ...base[0], molino: "Filler 1", fecha: "2026-11-25" });
    expect(m).toContain("molino Filler 1");
    expect(m).toContain("25/11/2026");
    expect(m).toMatch(/no se puede deshacer/i);
    expect(m).toMatch(/muestra inicial/);
    expect(m).toMatch(/no los doce pesos/);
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

  it("no afirma una dirección: dice que no coinciden, y que puede faltar uno o sobrar otro", () => {
    const f = laFranja([pendiente("p1", "Filler 2", "2026-12-01")], null);
    // La marca la dejan igual una carga (al sistema le sobra) y un borrado (a la
    // planilla le sobra), y tras recargar no se sabe cuál fue.
    expect(f?.titulo).toMatch(/no coinciden/);
    expect(f?.titulo).not.toMatch(/guardados en el sistema que la planilla todavía no muestra/);
    expect(f?.explicacion).toMatch(/falta/);
    expect(f?.explicacion).toMatch(/borrado|sigue/);
  });

  it("el aviso de que los marcados pueden estar bien va en las tres variantes, y dice dónde cae la marca de un borrado", () => {
    const pend = pendiente("p1", "Filler 2", "2026-12-01");
    const fallo = laFranja([pend], { ok: false, reintentable: true, error: "x" });
    const freno = laFranja([pend], {
      ok: false,
      reintentable: false,
      error: "x",
      fechasQueSobran: [{ molino: "Filler 1", fecha: "2026-11-30" }],
    });
    const reload = laFranja([pend], null);
    for (const f of [fallo, freno, reload]) {
      expect(f?.avisoDeLosMarcados).toMatch(/pueden estar bien/);
      // Si el borrado vació un molino la marca cae en el otro, no en «los que quedan».
      expect(f?.avisoDeLosMarcados).toMatch(/otro molino/);
    }
  });

  it("sin ensayos marcados no hay aviso de los marcados", () => {
    expect(laFranja(alDia, { ok: false, reintentable: true, error: "x" })?.avisoDeLosMarcados).toBeNull();
  });

  it("tras recargar avisa de no apretar el botón si un guardado quedó a medias: desde la base ese caso no se distingue", () => {
    // Tras recargar, un ensayo inconsistente queda marcado con la MISMA columna que uno
    // que sólo espera a la planilla, así que la franja vuelve como «pendiente» y con el
    // botón. El botón redibuja todo y apaga todas las marcas: publicaría el mezclado. El
    // aviso va en condicional, que es lo único cierto sin saber cuál es el caso.
    const f = laFranja([pendiente("p1", "Filler 2", "2026-12-01")], null);
    expect(f?.puedeReintentar).toBe(true);
    expect(f?.explicacion).toMatch(/«Probar de nuevo» vuelve a intentarlo y muestra lo que conteste/);
    // Y no promete que la respuesta sea una de las dos que acaba de enumerar: un
    // reintento puede fallar leyendo la base o sin salir del navegador.
    expect(f?.explicacion).not.toMatch(/dice cuál de esas dos es/);
    expect(f?.explicacion).toMatch(/un fallo de otro tipo/);
    expect(f?.explicacion).toMatch(/no uses «Probar de nuevo»/);
    expect(f?.explicacion).toMatch(/falló a medias/);
    expect(f?.explicacion).toMatch(/publicaría/);
    // Y no promete que el botón distinga ese tercer caso.
    expect(f?.explicacion).not.toMatch(/dice cuál de los dos casos/);
  });

  it("el mismo aviso va en el fallo, que es la otra variante con botón", () => {
    // Se llega acá tras recargar y guardar otro ensayo: `ultimo` es de esta sesión, pero
    // el ensayo que quedó a medias antes de recargar sigue marcado y el botón lo publicaría.
    const f = laFranja([pendiente("p1", "Filler 1", "2026-12-01")], { ok: false, reintentable: true, error: "boom" });
    expect(f?.tipo).toBe("fallo");
    expect(f?.puedeReintentar).toBe(true);
    expect(f?.explicacion).toMatch(/no uses «Probar de nuevo»/);
  });

  it("el fallo no le echa la culpa a Google: el error puede ser de la lectura de la base", () => {
    // `redibujarConLoQueHay` devuelve «No se pudieron leer los ensayos…» sin haber
    // hablado con Google, y el reintento del cliente guarda ahí hasta un fallo de red.
    const f = laFranja(alDia, {
      ok: false,
      reintentable: true,
      error: "No se pudieron leer los ensayos para redibujar la planilla, así que no se escribió nada.",
    });
    expect(f?.tipo).toBe("fallo");
    expect(f?.explicacion).not.toMatch(/Google/);
  });

  it("en el ensayo a medias no se acusa a ningún marcado, ni con uno solo: puede no ser ése y puede no estar", () => {
    // Con UN marcado el texto decía «el ensayo marcado es el que quedó a medias», y en el
    // caso normal es falso: ese marcado es el de un fallo de Google anterior, y el que
    // acaba de quedar mezclado todavía no está en esta lista —la marca la escribe la ruta
    // y la pantalla se dibuja antes del `router.refresh()`—. Peor si la marca no entró:
    // entonces no aparece nunca. Acusaba al sano y dejaba al mezclado sin nombrar.
    const f = laFranja(
      [pendiente("p1", "Filler 1", "2026-09-01")],
      null,
      { tipo: "a-medias", error: "El ensayo quedó inconsistente." }
    );
    expect(f?.avisoDeLosMarcados).toMatch(/quedó a medias/);
    expect(f?.avisoDeLosMarcados).not.toMatch(/El ensayo marcado es el que/);
    expect(f?.avisoDeLosMarcados).toMatch(/no sabe cuál de los marcados es/);
    expect(f?.avisoDeLosMarcados).toMatch(/ni siquiera si está entre ellos/);
    // Sigue sin hablar de borrados, que es el aviso de la otra variante.
    expect(f?.avisoDeLosMarcados).not.toMatch(/borrado/);
  });

  it("con varios marcados dice lo mismo: tampoco «uno de los marcados», que es falso si la marca no entró", () => {
    // `pendientes` son TODOS los `sheets_pendiente`, y los de un fallo de Google anterior
    // siguen ahí. Ni el singular ni el plural pueden afirmar que el mezclado esté en la lista.
    const f = laFranja(
      [pendiente("p1", "Filler 1", "2026-09-01"), pendiente("p2", "Filler 2", "2026-09-02")],
      null,
      { tipo: "a-medias", error: "El ensayo quedó inconsistente." }
    );
    expect(f?.avisoDeLosMarcados).not.toMatch(/Uno de los marcados es el que/);
    expect(f?.avisoDeLosMarcados).toMatch(/no sabe cuál de los marcados es/);
    // Y de los demás se dice lo de siempre: que la marca no dice cuál de los dos está mal.
    expect(f?.avisoDeLosMarcados).toMatch(/no cuál de los dos está mal/);
  });

  it("en la sesión, tras un borrado que no llegó a la planilla, dice qué se borró", () => {
    const f = laFranja([pendiente("p1", "Filler 1", "2026-09-01")], { ok: false, reintentable: true, error: "x" }, {
      tipo: "borrado",
      molino: "Filler 1",
      fecha: "2026-09-23",
    });
    expect(f?.queSeHizo).toMatch(/Borraste el ensayo de molino Filler 1 del 23\/09\/2026/);
    expect(f?.queSeHizo).toMatch(/todavía puede mostrarlo/);
  });

  it("un ensayo que quedó a medias no ofrece reintentar —publicaría el ensayo mezclado— y nombra la causa real", () => {
    const f = laFranja(
      [pendiente("p1", "Filler 1", "2026-09-01")],
      { ok: false, reintentable: true, error: "x" },
      { tipo: "a-medias", error: "El ensayo quedó inconsistente. Corregilo de nuevo." }
    );
    expect(f?.tipo).toBe("a-medias");
    expect(f?.puedeReintentar).toBe(false);
    expect(f?.explicacion).toBe("El ensayo quedó inconsistente. Corregilo de nuevo.");
    expect(f?.titulo).toMatch(/a medias/);
  });

  it("sin nada de la sesión, queSeHizo es null", () => {
    expect(laFranja([pendiente("p1", "Filler 1", "2026-09-01")], null)?.queSeHizo).toBeNull();
  });

  it("el freno no dice que lo último que se cargó falta: también puede ser un borrado", () => {
    const f = laFranja([], {
      ok: false,
      reintentable: false,
      error: "x",
      fechasQueSobran: [{ molino: "Filler 1", fecha: "2026-11-30" }],
    });
    expect(f?.explicacion).not.toMatch(/lo último que se cargó no está/);
    expect(f?.explicacion).toMatch(/cargó|corrigió|borró/);
  });

  it("un fallo sin ningún ensayo marcado no dice «Hay 0 ensayos»", () => {
    const f = laFranja(alDia, { ok: false, reintentable: true, error: "boom" });
    expect(f?.titulo).not.toMatch(/\b0\b/);
    expect(f?.detalle).toBe("boom");
  });

  it("la línea genérica del freno no levanta un peligro que no puede nombrar ni repite la lista del detalle", () => {
    // Decía que «en uno de los dos casos» borrar esas columnas a mano deja la planilla
    // imposible de redibujar, sin decir nunca cuáles son los dos ni cuál es éste: un
    // aviso que quien lo lee no puede descargar, justo arriba de la acción que avisa.
    // Hoy el detalle trae el consejo correcto para el caso que sea, así que acá no hay
    // nada que advertir ni que repetir.
    const f = laFranja([], {
      ok: false,
      reintentable: false,
      error: "La planilla tiene ensayos que el sistema no, y redibujarla los borraría: Filler 1 2026-11-30.",
      fechasQueSobran: [{ molino: "Filler 1", fecha: "2026-11-30" }],
    });
    expect(f?.explicacion).not.toMatch(/en uno de los dos casos/);
    expect(f?.explicacion).not.toMatch(/borrar esas columnas a mano/);
    // La lista va una sola vez, en el detalle, que es el que sabe de cuál freno habla.
    expect(f?.explicacion).not.toMatch(/2026-11-30|30\/11\/2026/);
    expect(f?.explicacion).toMatch(/detalle/);
  });

  it("con sólo la marca tampoco se manda a sacar fechas de la planilla: desde ahí no se sabe si eso vacía un bloque", () => {
    // La franja «pendiente» no tiene `ultimo`, así que no puede saber si las fechas que
    // sobran son todas las de un bloque. Recomendar sacarlas era recomendar a ciegas la
    // acción que deja la planilla imposible de leer, y es el estado que una persona ve
    // apenas recarga después de borrar el último ensayo de un molino.
    const f = laFranja([pendiente("p1", "Filler 1", "2026-12-01")], null);
    expect(f?.tipo).toBe("pendiente");
    expect(f?.explicacion).not.toMatch(/sacarlas de la planilla|sacarlos de la planilla/);
    expect(f?.explicacion).toMatch(/Probar de nuevo/);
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

describe("loQueHayQueRevisarEnLosSeis", () => {
  const tablas = (porMolino: Record<Molino, EnsayoDeLaBase[]>) =>
    ({
      "Filler 1": tablaDeUnMolino(porMolino["Filler 1"]),
      "Filler 2": tablaDeUnMolino(porMolino["Filler 2"]),
    }) as Record<Molino, ReturnType<typeof tablaDeUnMolino>>;

  /** Lo retenido pesa más que la muestra: `repartoDe` le pone `problema`. */
  const roto = (id: string, molino: Molino): EnsayoDeLaBase => ({
    id,
    molino,
    fecha: "2026-09-23",
    muestra_inicial_g: 100,
    observaciones: null,
    retenidos: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, retenido_g: 9 })),
    sheets_pendiente: false,
  });
  const sano = (id: string, molino: Molino): EnsayoDeLaBase => ({
    ...roto(id, molino),
    fecha: "2026-07-08",
    retenidos: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, retenido_g: 7 })),
  });

  it("no dice nada cuando no hay ningún ensayo", () => {
    expect(loQueHayQueRevisarEnLosSeis(tablas({ "Filler 1": [], "Filler 2": [] }))).toBeNull();
  });

  it("no dice nada cuando todos los ensayos promediados están sanos", () => {
    expect(
      loQueHayQueRevisarEnLosSeis(tablas({ "Filler 1": [sano("a", "Filler 1")], "Filler 2": [sano("b", "Filler 2")] }))
    ).toBeNull();
  });

  it("cuenta sobre los ensayos de ese molino, que son los que entran al promedio", () => {
    const texto = loQueHayQueRevisarEnLosSeis(
      tablas({
        "Filler 1": [sano("a", "Filler 1"), roto("b", "Filler 1"), sano("c", "Filler 1")],
        "Filler 2": [sano("d", "Filler 2")],
      })
    );
    expect(texto).toContain("molino Filler 1: 1 de 3 ensayos promediados tiene algo para revisar");
    expect(texto).not.toContain("Filler 2");
  });

  it("nombra los dos molinos cuando los dos tienen algo, separados por ·", () => {
    const texto = loQueHayQueRevisarEnLosSeis(
      tablas({ "Filler 1": [roto("a", "Filler 1")], "Filler 2": [roto("b", "Filler 2"), sano("c", "Filler 2")] })
    )!;
    expect(
      texto.startsWith("molino Filler 1: 1 de 1 ensayo promediado tiene algo para revisar · molino Filler 2:")
    ).toBe(true);
  });

  it("concuerda el plural con cuántos son", () => {
    const texto = loQueHayQueRevisarEnLosSeis(
      tablas({
        "Filler 1": [roto("a", "Filler 1"), roto("b", "Filler 1"), sano("c", "Filler 1")],
        "Filler 2": [],
      })
    );
    expect(texto).toContain("2 de 3 ensayos promediados tienen algo para revisar");
  });

  /**
   * Es la razón de ser de la línea y no una preferencia de redacción: la arena sale
   * como complemento a cien, así que los seis **suman cien siempre** y no pueden
   * delatar un ensayo que devolvió más de lo que se le dio (que no los deje quietos
   * es otra cosa: medido el 09/12/2026, de a uno sobre 16 de Filler 1 y 15 de
   * Filler 2, los mueve hasta 0,97 y 1,18 puntos). Sin esta línea, la única
   * superficie que mira gerencia es la única incapaz de mostrarlo.
   */
  it("aparece aunque los seis sigan sumando cien", () => {
    const t = tablas({ "Filler 1": [roto("a", "Filler 1")], "Filler 2": [] });
    const seis = losSeis([roto("a", "Filler 1")]);
    expect(seis.piedra + seis.binder + seis.arena).toBeCloseTo(100, 9);
    expect(loQueHayQueRevisarEnLosSeis(t)).toContain("algo para revisar");
  });
});

describe("elEnsayoDeLaColumna", () => {
  const uno: EnsayoDeLaBase = { ...base[0], id: "uno" };
  const dos: EnsayoDeLaBase = { ...base[1], id: "dos" };

  it("devuelve el ensayo cuyo id lleva la columna", () => {
    expect(elEnsayoDeLaColumna([uno, dos], "dos")).toBe(dos);
  });

  /**
   * El defecto que esto cierra: la columna se dibujaba desde un arreglo y el botón
   * actuaba sobre otro, con el índice como único puente. Acá las dos listas están en
   * orden distinto a propósito; por índice, «Borrar» se llevaría el de al lado.
   */
  it("no depende del orden de la lista", () => {
    expect(elEnsayoDeLaColumna([dos, uno], "uno")).toBe(uno);
  });

  it("devuelve undefined si la columna nombra un id que no está", () => {
    expect(elEnsayoDeLaColumna([uno, dos], "tres")).toBeUndefined();
  });
});
