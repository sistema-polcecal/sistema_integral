import { describe, it, expect } from "vitest";
import {
  armarTablasDeAcarreo,
  origenDeLaPesada,
  type CargaManualParaInforme,
  type PesadaParaInforme,
} from "./informeAcarreo";
import type { Tabla } from "./informeTablas";

const p = (origen: string | null, tipo: string | null, toneladas: number, fecha = "2026-10-10"): PesadaParaInforme => ({
  fecha, origen, tipo, toneladas,
});
const manual = (tipo: string, cantidad: number, fecha = "2026-10-12"): CargaManualParaInforme => ({ fecha, tipo, cantidad });

function tablas(pesadas: PesadaParaInforme[], manuales: CargaManualParaInforme[] = [], desde = "2026-10-01", hasta = "2026-10-31") {
  const [origen, material, matriz] = armarTablasDeAcarreo(pesadas, manuales, desde, hasta, "mes");
  return { origen, material, matriz };
}

/** El valor de una columna en la fila cuya primera celda es `etiqueta`. */
function celda(t: Tabla, etiqueta: string, columna: number): unknown {
  const f = t.filas.find((x) => x.celdas[0] === etiqueta);
  if (!f) throw new Error(`falta la fila «${etiqueta}» en ${t.id}`);
  const c = f.celdas[columna];
  return c !== null && typeof c === "object" ? c.v : c;
}
const total = (t: Tabla, columna = 1) => celda(t, t.id === "acarreo-matriz" ? "TOTAL" : "TOTAL ACARREADO", columna) as number;
const etiquetas = (t: Tabla) => t.filas.map((f) => f.celdas[0]);

describe("origenDeLaPesada", () => {
  it("el origen no depende de mayúsculas ni de espacios", () => {
    expect(origenDeLaPesada("L NEGRA").etiqueta).toBe("Loma Negra");
    expect(origenDeLaPesada("lnegra").etiqueta).toBe("Loma Negra");
    expect(origenDeLaPesada("P T 2").clave).toBe("PT 2");
    expect(origenDeLaPesada("pt2").etiqueta).toBe("PT 2");
  });

  it("Pavone y Serjen son el mismo origen: es la misma piedra", () => {
    expect(origenDeLaPesada("PAVONE").clave).toBe(origenDeLaPesada("SERJEN").clave);
  });

  it("Pezucchi se reconoce con una o con dos z", () => {
    expect(origenDeLaPesada("PEZUCCHI").etiqueta).toBe("Pezucchi");
    expect(origenDeLaPesada("Pezzucchi").etiqueta).toBe("Pezucchi");
  });

  it("los cuatro yacimientos propios son propios; todo lo demás, no", () => {
    for (const y of ["D1", "D6", "C1", "C3"]) expect(origenDeLaPesada(y).grupo).toBe("propio");
    for (const o of ["L NEGRA", "PT 1", "PEZUCCHI", "RESERVA A"]) expect(origenDeLaPesada(o).grupo).toBe("otro");
  });

  it("un origen desconocido se conserva como lo escribieron, no se fuerza a uno conocido", () => {
    expect(origenDeLaPesada("La Alcancia").etiqueta).toBe("LA ALCANCIA");
  });

  it("sin origen es «sin origen», no un yacimiento", () => {
    expect(origenDeLaPesada(null).etiqueta).toBe("Sin origen cargado");
    expect(origenDeLaPesada("   ").etiqueta).toBe("Sin origen cargado");
  });
});

describe("las tres tablas cierran contra el mismo total", () => {
  // Octubre/2026 real, en chico: incluye lo que la pantalla de Acarreo deja afuera
  // (PT 1, dolomita con origen L NEGRA) y lo cargado a mano de Pezucchi.
  const pesadas = [
    p("D1", "dolomita_d1", 8342.2),
    p("C3", "chocolata_3", 1960.8),
    p("C1", "chocolata_1", 1465.4),
    p("C3", "caliza", 1429.4),
    p("PT 2", "dolomita_d1", 1371.9),
    p("L NEGRA", "caliza", 1213.5),
    p("C3", "chocolata_1", 477.6),
    p("PT 1", "finos_chocolata", 129.0),
    p("SERJEN", "material_desde_pavone", 89.9),
    p("PT 1", "estabilizado_a_cantera", 37.7),
    p("C1", "chocolata_3", 23.0),
    p("L NEGRA", "dolomita_d1", 21.3),
  ];
  const manuales = [manual("pezucchi", 63.66), manual("horas_destape", 94), manual("viaje_de_bloques", 158)];
  const esperado = pesadas.reduce((s, x) => s + x.toneladas, 0) + 63.66;

  it("el total es lo que dice la balanza más lo cargado a mano en toneladas", () => {
    const { origen, material, matriz } = tablas(pesadas, manuales);
    expect(total(origen)).toBeCloseTo(esperado, 6);
    expect(total(material)).toBeCloseTo(esperado, 6);
    expect(total(matriz, matriz.columnas.length - 1)).toBeCloseTo(esperado, 6);
  });

  it("las horas y los viajes cargados a mano no son material y no entran", () => {
    const sinManual = tablas(pesadas, []);
    const conHorasYViajes = tablas(pesadas, [manual("horas_destape", 94), manual("viaje_de_bloques", 158), manual("viajes_estabilizado", 5)]);
    expect(total(conHorasYViajes.origen)).toBeCloseTo(total(sinManual.origen), 6);
  });

  it("cada fila de origen es la suma de lo suyo y los subtotales cuadran con el total", () => {
    const { origen } = tablas(pesadas, manuales);
    const filas = origen.filas;
    const suma = (tipo: string) => filas.filter((f) => f.tipo === tipo).reduce((s, f) => s + ((f.celdas[1] as number) ?? 0), 0);
    expect(celda(origen, "Subtotal yacimientos propios", 1) as number).toBeCloseTo(8342.2 + 1960.8 + 1465.4 + 1429.4 + 477.6 + 23.0, 6);
    // propios + otros = total, y la suma de los renglones de datos también
    const propios = celda(origen, "Subtotal yacimientos propios", 1) as number;
    const otros = celda(origen, "Subtotal traído de otro lado", 1) as number;
    expect(propios + otros).toBeCloseTo(total(origen), 6);
    expect(suma("dato")).toBeCloseTo(total(origen), 6);
  });

  it("D1, C1 y C3 dan lo mismo que la pantalla de Acarreo (por el origen de cada pesada)", () => {
    const { origen } = tablas(pesadas, manuales);
    expect(celda(origen, "D1", 1)).toBeCloseTo(8342.2, 6);
    expect(celda(origen, "C1", 1)).toBeCloseTo(1465.4 + 23.0, 6);
    expect(celda(origen, "C3", 1)).toBeCloseTo(1960.8 + 1429.4 + 477.6, 6);
  });

  it("lo traído de otro lado aparece, con Pezucchi sumando lo cargado a mano", () => {
    const { origen } = tablas(pesadas, manuales);
    expect(celda(origen, "Loma Negra", 1)).toBeCloseTo(1213.5 + 21.3, 6); // todo lo que vino de ahí, no sólo la caliza
    expect(celda(origen, "Pavone / Serjen", 1)).toBeCloseTo(89.9, 6);
    expect(celda(origen, "Pezucchi", 1)).toBeCloseTo(63.66, 6);
    expect(celda(origen, "PT 2", 1)).toBeCloseTo(1371.9, 6);
  });

  it("lo que la pantalla deja afuera está: PT 1 aparece con sus toneladas", () => {
    const { origen } = tablas(pesadas, manuales);
    expect(celda(origen, "PT 1", 1)).toBeCloseTo(129.0 + 37.7, 6);
  });

  it("los porcentajes suman 100 y el total es 100 %", () => {
    const { origen } = tablas(pesadas, manuales);
    const datos = origen.filas.filter((f) => f.tipo === "dato").map((f) => f.celdas[2] as number);
    expect(datos.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 9);
    expect(celda(origen, "TOTAL ACARREADO", 2)).toBe(1);
  });

  it("la matriz cruza bien: la caliza de C3 y la chocolata 1 de C3 son celdas distintas", () => {
    const { matriz } = tablas(pesadas, manuales);
    const columna = (nombre: string) => matriz.columnas.findIndex((c) => c.titulo === nombre);
    expect(celda(matriz, "Caliza", columna("C3"))).toBeCloseTo(1429.4, 6);
    expect(celda(matriz, "Chocolata 1", columna("C3"))).toBeCloseTo(477.6, 6);
    expect(celda(matriz, "Chocolata 1", columna("C1"))).toBeCloseTo(1465.4, 6);
    // y la caliza de Loma Negra es otro renglón que la de cantera propia
    expect(celda(matriz, "Caliza de Loma Negra", columna("Loma Negra"))).toBeCloseTo(1213.5, 6);
  });

  it("el total de cada columna de la matriz es el de su fila en la tabla por origen", () => {
    const { matriz, origen } = tablas(pesadas, manuales);
    for (const nombre of ["D1", "C1", "C3", "Loma Negra", "PT 1", "PT 2", "Pavone / Serjen", "Pezucchi"]) {
      const i = matriz.columnas.findIndex((c) => c.titulo === nombre);
      expect(celda(matriz, "TOTAL", i), nombre).toBeCloseTo(celda(origen, nombre, 1) as number, 6);
    }
  });
});

describe("el material", () => {
  it("separa la caliza de Loma Negra, la de Pezucchi y la dolomita de PT 2 de las de cantera propia", () => {
    const { material } = tablas([
      p("C3", "caliza", 100),
      p("L NEGRA", "caliza", 200),
      p("PEZUCCHI", "caliza", 300),
      p("D1", "dolomita_d1", 400),
      p("PT 2", "dolomita_d1", 500),
    ]);
    expect(celda(material, "Caliza", 1)).toBe(100);
    expect(celda(material, "Caliza de Loma Negra", 1)).toBe(200);
    expect(celda(material, "Caliza (Pezucchi)", 1)).toBe(300);
    expect(celda(material, "Dolomita D1", 1)).toBe(400);
    expect(celda(material, "Dolomita D1 de PT 2", 1)).toBe(500);
  });

  it("Pezucchi de la balanza y Pezucchi cargado a mano son un solo renglón", () => {
    const { material } = tablas([p("PEZUCCHI", "caliza", 100)], [manual("pezucchi", 50)]);
    expect(celda(material, "Caliza (Pezucchi)", 1)).toBe(150);
  });

  it("lo que viene de Pezucchi es Pezucchi aunque el material no sea caliza", () => {
    const { material } = tablas([p("PEZUCCHI", "arcilla", 40)]);
    expect(celda(material, "Caliza (Pezucchi)", 1)).toBe(40);
    expect(etiquetas(material)).not.toContain("Arcilla");
  });

  it("va de más a menos toneladas, con lo que no tiene tipo al final", () => {
    const { material } = tablas([p("D1", "dolomita_d1", 10), p("C1", "chocolata_1", 90), p("C3", null, 500)]);
    expect(etiquetas(material)).toEqual(["Chocolata 1", "Dolomita D1", "Sin tipo cargado", "TOTAL ACARREADO"]);
  });
});

describe("lo que no se puede clasificar se dice", () => {
  it("una pesada sin origen no desaparece: tiene su fila y la nota lo aclara", () => {
    const { origen } = tablas([p("D1", "dolomita_d1", 100), p(null, "dolomita_d1", 18.2)]);
    expect(celda(origen, "Sin origen cargado", 1)).toBeCloseTo(18.2, 6);
    expect(total(origen)).toBeCloseTo(118.2, 6);
    expect(origen.aviso).toContain("18,2 t de pesadas no tienen origen cargado");
  });

  it("una carga a mano en toneladas que no es Pezucchi va aparte, sin origen", () => {
    const { origen } = tablas([p("D1", "dolomita_d1", 100)], [manual("caliza", 30)]);
    expect(celda(origen, "Cargado a mano, sin origen", 1)).toBe(30);
    expect(origen.aviso).toContain("30,0 t cargadas a mano no tienen origen");
  });

  it("una pesada sin tipo no desaparece de la tabla de material, y se avisa", () => {
    const { material } = tablas([p("C3", "chocolata_3", 100), p("C3", null, 8.3)]);
    expect(celda(material, "Sin tipo cargado", 1)).toBeCloseTo(8.3, 6);
    expect(total(material)).toBeCloseTo(108.3, 6);
    expect(material.aviso).toContain("8,3 t de pesadas no tienen tipo de material cargado");
  });

  it("las aclaraciones y los avisos son cosas distintas: sin datos dudosos no hay aviso", () => {
    const { origen, material } = tablas([p("PT 2", "dolomita_d1", 10), p("D1", "dolomita_d1", 5)]);
    expect(origen.nota).toContain("piedra de D1"); // se aclara...
    expect(origen.aviso).toBeUndefined(); // ...pero no hay nada que advertir
    expect(material.aviso).toBeUndefined();
  });

  it("la nota de Pezucchi dice cuánto fue a mano", () => {
    const { origen } = tablas([], [manual("pezucchi", 63.66)]);
    expect(origen.nota).toContain("Pezucchi incluye 63,7 t cargadas a mano");
  });

  it("explica lo de PT 2 y lo de Pavone/Serjen sólo si están", () => {
    const con = tablas([p("PT 2", "dolomita_d1", 10), p("SERJEN", "material_desde_pavone", 5)]).origen.nota ?? "";
    expect(con).toContain("piedra de D1");
    expect(con).toContain("Pavone y Serjen van juntos");
    expect(tablas([p("D1", "dolomita_d1", 10)]).origen.nota).toBeUndefined();
  });

  it("un origen que el sistema no conoce tiene su propia fila", () => {
    const { origen } = tablas([p("D1", "dolomita_d1", 10), p("La Alcancia", "caliza", 7)]);
    expect(celda(origen, "LA ALCANCIA", 1)).toBe(7);
  });
});

describe("el período", () => {
  const todas = [
    p("D1", "dolomita_d1", 1, "2026-09-30"),
    p("D1", "dolomita_d1", 10, "2026-10-01"),
    p("D1", "dolomita_d1", 100, "2026-10-31"),
    p("D1", "dolomita_d1", 1000, "2026-11-01"),
  ];

  it("incluye los dos extremos y deja afuera lo de antes y lo de después", () => {
    expect(total(tablas(todas).origen)).toBe(110);
  });

  it("un hasta con día 31 en un mes de 30 —como lo arma rangoDelMes— funciona", () => {
    const noviembre = [p("D1", "dolomita_d1", 5, "2026-11-30"), p("D1", "dolomita_d1", 7, "2026-12-01")];
    expect(total(tablas(noviembre, [], "2026-11-01", "2026-11-31").origen)).toBe(5);
  });

  it("filtra también lo cargado a mano", () => {
    const { origen } = tablas([], [manual("pezucchi", 10, "2026-09-30"), manual("pezucchi", 20, "2026-10-15")]);
    expect(celda(origen, "Pezucchi", 1)).toBe(20);
  });
});

describe("sin acarreo", () => {
  it("las tres tablas salen igual, vacías, y lo dicen", () => {
    const { origen, material, matriz } = tablas([]);
    for (const t of [origen, material, matriz]) {
      expect(t.filas).toEqual([]);
      expect(t.vacio).toContain("Sin acarreo");
    }
    expect(origen.nota).toBeUndefined();
  });

  it("toneladas en cero no crean filas", () => {
    expect(tablas([p("D1", "dolomita_d1", 0)]).origen.filas).toEqual([]);
  });
});

describe("la matriz con muchos orígenes", () => {
  it("junta los más chicos en «Otros orígenes» sin perder toneladas", () => {
    const origenes = ["D1", "C1", "C3", "L NEGRA", "PEZUCCHI", "PT 1", "PT 2", "PT 3", "RESERVA A", "RESERVA B", "GALPON 1"];
    const pesadas = origenes.map((o, i) => p(o, "caliza", 100 + i));
    const { matriz, origen } = tablas(pesadas);
    expect(matriz.columnas.map((c) => c.titulo)).toContain("Otros orígenes");
    expect(matriz.columnas.length).toBeLessThanOrEqual(1 + 9 + 1); // material + hasta 9 orígenes + total
    expect(total(matriz, matriz.columnas.length - 1)).toBeCloseTo(total(origen), 6);
  });
});
