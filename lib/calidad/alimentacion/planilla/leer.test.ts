// lib/calidad/alimentacion/planilla/leer.test.ts
import { describe, expect, it } from "vitest";
import { ensayosDeLaGrilla, leerElLayout, leerLosSeisDeLaPlanilla, loQueLaPlanillaTieneDeMas } from "./leer";
import { TAMICES } from "../tamices";
import type { Ensayo } from "../tipos";

/** Una grilla mínima con los dos bloques y dos fechas en el primero. */
const grilla = (): unknown[][] => {
  const g: unknown[][] = Array.from({ length: 40 }, () => []);
  g[2] = ["Filler 1"];
  g[3] = ["Fecha:", "8/7/2026", "", "25/11/2026", "", "Promedio"];
  g[4] = ["Muestra inicial (g)", 200.41, "", 377.45];
  g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Malla (mm)"];
  g[20] = ["Filler 2"];
  g[21] = ["Fecha:", "8/7/2026", "", "Promedio"];
  g[22] = ["Muestra inicial (g)", 205.97];
  g[23] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Malla (mm)"];
  return g;
};

describe("leerElLayout", () => {
  it("encuentra los dos bloques por el nombre del molino en la columna A", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques.map((b) => b.molino)).toEqual(["Filler 1", "Filler 2"]);
    expect(r.bloques[0].filaFecha).toBe(4);
    expect(r.bloques[1].filaFecha).toBe(22);
  });

  it("deriva el ancho: cuenta fechas hasta la primera columna que no lo es", () => {
    // Es el defecto que este trabajo existe para matar: el 26/11/2026 el
    // medidor tenía el ancho escrito a mano y el 02/12 se salteó el ensayo
    // nuevo sin decir nada.
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas).toEqual([
      { iso: "2026-07-08", columna: 1 },
      { iso: "2026-11-25", columna: 3 },
    ]);
    expect(r.bloques[1].fechas).toHaveLength(1);
  });

  it("el resumen arranca en la primera columna que no es una fecha", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].columnaResumen).toBe(5);
  });

  it("lee las fechas en d/m y no en m/d", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas[0].iso).toBe("2026-07-08");
  });

  it("una celda que no es fecha cierra el bloque cuando a su derecha no queda ninguna fecha", () => {
    const g = grilla();
    g[3] = ["Fecha:", "8/7/2026", "", "basura", "", "Promedio"];
    const r = leerElLayout(g);
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas).toHaveLength(1);
    // El resumen se encuentra por su encabezado, no por donde cortó el renglón de fechas.
    expect(r.bloques[0].columnaResumen).toBe(5);
  });

  it("el resumen se encuentra aunque haya columnas en blanco entre la última fecha y él", () => {
    // Es como lo deja el dibujante: la última fecha ocupa las columnas 1 y 2 y el resumen empieza en la 5.
    const g = grilla();
    g[3] = ["Fecha:", "8/7/2026", "", "", "", "Promedio"];
    g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "", "", "Malla (mm)", "Retenido (%)", "Retenido (%)"];
    const r = leerElLayout(g);
    if ("problema" in r) throw new Error(r.problema);
    expect(r.bloques[0].fechas).toHaveLength(1);
    expect(r.bloques[0].columnaResumen).toBe(5);
    expect(r.bloques[0].anchoResumen).toBe(3);
  });

  it("un hueco en el medio del renglón de fechas es un problema, no un bloque truncado", () => {
    // Truncar en silencio haría que la redibujada pisara ensayos reales sin
    // que el freno los viera. Se cambió el fixture de «basura» con una fecha a
    // la derecha, que describía justo este caso, para no afirmar dos cosas
    // opuestas de la misma grilla.
    for (const hueco of ["", "basura"]) {
      const g = grilla();
      g[3] = ["Fecha:", "8/7/2026", "", hueco, "", "25/11/2026"];
      const r = leerElLayout(g);
      expect(r).toMatchObject({ problema: expect.stringMatching(/25\/11|2026-11-25/) });
      expect(r).toMatchObject({ problema: expect.stringMatching(/revis/i) });
    }
  });

  it("una grilla sin ninguna fecha es un problema, no un bloque vacío", () => {
    // Es lo que devuelve una planilla que está recalculando.
    const g = grilla();
    g[3] = ["Fecha:"];
    g[21] = ["Fecha:"];
    expect(leerElLayout(g)).toMatchObject({
      problema: expect.stringMatching(/recalculando|sin fechas|no trajo/i),
    });
  });

  it("una grilla sin los dos molinos es un problema", () => {
    expect(leerElLayout([[]])).toMatchObject({
      problema: expect.stringMatching(/molino|bloque/i),
    });
  });
});

describe("leerElLayout: lo que dibujar necesita saber de lo que ya hay", () => {
  const leer = (g: unknown[][]) => {
    const r = leerElLayout(g);
    if ("problema" in r) throw new Error(r.problema);
    return r;
  };

  it("el ancho del resumen sale de su renglón de encabezados y no de un número escrito", () => {
    const g = grilla();
    g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Malla (mm)", "Retenido (%)", "Retenido (%)"];
    expect(leer(g).bloques[0].anchoResumen).toBe(3);

    // Si alguien le suma una columna al resumen, el ancho la cuenta.
    g[5] = [...(g[5] as unknown[]), "Desvío"];
    expect(leer(g).bloques[0].anchoResumen).toBe(4);
  });

  it("un resumen sin encabezados es un problema y no un ancho cero", () => {
    const g = grilla();
    g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)"];
    expect(leerElLayout(g)).toMatchObject({ problema: expect.stringMatching(/resumen/i) });
  });

  it("encuentra la tablita donde esté, con su ancho y su alto", () => {
    const g = grilla();
    g[3][12] = "Tamaño aproximado";
    g[3][13] = "Filler 1";
    g[3][14] = "Filler 2";
    g[4][12] = "Arena (0 a 6mm)";
    g[4][13] = 0.2291;
    g[5][12] = "Binder (6 a 10mm)";
    g[6][12] = "Piedra (mayor a 12)";
    // La fila de suma de la planilla no lleva rótulo y no es parte de la tablita.
    g[7][13] = 1;
    expect(leer(g).tablita).toEqual({ fila: 4, columna: 12, ancho: 3, alto: 4 });
  });

  it("sin tablita no hay problema: dice que no hay", () => {
    expect(leer(grilla()).tablita).toBeNull();
  });
});

describe("ensayosDeLaGrilla", () => {
  /** La grilla de arriba con los gramos de los doce tamices cargados en el primer bloque. */
  const conGramos = (): unknown[][] => {
    const g = grilla();
    // El primer tamiz del bloque 1 está en la fila 7 (índice 6): filaFecha 4 + 3.
    for (let i = 0; i < 12; i++) g[6 + i] = ["tamiz", i + 1, "", (i + 1) * 10];
    return g;
  };
  const leer = (g: unknown[][]) => {
    const r = leerElLayout(g);
    if ("problema" in r) throw new Error(r.problema);
    return r.bloques;
  };

  it("lee los doce gramos de cada fecha en el orden de los tamices", () => {
    const g = conGramos();
    const e = ensayosDeLaGrilla(g, leer(g)).find((x) => x.molino === "Filler 1" && x.fecha === "2026-11-25")!;
    expect(e.muestra_inicial_g).toBe(377.45);
    expect(e.retenidos).toHaveLength(12);
    expect(e.retenidos.map((r) => r.retenido_g)).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
    expect(e.retenidos.map((r) => r.abertura_mm)).toEqual(TAMICES.map((t) => t.abertura_mm));
  });

  it("deja null donde la celda está vacía, que no es cero", () => {
    const g = conGramos();
    (g[8] as unknown[])[1] = "";
    const e = ensayosDeLaGrilla(g, leer(g)).find((x) => x.molino === "Filler 1" && x.fecha === "2026-07-08")!;
    expect(e.retenidos[2].retenido_g).toBeNull();
    expect(e.retenidos[1].retenido_g).toBe(2);
  });

  it("una fecha sin muestra inicial legible no entra, pero sigue en los bloques", () => {
    const g = conGramos();
    (g[4] as unknown[])[3] = "";
    const bloques = leer(g);
    const ensayos = ensayosDeLaGrilla(g, bloques);
    expect(ensayos.some((x) => x.molino === "Filler 1" && x.fecha === "2026-11-25")).toBe(false);
    expect(bloques[0].fechas.map((f) => f.iso)).toContain("2026-11-25");
    // Y como sigue en los bloques, el freno no la pierde de vista.
    expect(loQueLaPlanillaTieneDeMas(bloques, ensayos)).toContainEqual({
      molino: "Filler 1",
      fecha: "2026-11-25",
    });
  });
});

describe("loQueLaPlanillaTieneDeMas", () => {
  const unEnsayo = (molino: Ensayo["molino"], fecha: string) =>
    ({ id: "x", molino, fecha, muestra_inicial_g: 1, observaciones: null, retenidos: [] }) as Ensayo;

  it("nombra las fechas que están en la planilla y no en el sistema", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(loQueLaPlanillaTieneDeMas(r.bloques, [unEnsayo("Filler 1", "2026-07-08")])).toEqual([
      { molino: "Filler 1", fecha: "2026-11-25" },
      { molino: "Filler 2", fecha: "2026-07-08" },
    ]);
  });

  it("con el sistema al día no sobra nada", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    expect(
      loQueLaPlanillaTieneDeMas(r.bloques, [
        unEnsayo("Filler 1", "2026-07-08"),
        unEnsayo("Filler 1", "2026-11-25"),
        unEnsayo("Filler 2", "2026-07-08"),
      ])
    ).toEqual([]);
  });

  it("que el sistema tenga una fecha de más no sobra: eso es un ensayo nuevo", () => {
    const r = leerElLayout(grilla());
    if ("problema" in r) throw new Error(r.problema);
    const todos = [
      unEnsayo("Filler 1", "2026-07-08"),
      unEnsayo("Filler 1", "2026-11-25"),
      unEnsayo("Filler 2", "2026-07-08"),
      unEnsayo("Filler 2", "2026-12-01"),
    ];
    expect(loQueLaPlanillaTieneDeMas(r.bloques, todos)).toEqual([]);
  });
});

describe("leerLosSeisDeLaPlanilla", () => {
  /** La tablita en la columna que se pida: no está en una letra fija. */
  const conTablita = (columna: number): unknown[][] => {
    const g = grilla();
    const poner = (fila: number, valores: unknown[]) => {
      const r = (g[fila - 1] ??= []);
      valores.forEach((v, i) => (r[columna + i] = v));
    };
    poner(4, ["Tamaño aproximado", "Filler 1", "Filler 2"]);
    poner(5, ["Arena (0 a 6mm)", "22,91%", "32,4%"]);
    poner(6, ["Binder (6 a 10mm)", "7,84%", "8,0%"]);
    poner(7, ["Piedra (mayor a 12)", "69,25%", "59,6%"]);
    poner(8, ["", "100,00%", "100,0%"]);
    return g;
  };

  it("lee los seis por el rótulo, y da lo mismo en cualquier columna", () => {
    const esperado = {
      "Filler 1": { piedra: 69.25, binder: 7.84, arena: 22.91 },
      "Filler 2": { piedra: 59.6, binder: 8, arena: 32.4 },
    };
    expect(leerLosSeisDeLaPlanilla(conTablita(39))).toEqual(esperado);
    expect(leerLosSeisDeLaPlanilla(conTablita(12))).toEqual(esperado);
  });

  it("sin la tablita es un problema y no seis ceros", () => {
    expect("problema" in leerLosSeisDeLaPlanilla(grilla())).toBe(true);
  });

  it("si falta un renglón, lo dice en vez de inventarlo", () => {
    const g = conTablita(39);
    g[5][39] = "Otra cosa";
    expect("problema" in leerLosSeisDeLaPlanilla(g)).toBe(true);
  });
});
