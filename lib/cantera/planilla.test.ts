import { describe, it, expect } from "vitest";
import {
  fechaComoSeEscribe,
  coincideComoSeEscribe,
  resumenExplosivos,
  filaPerforacion,
  filaVoladura,
  filaBochon,
  filasDeConsumos,
  celdasParaConsumos,
  formulaDeTotalDeVoladura,
  COLUMNA_PESOS_DE_VOLADURA,
  columnasConFormula,
  celdasDeUnaFila,
} from "./planilla";
import { serialDelDia } from "@/lib/core/fechaDeSheets";
import type { Bochon, Voladura, Yacimiento } from "./types";

function voladura(p: Partial<Voladura>): Voladura {
  return {
    id: "1", codigo: "V01D625", yacimiento_id: "y1", anio: 2025, correlativo: 1,
    perf_inicio: null, perf_fin: null, pozos: null, metros_por_pozo: null,
    perf_tramos: null, vol_tramos: null, material: null, densidad_t_m3: null,
    burden_m: null, espaciamiento_m: null, perf_precio_usd_m: null, perf_tc_usd: null,
    perf_noches_sereno: null, perf_monto_noche: null,
    perf_odoo_move_id: null, perf_odoo_move_name: null, perf_odoo_empresa: null,
    perf_odoo_ref: null, perf_odoo_importe: null, perf_odoo_leido_en: null,
    perf_conforme: null, perf_conforme_obs: null, perf_conforme_por: null, perf_conforme_en: null,
    vol_fecha_carga: null, vol_fecha: null, vol_pozos: null, vol_metros_por_pozo: null,
    vol_burden_m: null, vol_espaciamiento_m: null, vol_tc_usd: null,
    explosivos_raw: null, toneladas_planilla: null,
    vol_odoo_move_id: null, vol_odoo_move_name: null, vol_odoo_empresa: null,
    vol_odoo_ref: null, vol_odoo_importe: null, vol_odoo_leido_en: null,
    vol_conforme: null, vol_conforme_obs: null, vol_conforme_por: null, vol_conforme_en: null,
    observaciones: null, origen: "sdg", sheets_pendiente: null, sheets_pendiente_en: null,
    cargado_por: null, cargado_en: "2025-09-19T00:00:00Z", actualizado_por: null, actualizado_en: null,
    ...p,
  };
}

function bochon(p: Partial<Bochon>): Bochon {
  return {
    id: "1", codigo: "B01D625", yacimiento_id: "y1", anio: 2025, correlativo: 1,
    voladura_codigo: null, inicio: null, fin: null, fecha_voladura: null,
    cantidad: null, metros_perforados: null, precio_usd_m: null, tc_usd: null,
    odoo_move_id: null, odoo_move_name: null, odoo_empresa: null, odoo_ref: null,
    odoo_importe: null, odoo_leido_en: null, conforme: null, conforme_obs: null,
    conforme_por: null, conforme_en: null, observaciones: null, origen: "sdg",
    sheets_pendiente: null, sheets_pendiente_en: null, cargado_por: null,
    cargado_en: "2025-09-19T00:00:00Z", actualizado_por: null, actualizado_en: null,
    ...p,
  };
}

const yacimiento: Yacimiento = {
  id: "y1", codigo: "D6", nombre: "D6", material: "Dolomita", densidad_t_m3: 2.65,
  burden_m: 2.8, espaciamiento_m: 2.5, activo: true, orden: 1,
};

describe("fechaComoSeEscribe", () => {
  it("d/m/yyyy, nunca m/d", () => {
    expect(fechaComoSeEscribe("2026-09-08")).toBe("8/9/2026");
  });
  it("null y vacío dan celda vacía", () => {
    expect(fechaComoSeEscribe(null)).toBe("");
  });
});

describe("coincideComoSeEscribe", () => {
  it("mapea las cuatro lecturas, con el vocabulario ya usado en la planilla", () => {
    expect(coincideComoSeEscribe("coincide")).toBe("COINCIDE");
    expect(coincideComoSeEscribe("revisar")).toBe("NO COINCIDE");
    expect(coincideComoSeEscribe("sin_factura")).toBe("");
    expect(coincideComoSeEscribe("sin_monto")).toBe("");
  });
});

describe("resumenExplosivos", () => {
  it("sólo junta los de tipo detonador (el explosivo a granel), salteando accesorios y servicio", () => {
    const texto = resumenExplosivos([
      { insumo: "emulex", cantidad: 235, precio_usd: 4.24, tipo: "detonador" },
      { insumo: "anfo premium", cantidad: 845, precio_usd: 1.1, tipo: "detonador" },
      { insumo: "Detonadores x 4,80", cantidad: 30, precio_usd: 5.34, tipo: "otros_insumos" },
      { insumo: "Servicio de voladura", cantidad: 1, precio_usd: null, tipo: "voladura" },
    ]);
    expect(texto).toBe("emulex: 235 - anfo premium: 845");
  });
});

describe("filaPerforacion", () => {
  it("arma las 13 columnas en el orden de la planilla", () => {
    const v = voladura({
      perf_inicio: "2025-09-19", perf_fin: "2025-09-19",
      perf_tramos: [{ pozos: 36, metros: 3 }],
      perf_precio_usd_m: 13.43, perf_tc_usd: 1515,
      perf_odoo_ref: "FC A 0002-00002748",
    });
    const fila = filaPerforacion(v, yacimiento);
    expect(fila).toHaveLength(13);
    expect(fila[0]).toBe("V01D625");
    expect(fila[1]).toBe(serialDelDia("2025-09-19")); // el serial, no el texto: un número no se interpreta
    expect(fila[3]).toBe("D6");
    expect(fila[4]).toBe(3); // profundidad promedio
    expect(fila[5]).toBe(36); // pozos
    expect(fila[6]).toBe(108); // metros totales
    expect(fila[10]).toBe("FC A 0002-00002748");
  });

  it("sin datos de malla, las celdas numéricas quedan vacías y no en '0' o 'NaN'", () => {
    const fila = filaPerforacion(voladura({}), null);
    expect(fila[4]).toBe("");
    expect(fila[5]).toBe("");
    expect(fila[9]).toBe(""); // el monto, sin precio ni TC
  });
});

describe("filaVoladura", () => {
  it("arma las 19 columnas, con las volados igual a los perforados si no hay override", () => {
    const v = voladura({
      perf_tramos: [{ pozos: 36, metros: 3 }],
      vol_fecha: "2025-09-19",
      vol_tc_usd: 1515,
      densidad_t_m3: 2.65,
    });
    const consumos = [{ insumo: "Emulex", cantidad: 48.5, precio_usd: 4.24, tipo: "detonador" }];
    const fila = filaVoladura(v, yacimiento, consumos);
    expect(fila).toHaveLength(19);
    expect(fila[4]).toBe(36); // Pozos
    expect(fila[13]).toBe(36); // Pozos volados = igual, sin override
    expect(fila[14]).toBe(108); // Metros volados = igual
    expect(fila[7]).toBe("Emulex: 48,5"); // Explosivos: coma decimal, como la escribe la planilla
    expect(Number(fila[18])).toBeCloseTo(18.55, 5); // Factor t/m = densidad × burden × espaciamiento
  });

  it("prioriza toneladas_planilla sobre la fórmula, para no pisar el histórico", () => {
    const v = voladura({ perf_tramos: [{ pozos: 36, metros: 3 }], densidad_t_m3: 2.65, toneladas_planilla: 1687 });
    const fila = filaVoladura(v, yacimiento, []);
    expect(fila[6]).toBe(1687); // Toneladas
  });
});

describe("filaBochon", () => {
  it("escribe cantidad y metros_perforados en las mismas columnas de las que se leyó al importar", () => {
    const b = bochon({ cantidad: 197, metros_perforados: 1, precio_usd_m: 5.07, tc_usd: 1515 });
    const fila = filaBochon(b, yacimiento);
    expect(fila).toHaveLength(13);
    expect(fila[6]).toBe(1); // "Metros perf." = metros_perforados
    expect(fila[7]).toBe(197); // "Perforaciones" = cantidad
  });

  it("sin inicio ni fin, la fecha de la voladura va en las dos columnas: sin 'Fecha fin' el informe de la planilla no lo cuenta", () => {
    const fila = filaBochon(bochon({ fecha_voladura: "2026-11-13", inicio: null, fin: null }), yacimiento);
    expect(fila[1]).toBe(46339); // Fecha inicio: 13/11/2026 como serial
    expect(fila[2]).toBe(46339); // Fecha fin
  });

  it("una fecha de fin cargada a mano no se pisa con la de la voladura salvo que ésta exista", () => {
    const soloFin = filaBochon(bochon({ fecha_voladura: null, inicio: "2026-11-10", fin: "2026-11-12" }), yacimiento);
    expect(soloFin[1]).toBe(46336); // 10/11/2026
    expect(soloFin[2]).toBe(46338); // 12/11/2026
  });
});

/*
 * Cantera escribe con `USER_ENTERED` y las observaciones son el unico campo
 * de texto libre de las tres pestanas. El precedente es del 19/10/2026: un
 * lazo de IMPORTRANGE dejo las once pestanas de Compras en blanco un dia.
 */
describe("las observaciones no entran como formula", () => {
  const yac = null;

  it("se escapan en las tres filas", () => {
    const v = voladura({ observaciones: "=IMPORTRANGE(\"https://x\";\"A1\")" });
    const b = bochon({ observaciones: "-se corto la mecha" });

    expect(filaPerforacion(v, yac)[12]).toBe("'=IMPORTRANGE(\"https://x\";\"A1\")");
    expect(filaVoladura(v, yac, [])[12]).toBe("'=IMPORTRANGE(\"https://x\";\"A1\")");
    expect(filaBochon(b, yac)[12]).toBe("'-se corto la mecha");
  });

  it("un texto normal no cambia", () => {
    const v = voladura({ observaciones: "malla 3x3 - salio bien" });
    expect(filaPerforacion(v, yac)[12]).toBe("malla 3x3 - salio bien");
  });

  /* Lo contrario tambien importa: el codigo ordena y los montos se suman. */
  it("el codigo y los numeros no se tocan", () => {
    const v = voladura({ codigo: "V01D625", vol_tc_usd: 1350 });
    expect(filaVoladura(v, yac, [])[0]).toBe("V01D625");
    expect(filaVoladura(v, yac, [])[8]).toBe(1350); // y viajan como número
  });
});

/*
 * El 13/11/2026 la primera escritura real del espejo dejó la planilla (es_AR)
 * con "5.5" como la fecha del 5 de mayo (46147), "415.8" como 4158 y toneladas
 * de 41.579.999.999.999.900. Un decimal tiene que viajar como número, nunca
 * como un texto con punto.
 */
describe("los decimales y las fechas viajan como número", () => {
  const yac: Yacimiento = { ...yacimiento, burden_m: 2.5, espaciamiento_m: 2.7, densidad_t_m3: 2.7 };

  it("ninguna celda numérica es un texto con punto decimal", () => {
    const v = voladura({
      perf_inicio: "2026-10-23", perf_fin: "2026-10-23", vol_fecha_carga: "2026-10-23", vol_fecha: "2026-10-23",
      perf_tramos: [{ pozos: 4, metros: 5.5 }], perf_precio_usd_m: 12.81, perf_tc_usd: 1550, vol_tc_usd: 1550,
    });
    const consumos = [{ insumo: "Emulex", cantidad: 62.5, precio_usd: 4.24, tipo: "detonador" }];
    for (const celda of [...filaPerforacion(v, yac), ...filaVoladura(v, yac, consumos)]) {
      if (typeof celda === "string") expect(celda).not.toMatch(/^-?\d+\.\d+$/);
    }
    expect(filaPerforacion(v, yac)[4]).toBe(5.5);
    expect(filaPerforacion(v, yac)[8]).toBe(12.81);
    expect(filaVoladura(v, yac, consumos)[15]).toBe(2.5); // burden
  });

  it("un año de menos de 2000 (un 26 mal tipeado) deja la celda vacía y no un serial negativo", () => {
    const v = voladura({ vol_fecha_carga: "0026-10-16", vol_fecha: "2026-10-16" });
    expect(filaVoladura(v, yac, [])[1]).toBe("");
    expect(filaVoladura(v, yac, [])[2]).toBe(serialDelDia("2026-10-16"));
  });
});

describe("filasDeConsumos", () => {
  const renglones = [
    { insumo: "Emulex", cantidad: 50, precio_usd: 4.24, tipo: "detonador" },
    { insumo: "Mecha lenta", cantidad: 2, precio_usd: 1.36, tipo: "otros_insumos" },
  ];

  it("una fila por insumo, de la A a la E: código, tipo como lo escribe la planilla, insumo, cantidad y precio", () => {
    const filas = filasDeConsumos("V07C126", renglones);
    expect(filas[0]).toEqual(["V07C126", "Detonador", "Emulex", 50, 4.24]);
    expect(filas[1]).toEqual(["V07C126", "Otros insumos", "Mecha lenta", 2, 1.36]);
  });

  it("cantidad y precio van como número —no como texto que la planilla interprete a su manera—", () => {
    const filas = filasDeConsumos("V07C126", renglones);
    expect(typeof filas[0][3]).toBe("number");
    expect(typeof filas[0][4]).toBe("number");
  });

  it("cierra con el servicio de voladura: cantidad 1 y precio 4%, que es lo que su fórmula de Total USD espera", () => {
    const filas = filasDeConsumos("V07C126", renglones);
    expect(filas).toHaveLength(3);
    expect(filas[2]).toEqual(["V07C126", "Voladura", "servicios de voladuras", 1, "4%"]);
  });

  it("el servicio no se guarda en el sistema, pero si llegara un renglón 'voladura' no se duplica", () => {
    const conServicio = [...renglones, { insumo: "Servicio", cantidad: 1, precio_usd: 0.04, tipo: "voladura" }];
    expect(filasDeConsumos("V07C126", conServicio).filter((f) => f[1] === "Voladura")).toHaveLength(1);
  });

  it("sin insumos con precio no hay base para el 4%: no se escribe servicio", () => {
    expect(filasDeConsumos("V01D126", [])).toEqual([]);
    expect(filasDeConsumos("V01D126", [{ insumo: "Emulex", cantidad: 10, precio_usd: null, tipo: "detonador" }])).toHaveLength(1);
  });

  it("un renglón sin cantidad no se escribe, y un precio vacío queda vacío", () => {
    const filas = filasDeConsumos("V01D126", [
      { insumo: "x", cantidad: null, precio_usd: 1, tipo: "detonador" },
      { insumo: "Anfo", cantidad: 5, precio_usd: null, tipo: "detonador" },
    ]);
    expect(filas).toEqual([["V01D126", "Detonador", "Anfo", 5, ""]]);
  });

  it("los renglones en cero —insumos del catálogo que no se usaron— no se escriben", () => {
    const filas = filasDeConsumos("V18C326", [
      { insumo: "Emulex", cantidad: 140, precio_usd: 4.24, tipo: "detonador" },
      { insumo: "Matriz UG", cantidad: 0, precio_usd: 2.83, tipo: "detonador" },
      { insumo: "Booster 450 grs", cantidad: 0, precio_usd: 10.87, tipo: "otros_insumos" },
    ]);
    expect(filas.map((f) => f[2])).toEqual(["Emulex", "servicios de voladuras"]);
  });

  it("un tipo desconocido cae en 'Otros insumos', como en el informe", () => {
    expect(filasDeConsumos("V01D126", [{ insumo: "x", cantidad: 1, precio_usd: 1, tipo: null }])[0][1]).toBe("Otros insumos");
  });
});

describe("celdasParaConsumos", () => {
  // La columna A de CONSUMOS desde la fila 2: filas 2 a 8
  const columnaA = [["V01"], ["V01"], ["V02"], ["V02"], ["V02"], [""], ["V03"]];
  const una = (codigo: string, ...resto: (string | number)[]) => [codigo, "Detonador", "Emulex", ...resto];

  it("un código nuevo se agrega después de la última fila con datos, no en el hueco del medio", () => {
    const celdas = celdasParaConsumos("CONSUMOS", columnaA, "V04", [una("V04", 10, 4.24), una("V04", 5, 4.24)]);
    expect([...new Set(celdas.map((c) => c.fila))]).toEqual([9, 10]); // la última con datos es la 8 (V03)
  });

  it("un código que ya está se reescribe sobre sus mismas filas", () => {
    const celdas = celdasParaConsumos("CONSUMOS", columnaA, "V02", [una("V02", 1, 1), una("V02", 2, 2), una("V02", 3, 3)]);
    expect([...new Set(celdas.map((c) => c.fila))]).toEqual([4, 5, 6]);
  });

  it("si ahora hay menos renglones, las filas que sobran se vacían de la A a la E, no se borran", () => {
    const celdas = celdasParaConsumos("CONSUMOS", columnaA, "V02", [una("V02", 1, 1)]);
    const vaciadas = celdas.filter((c) => c.valor === "" && (c.fila === 5 || c.fila === 6));
    expect(vaciadas).toHaveLength(10); // 2 filas × 5 columnas
    expect(celdas.filter((c) => c.fila === 4 && c.valor !== "")).toHaveLength(5);
  });

  it("si ahora hay más, el sobrante se agrega al final", () => {
    const celdas = celdasParaConsumos("CONSUMOS", columnaA, "V01", [una("V01", 1, 1), una("V01", 2, 2), una("V01", 3, 3)]);
    expect([...new Set(celdas.map((c) => c.fila))]).toEqual([2, 3, 9]);
  });

  it("sin renglones —al borrar la voladura— vacía todas las suyas", () => {
    const celdas = celdasParaConsumos("CONSUMOS", columnaA, "V01", []);
    expect([...new Set(celdas.map((c) => c.fila))]).toEqual([2, 3]);
    expect(celdas.every((c) => c.valor === "")).toBe(true);
  });

  it("nunca escribe la F ni la G —son fórmulas de la planilla— ni toca filas de otros códigos", () => {
    const celdas = celdasParaConsumos("CONSUMOS", columnaA, "V02", [una("V02", 1, 1)]);
    expect(Math.max(...celdas.map((c) => c.columna))).toBeLessThanOrEqual(4); // E
    expect(celdas.some((c) => c.fila === 2 || c.fila === 3 || c.fila === 8)).toBe(false);
  });

  it("una pestaña sin datos todavía empieza en la fila 2", () => {
    const celdas = celdasParaConsumos("CONSUMOS", [], "V01", [una("V01", 1, 1)]);
    expect(celdas[0].fila).toBe(2);
  });
});

describe("el total de la voladura en la planilla", () => {
  it("es la fórmula de la planilla —suma los consumos del mismo código—, con la fila de cada una", () => {
    expect(formulaDeTotalDeVoladura(83)).toBe("=SUMIF(CONSUMOS!$A83:$A;A83;CONSUMOS!$G83:$G)");
    expect(formulaDeTotalDeVoladura(2)).toBe("=SUMIF(CONSUMOS!$A2:$A;A2;CONSUMOS!$G2:$G)");
  });
  it("la columna es la J (Pesos) de VOLADURAS", () => {
    expect(COLUMNA_PESOS_DE_VOLADURA).toBe(9);
    expect("ABCDEFGHIJ"[COLUMNA_PESOS_DE_VOLADURA]).toBe("J");
  });
});

describe("el espejo no escribe sobre fórmulas", () => {
  // Una fila de VOLADURAS leída con las fórmulas a la vista
  const fila = ["V21D126", 46325, 46325, "D1", "=VLOOKUP(A81;'PERFORACIÓN'!$A$2:$G;6;FALSE)", "=VLOOKUP(A81;'PERFORACIÓN'!$A$2:$G;7;FALSE)", "=IF(...)", "=IFERROR(TEXTJOIN(...))", 1560, "=SUMIF(CONSUMOS!$A81:$A;A81;CONSUMOS!$G81:$G)"];

  it("detecta qué columnas tienen fórmula", () => {
    expect([...columnasConFormula(fila)]).toEqual([4, 5, 6, 7, 9]);
  });
  it("una fila que no existe o sin fórmulas no tiene ninguna", () => {
    expect(columnasConFormula(undefined).size).toBe(0);
    expect(columnasConFormula(["V01", "x", 3]).size).toBe(0);
  });
  it("de lo que se quiere escribir, saltea las celdas con fórmula y los null", () => {
    const quiero = ["V21D126", "1/11/2026", "1/11/2026", "D1", "15", "52.5", "956.8", "Emulex: 50", "1600", null];
    const celdas = celdasDeUnaFila("VOLADURAS", 81, quiero, columnasConFormula(fila));
    expect(celdas.map((c) => c.columna)).toEqual([0, 1, 2, 3, 8]); // E, F, G, H y J no se tocan
    expect(celdas.every((c) => c.fila === 81 && c.pestana === "VOLADURAS")).toBe(true);
  });
  it("sin fórmulas, se escribe todo lo que no sea null", () => {
    expect(celdasDeUnaFila("X", 2, ["a", null, "c"], new Set()).map((c) => c.columna)).toEqual([0, 2]);
  });
});
