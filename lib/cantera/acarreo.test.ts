import { describe, it, expect } from "vitest";
import {
  tarifaVigente,
  montoAcarreo,
  resumenPorFletero,
  totalesPorTipo,
  resumenAnualPorTipo,
  toneladasPorMaterialYDestino,
  detalleDiarioPorDestino,
  normalizarDestino,
  multiplicadorDeHoras,
  variantePorOrigen,
  esOrigenPezucchi,
  tipoDeLaPesada,
  TIPOS_DE_ACARREO,
  tipoDeAcarreo,
  esTipoDeAcarreoValido,
  type TarifaAcarreo,
  type AcarreoPlano,
} from "./acarreo";

// Tarifas reales de "Dolomita D1", relevadas de la planilla de balanza.
const TARIFAS_D1: TarifaAcarreo[] = [
  { tipo: "dolomita_d1", desde: "2026-03-01", hasta: "2026-04-30", tarifa: 2103.88 },
  { tipo: "dolomita_d1", desde: "2026-05-01", hasta: "2026-06-30", tarifa: 2190.11 },
  { tipo: "dolomita_d1", desde: "2026-07-01", hasta: null, tarifa: 2266.74 },
];

describe("tipoDeAcarreo / esTipoDeAcarreoValido", () => {
  it("reconoce los tipos relevados (y el agregado después) y rechaza cualquier otro", () => {
    expect(esTipoDeAcarreoValido("dolomita_d1")).toBe(true);
    expect(esTipoDeAcarreoValido("horas_destape")).toBe(true);
    expect(esTipoDeAcarreoValido("horas_movimiento_interno")).toBe(true);
    expect(esTipoDeAcarreoValido("inventado")).toBe(false);
  });

  it("caliza no tiene yacimiento fijo: puede ser de C1 o de C3", () => {
    expect(tipoDeAcarreo("caliza")?.yacimientoCodigo).toBeNull();
    expect(tipoDeAcarreo("dolomita_d1")?.yacimientoCodigo).toBe("D1");
  });
});

describe("tarifaVigente", () => {
  it("elige el período que cubre el mes pedido", () => {
    expect(tarifaVigente(TARIFAS_D1, "dolomita_d1", "2026-03")?.tarifa).toBe(2103.88);
    expect(tarifaVigente(TARIFAS_D1, "dolomita_d1", "2026-06")?.tarifa).toBe(2190.11);
    expect(tarifaVigente(TARIFAS_D1, "dolomita_d1", "2026-08")?.tarifa).toBe(2266.74);
  });

  it("sin vigencia en ese mes, null — no se adivina con la más cercana", () => {
    expect(tarifaVigente(TARIFAS_D1, "dolomita_d1", "2026-01")).toBeNull();
  });

  it("si dos vigencias se solapan, gana la de `desde` más nueva", () => {
    const solapadas: TarifaAcarreo[] = [
      { tipo: "x", desde: "2026-01-01", hasta: "2026-12-31", tarifa: 100 },
      { tipo: "x", desde: "2026-06-01", hasta: null, tarifa: 200 },
    ];
    expect(tarifaVigente(solapadas, "x", "2026-07")?.tarifa).toBe(200);
  });

  it("'horas_movimiento_interno' usa la tarifa de 'horas_destape' — no tiene la suya propia", () => {
    const tarifas: TarifaAcarreo[] = [
      { tipo: "horas_destape", desde: "2026-07-01", hasta: null, tarifa: 55_635.5 },
    ];
    expect(tarifaVigente(tarifas, "horas_movimiento_interno", "2026-08")?.tarifa).toBe(55_635.5);
  });
});

describe("montoAcarreo", () => {
  it("cantidad × tarifa", () => {
    const tarifa = tarifaVigente(TARIFAS_D1, "dolomita_d1", "2026-08")!;
    expect(montoAcarreo(150, tarifa)).toBeCloseTo(150 * 2266.74, 2);
  });

  it("sin tarifa, null — no se inventa un monto en 0", () => {
    expect(montoAcarreo(150, null)).toBeNull();
  });
});

describe("resumenPorFletero", () => {
  it("suma el mes de un fletero, con el monto de cada tipo despejado", () => {
    const acarreos: AcarreoPlano[] = [
      { fleteroId: "f1", tipo: "dolomita_d1", mes: "2026-08-01", cantidad: 100 },
      { fleteroId: "f1", tipo: "horas_destape", mes: "2026-08-01", cantidad: 5 },
      { fleteroId: "f2", tipo: "dolomita_d1", mes: "2026-08-01", cantidad: 999 }, // de otro fletero, no cuenta
    ];
    const tarifas: TarifaAcarreo[] = [
      ...TARIFAS_D1,
      { tipo: "horas_destape", desde: "2026-07-01", hasta: null, tarifa: 27817.75 },
    ];
    const r = resumenPorFletero(acarreos, tarifas, "f1", "2026-08");
    expect(r.porTipo).toHaveLength(2);
    expect(r.totalMonto).toBeCloseTo(100 * 2266.74 + 5 * 27817.75, 2);
    expect(r.sinTarifa).toEqual([]);
  });

  it("camión grande (Orsatti, Schneider): las horas valen el doble, el material por tonelada no", () => {
    const acarreos: AcarreoPlano[] = [
      { fleteroId: "f1", tipo: "dolomita_d1", mes: "2026-08-01", cantidad: 100 },
      { fleteroId: "f1", tipo: "horas_destape", mes: "2026-08-01", cantidad: 5 },
    ];
    const tarifas: TarifaAcarreo[] = [
      ...TARIFAS_D1,
      { tipo: "horas_destape", desde: "2026-07-01", hasta: null, tarifa: 27817.75 },
    ];
    const r = resumenPorFletero(acarreos, tarifas, "f1", "2026-08", multiplicadorDeHoras("Orsatti 1"));
    expect(r.totalMonto).toBeCloseTo(100 * 2266.74 + 5 * 27817.75 * 2, 2);
  });

  it("un tipo cargado sin tarifa vigente se avisa, no se descarta del total en silencio", () => {
    const acarreos: AcarreoPlano[] = [{ fleteroId: "f1", tipo: "arcilla", mes: "2026-08-01", cantidad: 50 }];
    const r = resumenPorFletero(acarreos, [], "f1", "2026-08");
    expect(r.sinTarifa).toEqual(["arcilla"]);
    expect(r.totalMonto).toBe(0);
  });

  it("varias filas del mismo fletero+tipo en el mes (una por día) se suman en una sola línea, no se duplican", () => {
    const acarreos: AcarreoPlano[] = [
      { fleteroId: "f1", tipo: "horas_destape", mes: "2026-08-01", cantidad: 3 },
      { fleteroId: "f1", tipo: "horas_destape", mes: "2026-08-01", cantidad: 4 },
      { fleteroId: "f1", tipo: "horas_destape", mes: "2026-08-01", cantidad: 2 },
    ];
    const tarifas: TarifaAcarreo[] = [{ tipo: "horas_destape", desde: "2026-07-01", hasta: null, tarifa: 100 }];
    const r = resumenPorFletero(acarreos, tarifas, "f1", "2026-08");
    expect(r.porTipo).toHaveLength(1);
    expect(r.porTipo[0]).toEqual({ tipo: "horas_destape", cantidad: 9, monto: 900 });
    expect(r.totalMonto).toBe(900);
  });
});

describe("totalesPorTipo", () => {
  it("suma todos los fleteros juntos, por tipo, del mes pedido", () => {
    const entradas = [
      { tipo: "dolomita_d1", mes: "2026-08-01", cantidad: 100 },
      { tipo: "dolomita_d1", mes: "2026-08-01", cantidad: 50 }, // otro fletero, mismo tipo: se suma
      { tipo: "horas_destape", mes: "2026-08-01", cantidad: 10 },
      { tipo: "dolomita_d1", mes: "2026-07-01", cantidad: 999 }, // otro mes, no cuenta
    ];
    const r = totalesPorTipo(entradas, "2026-08");
    expect(r).toContainEqual({ tipo: "dolomita_d1", etiqueta: "Dolomita D1", unidad: "tonelada", cantidad: 150 });
    expect(r).toContainEqual({ tipo: "horas_destape", etiqueta: "Horas destape", unidad: "hora", cantidad: 10 });
  });

  it("lo que da 0 en el mes no aparece — sólo lo distinto de cero", () => {
    const r = totalesPorTipo([{ tipo: "dolomita_d1", mes: "2026-08-01", cantidad: 0 }], "2026-08");
    expect(r).toEqual([]);
  });

  it("ordena de mayor a menor cantidad", () => {
    const r = totalesPorTipo(
      [
        { tipo: "horas_destape", mes: "2026-08-01", cantidad: 5 },
        { tipo: "dolomita_d1", mes: "2026-08-01", cantidad: 500 },
      ],
      "2026-08"
    );
    expect(r.map((f) => f.tipo)).toEqual(["dolomita_d1", "horas_destape"]);
  });
});

describe("resumenAnualPorTipo", () => {
  it("junta por tipo, un total por mes del año pedido", () => {
    const entradas = [
      { tipo: "dolomita_d1", mes: "2026-01-01", cantidad: 100 },
      { tipo: "dolomita_d1", mes: "2026-01-01", cantidad: 50 }, // otro fletero, mismo tipo y mes: se suma
      { tipo: "dolomita_d1", mes: "2026-03-01", cantidad: 200 },
      { tipo: "horas_destape", mes: "2026-01-01", cantidad: 10 },
      { tipo: "dolomita_d1", mes: "2025-01-01", cantidad: 999 }, // otro año, no cuenta
    ];
    const r = resumenAnualPorTipo(entradas, "2026");
    const d1 = r.find((f) => f.tipo === "dolomita_d1")!;
    expect(d1.porMes[0]).toBe(150);
    expect(d1.porMes[2]).toBe(200);
    expect(d1.porMes[1]).toBe(0);
    expect(d1.totalAnual).toBe(350);
    expect(d1.etiqueta).toBe("Dolomita D1");
    expect(d1.unidad).toBe("tonelada");
  });

  it("un tipo sin ningún movimiento en el año no aparece", () => {
    const r = resumenAnualPorTipo([{ tipo: "dolomita_d1", mes: "2025-06-01", cantidad: 100 }], "2026");
    expect(r).toEqual([]);
  });

  it("ordena de mayor a menor total anual", () => {
    const r = resumenAnualPorTipo(
      [
        { tipo: "horas_destape", mes: "2026-01-01", cantidad: 5 },
        { tipo: "dolomita_d1", mes: "2026-01-01", cantidad: 500 },
      ],
      "2026"
    );
    expect(r.map((f) => f.tipo)).toEqual(["dolomita_d1", "horas_destape"]);
  });
});

describe("normalizarDestino", () => {
  it("PT 1 y P T 1 son la misma planta — el espacio de más no cuenta", () => {
    expect(normalizarDestino("PT 1")).toBe("PT 1");
    expect(normalizarDestino("P T 1")).toBe("PT 1");
    expect(normalizarDestino("pt 1")).toBe("PT 1");
    expect(normalizarDestino("PT1")).toBe("PT 1");
  });

  it("lo mismo para PT 3 / P T 3", () => {
    expect(normalizarDestino("P T 3")).toBe("PT 3");
    expect(normalizarDestino("PT 3")).toBe("PT 3");
  });

  it("un destino que no es una planta se deja tal cual, sólo recortando espacios repetidos", () => {
    expect(normalizarDestino("RESERVA A")).toBe("RESERVA A");
    expect(normalizarDestino("GALPON  1")).toBe("GALPON 1");
  });

  it("null o vacío cae en \"(sin destino)\"", () => {
    expect(normalizarDestino(null)).toBe("(sin destino)");
    expect(normalizarDestino("   ")).toBe("(sin destino)");
  });
});

describe("toneladasPorMaterialYDestino", () => {
  it("PT 1 y P T 1 se juntan en una sola columna, no dos", () => {
    const r = toneladasPorMaterialYDestino(
      [
        { tipo: "dolomita_d1", mes: "2026-08-01", destino: "PT 1", cantidad: 100 },
        { tipo: "dolomita_d1", mes: "2026-08-01", destino: "P T 1", cantidad: 50 },
      ],
      "2026-08"
    );
    expect(r.destinos).toEqual(["PT 1"]);
    expect(r.totalesPorDestino["PT 1"]).toBe(150);
  });

  it("un material sin ningún movimiento este mes no aparece — no una fila de puros ceros", () => {
    const r = toneladasPorMaterialYDestino(
      [{ tipo: "dolomita_d1", mes: "2026-08-01", destino: "PT 1", cantidad: 100 }],
      "2026-08"
    );
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0].tipo).toBe("dolomita_d1");
  });

  it("cruza tipo por destino, sumando lo del mismo par", () => {
    const r = toneladasPorMaterialYDestino(
      [
        { tipo: "dolomita_d1", mes: "2026-08-01", destino: "PT 1", cantidad: 100 },
        { tipo: "dolomita_d1", mes: "2026-08-01", destino: "PT 1", cantidad: 50 },
        { tipo: "dolomita_d1", mes: "2026-08-01", destino: "PT 3", cantidad: 30 },
        { tipo: "chocolata_1", mes: "2026-08-01", destino: "PT 1", cantidad: 10 },
        { tipo: "dolomita_d1", mes: "2026-07-01", destino: "PT 1", cantidad: 999 }, // otro mes, no cuenta
      ],
      "2026-08"
    );
    expect(r.destinos).toEqual(expect.arrayContaining(["PT 1", "PT 3"]));
    const d1 = r.filas.find((f) => f.tipo === "dolomita_d1")!;
    expect(d1.porDestino["PT 1"]).toBe(150);
    expect(d1.porDestino["PT 3"]).toBe(30);
    expect(r.totalesPorDestino["PT 1"]).toBe(160); // 150 de D1 + 10 de chocolata 1
  });

  it("sin destino cargado, se agrupa como tal en vez de perderse", () => {
    const r = toneladasPorMaterialYDestino(
      [{ tipo: "dolomita_d1", mes: "2026-08-01", destino: null, cantidad: 10 }],
      "2026-08"
    );
    expect(r.destinos).toEqual(["(sin destino)"]);
  });

  it("ordena los destinos de mayor a menor total", () => {
    const r = toneladasPorMaterialYDestino(
      [
        { tipo: "dolomita_d1", mes: "2026-08-01", destino: "CHICO", cantidad: 5 },
        { tipo: "dolomita_d1", mes: "2026-08-01", destino: "GRANDE", cantidad: 500 },
      ],
      "2026-08"
    );
    expect(r.destinos).toEqual(["GRANDE", "CHICO"]);
  });
});

describe("detalleDiarioPorDestino", () => {
  it("PT 1 y P T 1 se juntan en una sola columna, no dos", () => {
    const r = detalleDiarioPorDestino(
      [
        { fecha: "2026-08-01", tipo: "dolomita_d1", destino: "PT 1", cantidad: 100 },
        { fecha: "2026-08-01", tipo: "dolomita_d1", destino: "P T 1", cantidad: 50 },
      ],
      "2026-08"
    );
    expect(r.destinos).toEqual(["PT 1"]);
    expect(r.filas[0].porDestino["PT 1"]).toBe(150);
  });

  it("un renglón por fecha y tipo, cruzado por destino", () => {
    const r = detalleDiarioPorDestino(
      [
        { fecha: "2026-08-01", tipo: "dolomita_d1", destino: "PT 1", cantidad: 675.54 },
        { fecha: "2026-08-05", tipo: "dolomita_d1", destino: "PT 1", cantidad: 693.72 },
        { fecha: "2026-08-04", tipo: "material_desde_pavone", destino: "GALPON 1", cantidad: 105.42 },
      ],
      "2026-08"
    );
    expect(r.filas).toHaveLength(3);
    const dia1 = r.filas.find((f) => f.fecha === "2026-08-01")!;
    expect(dia1.etiqueta).toBe("Dolomita D1");
    expect(dia1.porDestino["PT 1"]).toBeCloseTo(675.54, 2);
    expect(dia1.porDestino["GALPON 1"]).toBe(0);
  });

  it("no trae una fila para un tipo sin movimiento ese día — a diferencia de la matriz mensual", () => {
    const r = detalleDiarioPorDestino(
      [{ fecha: "2026-08-01", tipo: "dolomita_d1", destino: "PT 1", cantidad: 10 }],
      "2026-08"
    );
    expect(r.filas).toHaveLength(1);
  });

  it("ordena por fecha y, dentro del día, por etiqueta", () => {
    const r = detalleDiarioPorDestino(
      [
        { fecha: "2026-08-03", tipo: "dolomita_d1", destino: "PT 1", cantidad: 1 },
        { fecha: "2026-08-01", tipo: "chocolata_1", destino: "PT 1", cantidad: 1 },
        { fecha: "2026-08-01", tipo: "dolomita_d1", destino: "PT 1", cantidad: 1 },
      ],
      "2026-08"
    );
    expect(r.filas.map((f) => `${f.fecha}/${f.tipo}`)).toEqual([
      "2026-08-01/chocolata_1",
      "2026-08-01/dolomita_d1",
      "2026-08-03/dolomita_d1",
    ]);
  });
});


describe("multiplicadorDeHoras", () => {
  it("Orsatti y Schneider, con o sin número, cobran el doble", () => {
    expect(multiplicadorDeHoras("Orsatti 1")).toBe(2);
    expect(multiplicadorDeHoras("Orsatti 2")).toBe(2);
    expect(multiplicadorDeHoras("Schneider")).toBe(2);
  });
  it("el resto cobra la tarifa tal cual", () => {
    expect(multiplicadorDeHoras("Amaray")).toBe(1);
    expect(multiplicadorDeHoras("Dumerauf 1")).toBe(1);
  });
});

describe("variantePorOrigen — materiales con origen que se ve aparte", () => {
  it("la caliza de origen L NEGRA es un renglón propio", () => {
    expect(variantePorOrigen("caliza", "L NEGRA")?.sufijo).toBe("de Loma Negra");
    expect(variantePorOrigen("caliza", "LNEGRA")?.sufijo).toBe("de Loma Negra");
  });
  it("la dolomita de PT 2 también, D1 y D6", () => {
    expect(variantePorOrigen("dolomita_d1", "PT 2")?.sufijo).toBe("de PT 2");
    expect(variantePorOrigen("dolomita_d6", "P T 2")?.sufijo).toBe("de PT 2");
  });
  it("cualquier otro origen deja el renglón de siempre", () => {
    expect(variantePorOrigen("caliza", "C3")).toBeNull();
    expect(variantePorOrigen("dolomita_d1", "D1")).toBeNull();
    expect(variantePorOrigen("finos_caliza", "L NEGRA")).toBeNull();
  });
});

describe("matrices material × destino con origen aparte", () => {
  const entradas = [
    { tipo: "caliza", origen: "C3", mes: "2026-08-01", destino: "PT 1", cantidad: 100 },
    { tipo: "caliza", origen: "L NEGRA", mes: "2026-08-02", destino: "PT 1", cantidad: 30 },
    { tipo: "dolomita_d1", origen: "D1", mes: "2026-08-03", destino: "PT 1", cantidad: 200 },
    { tipo: "dolomita_d1", origen: "PT 2", mes: "2026-08-03", destino: "PT 3", cantidad: 50 },
  ];

  it("la caliza de Loma Negra y la dolomita de PT 2 salen en su propia fila, pegadas a su material", () => {
    const r = toneladasPorMaterialYDestino(entradas, "2026-08");
    expect(r.filas.map((f) => f.etiqueta)).toEqual([
      "Dolomita D1", "Dolomita D1 de PT 2", "Caliza", "Caliza de Loma Negra",
    ]);
    expect(r.filas.find((f) => f.etiqueta === "Caliza")!.porDestino["PT 1"]).toBe(100);
    expect(r.filas.find((f) => f.etiqueta === "Caliza de Loma Negra")!.porDestino["PT 1"]).toBe(30);
    expect(r.totalesPorDestino["PT 1"]).toBe(330);
  });

  it("el detalle diario también las separa", () => {
    const r = detalleDiarioPorDestino(entradas.map((e) => ({ ...e, fecha: e.mes })), "2026-08");
    expect(r.filas.map((f) => f.etiqueta)).toContain("Caliza de Loma Negra");
    expect(r.filas.map((f) => f.etiqueta)).toContain("Dolomita D1 de PT 2");
  });
});

describe("Caliza (Pezucchi)", () => {
  it("esOrigenPezucchi reconoce las dos ortografías, sin espacios ni mayúsculas", () => {
    expect(esOrigenPezucchi("PEZUCCHI")).toBe(true);
    expect(esOrigenPezucchi(" pezucchi ")).toBe(true);
    expect(esOrigenPezucchi("PEZZUCCHI")).toBe(true);
    expect(esOrigenPezucchi("PAVONE")).toBe(false);
    expect(esOrigenPezucchi(null)).toBe(false);
  });

  it("la caliza con origen PEZUCCHI es una variante aparte, con el nombre pedido", () => {
    expect(variantePorOrigen("caliza", "PEZUCCHI")).toEqual({ clave: "caliza:pezucchi", sufijo: "(Pezucchi)" });
  });

  it("otro material con ese origen no se discrimina", () => {
    expect(variantePorOrigen("arcilla", "PEZUCCHI")).toBeNull();
  });

  const entradas = [
    { tipo: "caliza", origen: "C3", mes: "2026-11-05", destino: "PT 1", cantidad: 100 },
    { tipo: "caliza", origen: "PEZUCCHI", mes: "2026-11-06", destino: "PT 1", cantidad: 40 },
    { tipo: "caliza", origen: "PEZUCCHI", mes: "2026-11-07", destino: null, cantidad: 10 },
    { tipo: "caliza", origen: "L NEGRA", mes: "2026-11-08", destino: "PT 1", cantidad: 5 },
  ];

  it("en material × destino sale como 'Caliza (Pezucchi)', aparte de la Caliza propia y la de Loma Negra", () => {
    const m = toneladasPorMaterialYDestino(entradas, "2026-11");
    expect(m.filas.map((f) => f.etiqueta).sort()).toEqual(["Caliza", "Caliza (Pezucchi)", "Caliza de Loma Negra"]);
    const pez = m.filas.find((f) => f.etiqueta === "Caliza (Pezucchi)")!;
    expect(pez.porDestino["PT 1"]).toBe(40);
    expect(pez.porDestino["(sin destino)"]).toBe(10);
    expect(m.filas.find((f) => f.etiqueta === "Caliza")!.porDestino["PT 1"]).toBe(100); // la propia no se mezcla
  });

  it("en el detalle diario también", () => {
    const d = detalleDiarioPorDestino(
      entradas.map((e) => ({ fecha: e.mes, tipo: e.tipo, origen: e.origen, destino: e.destino, cantidad: e.cantidad })),
      "2026-11"
    );
    expect(d.filas.filter((f) => f.etiqueta === "Caliza (Pezucchi)").map((f) => f.fecha)).toEqual(["2026-11-06", "2026-11-07"]);
  });
});

describe("tipoDeLaPesada — Pezucchi es su propio tipo en fletero y pago", () => {
  it("origen Pezucchi → 'pezucchi', sea cual sea el tipo de la balanza", () => {
    expect(tipoDeLaPesada("caliza", "PEZUCCHI")).toBe("pezucchi");
    expect(tipoDeLaPesada(null, "pezzucchi")).toBe("pezucchi");
  });
  it("cualquier otro origen conserva el tipo", () => {
    expect(tipoDeLaPesada("caliza", "C3")).toBe("caliza");
    expect(tipoDeLaPesada("dolomita_d1", null)).toBe("dolomita_d1");
    expect(tipoDeLaPesada(null, "C3")).toBeNull();
  });
  it("'pezucchi' es 'Caliza (Pezucchi)': toneladas y con su propia tarifa", () => {
    const t = tipoDeAcarreo("pezucchi");
    expect(t?.etiqueta).toBe("Caliza (Pezucchi)");
    expect(t?.unidad).toBe("tonelada");
    expect(t?.tarifaDe).toBeUndefined();
  });
  it("'Materiales Pezzuchi' ya no es un tipo: es una sola línea, la de Caliza (Pezucchi)", () => {
    expect(tipoDeAcarreo("materiales_pezzuchi")).toBeNull();
    expect(TIPOS_DE_ACARREO.filter((x) => /pez{1,2}u?c{1,2}h?i/i.test(x.etiqueta + x.codigo))).toHaveLength(1);
  });
  it("la tarifa vigente de 'pezucchi' es la suya, no la de caliza", () => {
    const tarifas = [
      { tipo: "caliza", desde: "2026-11-01", hasta: null, tarifa: 1717.07 },
      { tipo: "pezucchi", desde: "2026-11-01", hasta: null, tarifa: 6892.86 },
    ];
    expect(tarifaVigente(tarifas, "pezucchi", "2026-11")?.tarifa).toBe(6892.86);
    expect(tarifaVigente(tarifas, "caliza", "2026-11")?.tarifa).toBe(1717.07);
  });
});
