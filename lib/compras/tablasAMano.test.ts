import { describe, it, expect } from "vitest";
import {
  normalizarCarbonilla,
  normalizarEnvases,
  totalDeCarbonilla,
  totalDeEnvases,
  controlDeToneladas,
  envasesParaEditar,
  TOLERANCIA_EN_TONELADAS,
} from "./tablasAMano";

describe("normalizarCarbonilla", () => {
  it("devuelve una lista vacia cuando la columna nunca se cargo", () => {
    expect(normalizarCarbonilla([])).toEqual([]);
  });

  it("tolera un null o cualquier cosa que no sea una lista", () => {
    expect(normalizarCarbonilla(null)).toEqual([]);
    expect(normalizarCarbonilla("nada")).toEqual([]);
    expect(normalizarCarbonilla({ proveedor: "X" })).toEqual([]);
  });

  it("conserva las filas que tienen proveedor", () => {
    const filas = normalizarCarbonilla([
      { proveedor: "CARBOSUR", toneladas: 120.5, precio_por_tonelada: 48000 },
    ]);
    expect(filas).toEqual([
      { proveedor: "CARBOSUR", toneladas: 120.5, precio_por_tonelada: 48000 },
    ]);
  });

  it("descarta la fila sin proveedor, que es la que no se puede mostrar", () => {
    const filas = normalizarCarbonilla([
      { proveedor: "", toneladas: 10, precio_por_tonelada: 1 },
      { toneladas: 10, precio_por_tonelada: 1 },
      { proveedor: "   ", toneladas: 10, precio_por_tonelada: 1 },
    ]);
    expect(filas).toEqual([]);
  });

  it("pone cero donde el numero no es un numero, en vez de tirar la fila entera", () => {
    const filas = normalizarCarbonilla([
      { proveedor: "CARBOSUR", toneladas: "mucho", precio_por_tonelada: null },
    ]);
    expect(filas).toEqual([
      { proveedor: "CARBOSUR", toneladas: 0, precio_por_tonelada: 0 },
    ]);
  });
});

describe("totalDeCarbonilla", () => {
  it("suma toneladas por precio de cada fila", () => {
    const total = totalDeCarbonilla([
      { proveedor: "A", toneladas: 100, precio_por_tonelada: 50000 },
      { proveedor: "B", toneladas: 10.5, precio_por_tonelada: 40000 },
    ]);
    expect(total).toBe(100 * 50000 + 10.5 * 40000);
  });

  it("da cero sin filas", () => {
    expect(totalDeCarbonilla([])).toBe(0);
  });
});

describe("controlDeToneladas", () => {
  it("dice que coinciden cuando lo cargado da lo que midio el sistema", () => {
    const c = controlDeToneladas(
      [{ proveedor: "A", toneladas: 822.24, precio_por_tonelada: 1 }],
      822.24
    );
    expect(c).toEqual({ tipo: "coinciden", cargadas: 822.24, medidas: 822.24 });
  });

  it("no suena por un redondeo de pocos kilos", () => {
    const c = controlDeToneladas(
      [{ proveedor: "A", toneladas: 822.2, precio_por_tonelada: 1 }],
      822.24
    );
    expect(c.tipo).toBe("coinciden");
  });

  it("avisa cuando falta un camion, que es el error que importa", () => {
    const c = controlDeToneladas(
      [{ proveedor: "A", toneladas: 803.5, precio_por_tonelada: 1 }],
      822.24
    );
    expect(c.tipo).toBe("faltan");
    if (c.tipo === "faltan") expect(c.diferencia).toBeCloseTo(18.74, 2);
  });

  it("avisa tambien cuando lo cargado se pasa", () => {
    const c = controlDeToneladas(
      [{ proveedor: "A", toneladas: 900, precio_por_tonelada: 1 }],
      822.24
    );
    expect(c.tipo).toBe("sobran");
    if (c.tipo === "sobran") expect(c.diferencia).toBeCloseTo(77.76, 2);
  });

  it("con la tabla vacia no dice nada: todavia no se empezo a cargar", () => {
    expect(controlDeToneladas([], 822.24)).toEqual({ tipo: "sin_cargar" });
  });

  it("la tolerancia es medio camion largo y esta escrita, no dispersa", () => {
    expect(TOLERANCIA_EN_TONELADAS).toBe(0.5);
  });
});

describe("normalizarEnvases", () => {
  it("conserva las filas con codigo", () => {
    expect(
      normalizarEnvases([{ codigo: "00001", unidades: 30600, precio_unitario: 120.5 }])
    ).toEqual([{ codigo: "00001", unidades: 30600, precio_unitario: 120.5 }]);
  });

  it("descarta la fila sin codigo", () => {
    expect(normalizarEnvases([{ unidades: 1, precio_unitario: 1 }])).toEqual([]);
  });

  it("tolera lo que no es una lista", () => {
    expect(normalizarEnvases(undefined)).toEqual([]);
  });
});

describe("totalDeEnvases", () => {
  it("suma unidades por precio unitario", () => {
    expect(
      totalDeEnvases([
        { codigo: "A", unidades: 1000, precio_unitario: 100 },
        { codigo: "B", unidades: 10, precio_unitario: 2.5 },
      ])
    ).toBe(1000 * 100 + 10 * 2.5);
  });
});

describe("envasesParaEditar", () => {
  const medidos = [
    { codigo: "00001", unidades: 30600 },
    { codigo: "00018", unidades: 1000 },
  ];

  it("precarga los codigos que el sistema vio, con precio en cero", () => {
    expect(envasesParaEditar([], medidos)).toEqual([
      { codigo: "00001", unidades: 30600, precio_unitario: 0 },
      { codigo: "00018", unidades: 1000, precio_unitario: 0 },
    ]);
  });

  it("conserva el precio que ya se habia cargado", () => {
    const filas = envasesParaEditar(
      [{ codigo: "00001", unidades: 999, precio_unitario: 145.8 }],
      medidos
    );
    expect(filas[0]).toEqual({ codigo: "00001", unidades: 30600, precio_unitario: 145.8 });
  });

  it("la cantidad la manda el sistema y no lo guardado, porque el movimiento es el dato", () => {
    const filas = envasesParaEditar(
      [{ codigo: "00001", unidades: 1, precio_unitario: 10 }],
      medidos
    );
    expect(filas[0].unidades).toBe(30600);
  });

  it("no borra un envase cargado a mano que el sistema no vio", () => {
    const filas = envasesParaEditar(
      [{ codigo: "99999", unidades: 40, precio_unitario: 7 }],
      medidos
    );
    expect(filas).toHaveLength(3);
    expect(filas[2]).toEqual({ codigo: "99999", unidades: 40, precio_unitario: 7 });
  });
});
