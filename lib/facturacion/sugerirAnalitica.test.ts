import { describe, it, expect } from "vitest";
import {
  analiticaDelEquipo,
  analiticaPorNombre,
  type AnaliticaDeOdoo,
} from "./analiticaDelEquipo";
import { sugerirAnalitica } from "./sugerirAnalitica";

/*
 * Los nombres son los de Odoo: el código del equipo va adelante y el nombre
 * atrás. Están las tres trampas reales: `EM1` contra `EM10`, la misma analítica
 * en las dos empresas, y `C1` de cantera contra `C1 - COMPRESOR 1`.
 */
const ANALITICAS: AnaliticaDeOdoo[] = [
  { id: 146, nombre: "EM1 - CATERPILLAR 320 B", empresa: 1 },
  { id: 246, nombre: "EM1 - CATERPILLAR 320 B", empresa: 2 },
  { id: 153, nombre: "EM10 - AUTOELEVADOR TOYOTA 1", empresa: 1 },
  { id: 152, nombre: "EM6 - CATERPILLAR 950 G", empresa: 1 },
  { id: 99, nombre: "C1", empresa: 1 },
  { id: 300, nombre: "C1 - COMPRESOR 1", empresa: 1 },
  { id: 400, nombre: "PO-A1-01 - ACARREADOR DE PLACAS", empresa: 1 },
  { id: 500, nombre: "COMPARTIDA - TALLER", empresa: null },
];

describe("la analítica que le corresponde a un equipo", () => {
  it("empareja por código, que está de los dos lados", () => {
    const r = analiticaDelEquipo("PO-A1-01", ANALITICAS, 1);
    expect(r.analitica?.id).toBe(400);
  });

  /*
   * La trampa que apareció escribiendo esto: sin exigir el borde, el equipo EM1
   * se llevaba EM10, EM11, EM12… dieciséis analíticas por delante.
   */
  it("EM1 no matchea EM10", () => {
    const r = analiticaDelEquipo("EM1", ANALITICAS, 1);
    expect(r.analitica?.id).toBe(146);
    expect(r.analitica?.nombre).toContain("320 B");
  });

  it("la empresa manda: el mismo equipo tiene una analítica por cada una", () => {
    expect(analiticaDelEquipo("EM1", ANALITICAS, 1).analitica?.id).toBe(146);
    expect(analiticaDelEquipo("EM1", ANALITICAS, 2).analitica?.id).toBe(246);
  });

  it("una compartida sirve cuando no hay propia", () => {
    const r = analiticaDelEquipo("COMPARTIDA", ANALITICAS, 2);
    expect(r.analitica?.id).toBe(500);
  });

  /*
   * Los tres ambiguos que hay de verdad: en Odoo conviven `C1` del plan CANTERA
   * y `C1 - COMPRESOR 1` del plan COMPRESORES. Con el código solo no se sabe.
   */
  it("con dos que empiezan igual y ninguna exacta no elige ninguna", () => {
    // `PO-A1` y no `C1`: desde el 01/12/2026 una analítica que se llama
    // exactamente como el código gana, y `C1` existe a secas. Acá no hay
    // exacta, así que sigue sin haber con qué elegir.
    const hijas: AnaliticaDeOdoo[] = [
      { id: 400, nombre: "PO-A1-01 - ACARREADOR DE PLACAS", empresa: 1 },
      { id: 401, nombre: "PO-A1-02 - ROMPEDORA DE MANDIBULAS", empresa: 1 },
    ];
    const r = analiticaDelEquipo("PO-A1", hijas, 1);
    expect(r.analitica).toBeNull();
    expect(r.motivo).toContain("2 cuentas analíticas");
  });

  it("si sólo existe en la otra empresa lo dice", () => {
    const r = analiticaDelEquipo("EM1", ANALITICAS, 3);
    expect(r.analitica).toBeNull();
    expect(r.motivo).toContain("otra empresa");
  });

  it("un equipo sin código no tiene con qué buscarse", () => {
    expect(analiticaDelEquipo(null, ANALITICAS, 1).analitica).toBeNull();
    expect(analiticaDelEquipo("  ", ANALITICAS, 1).motivo).toContain("no tiene código");
  });

  it("un código que Odoo no conoce lo dice con esas palabras", () => {
    expect(analiticaDelEquipo("ZZ-99", ANALITICAS, 1).motivo).toContain("no tiene ninguna");
  });
});

/*
 * Medido el 01/12/2026 contra la copia de producción: **241 de los 269 equipos
 * activos resuelven, 13 quedan ambiguos y 15 no tienen ninguna analítica**.
 *
 * Los tres de este bloque son por qué «la exacta gana» no sirve como desempate,
 * y costó un ida y vuelta: parece el caso para el que se inventaría esa regla y
 * es justo donde da el resultado equivocado. En Odoo hay un `C1` a secas en el
 * plan CANTERA y un `C1 - COMPRESOR 1` en COMPRESORES; el equipo `C1` del SdG
 * se llama **«Compresor 1»**, así que la suya es la segunda. Elegir la exacta
 * le acreditaba al compresor $1.470.010 de gasto de la cantera, y la máquina
 * que de verdad quería medirse tiene $0 en esas seis cuentas.
 *
 * Que las dos sean candidatas es la verdad: el mismo texto nombra dos cosas
 * distintas, y «enlazar al que se le parece es peor que dejar en null».
 */
describe("un código que nombra dos cosas distintas no se desempata solo", () => {
  // Las cuatro que Odoo tiene de verdad para C1, con sus ids reales.
  const C1: AnaliticaDeOdoo[] = [
    { id: 251, nombre: "C1", empresa: 1 },
    { id: 99, nombre: "C1", empresa: 2 },
    { id: 313, nombre: "C1 - COMPRESOR 1", empresa: 1 },
    { id: 161, nombre: "C1 - COMPRESOR 1", empresa: 2 },
  ];

  it("no elige el C1 de la cantera para el equipo que es el compresor", () => {
    const r = analiticaDelEquipo("C1", C1, 1);
    expect(r.analitica).toBeNull();
    expect(r.motivo).toContain("2 cuentas analíticas");
  });

  it("tampoco en la otra empresa", () => {
    expect(analiticaDelEquipo("C1", C1, 2).analitica).toBeNull();
  });

  it("PO-A1 sigue ambiguo, por la otra razón: se traga a sus hijas", () => {
    const hijas: AnaliticaDeOdoo[] = [
      { id: 361, nombre: "PO-A1-02 - ROMPEDORA DE MANDIBULAS", empresa: 1 },
      { id: 359, nombre: "PO-A1-03 - CINTA TRANSPORTADORA 0", empresa: 1 },
    ];
    const r = analiticaDelEquipo("PO-A1", hijas, 1);
    // `EleccionDeAnalitica` es una unión: `candidatas` sólo existe en la rama
    // que no eligió, así que hay que estrechar antes de mirarla.
    if (r.analitica !== null) throw new Error("esperaba que no eligiera ninguna");
    expect(r.candidatas).toHaveLength(2);
  });

  it("EM1 no se lleva a EM10", () => {
    const r = analiticaDelEquipo("EM1", [{ id: 7, nombre: "EM10 - PALA", empresa: 1 }], 1);
    expect(r.analitica).toBeNull();
  });
});

/*
 * El camino bueno: lo que contestó quien pidió en el formulario ES el nombre de
 * la analítica. `PAÑOL` está a propósito — es una de las catorce opciones del
 * desplegable que no son máquinas y que por el camino del equipo no llegarían.
 */
describe("la analítica que se llama como lo que contestó quien pidió", () => {
  const CON_PANOL: AnaliticaDeOdoo[] = [
    ...ANALITICAS,
    { id: 700, nombre: "PAÑOL", empresa: 1 },
    { id: 701, nombre: "PAÑOL", empresa: 2 },
  ];

  it("empareja por el nombre completo", () => {
    expect(analiticaPorNombre("EM6 - CATERPILLAR 950 G", CON_PANOL, 1)?.id).toBe(152);
  });

  it("un lugar que no es un equipo también tiene analítica", () => {
    expect(analiticaPorNombre("PAÑOL", CON_PANOL, 1)?.id).toBe(700);
    expect(analiticaPorNombre("PAÑOL", CON_PANOL, 2)?.id).toBe(701);
  });

  it("los acentos y los espacios de más no la pierden", () => {
    expect(analiticaPorNombre("  panol ", CON_PANOL, 1)?.id).toBe(700);
  });

  /*
   * Acá no vale "empieza con": si valiera, `EM1` se llevaría la analítica de la
   * 320 B para cualquier cosa que empezara igual.
   */
  it("no alcanza con que empiece igual", () => {
    expect(analiticaPorNombre("EM1", CON_PANOL, 1)).toBeNull();
  });

  it("una respuesta que no es ninguna analítica no propone nada", () => {
    expect(analiticaPorNombre("LA ALCANCIA", CON_PANOL, 1)).toBeNull();
    expect(analiticaPorNombre(null, CON_PANOL, 1)).toBeNull();
    expect(analiticaPorNombre("   ", CON_PANOL, 1)).toBeNull();
  });

  it("si sólo existe en la otra empresa no se usa", () => {
    expect(analiticaPorNombre("EM1 - CATERPILLAR 320 B", CON_PANOL, 3)).toBeNull();
  });

  it("una compartida sirve cuando no hay propia", () => {
    expect(analiticaPorNombre("COMPARTIDA - TALLER", CON_PANOL, 2)?.id).toBe(500);
  });
});

const NOMBRES = new Map([
  [152, "EM6 - CATERPILLAR 950 G"],
  [254, "D1"],
  [137, "TALLER DE MANTENIMIENTO"],
]);

describe("la distribución que se propone para una línea", () => {
  it("el requerimiento gana, y sin umbral: no es una probabilidad", () => {
    const s = sugerirAnalitica(6835, {
      delEquipo: {
        id: 152,
        nombre: "EM6 - CATERPILLAR 950 G",
        porque: "el RI 1933 se pidió para EM6 - CATERPILLAR 950 G",
      },
      historial: { porProducto: { "6835": { '{"254":100}': 50 } }, delProveedor: {} },
      nombres: NOMBRES,
    });

    expect(s?.analitica).toEqual({ "152": 100 });
    expect(s?.segun).toBe("el equipo del requerimiento");
    // La razón la arma quien resolvió la analítica: sólo ahí se sabe si salió
    // de lo que contestó la persona o del equipo que cuelga de la ubicación.
    expect(s?.porque).toBe("el RI 1933 se pidió para EM6 - CATERPILLAR 950 G");
  });

  it("sin equipo, lo que este proveedor repartió para ese producto", () => {
    const s = sugerirAnalitica(6835, {
      historial: { porProducto: { "6835": { '{"254":100}': 8, '{"137":100}': 1 } }, delProveedor: {} },
      nombres: NOMBRES,
    });

    expect(s?.analitica).toEqual({ "254": 100 });
    expect(s?.segun).toBe("este proveedor y este producto");
    expect(s?.porque).toContain("8 de 9 veces");
  });

  it("el reparto entre varios se propone entero, no cuenta por cuenta", () => {
    const s = sugerirAnalitica(1, {
      historial: { porProducto: { "1": { '{"137":50,"152":50}': 5 } }, delProveedor: {} },
      nombres: NOMBRES,
    });

    expect(s?.analitica).toEqual({ "137": 50, "152": 50 });
    expect(s?.detalle).toContain("TALLER DE MANTENIMIENTO 50%");
  });

  it("sin historia del producto, cae a lo que hace el proveedor", () => {
    const s = sugerirAnalitica(999, {
      historial: { porProducto: {}, delProveedor: { '{"254":100}': 12 } },
      nombres: NOMBRES,
    });
    expect(s?.segun).toBe("este proveedor");
  });

  /*
   * Es el punto flojo y hay que respetarlo: a qué equipo fue un repuesto depende
   * de qué se rompió esa semana. Si el proveedor reparte parejo, no hay costumbre
   * que copiar.
   */
  it("si el proveedor reparte parejo no propone nada", () => {
    const s = sugerirAnalitica(1, {
      historial: { porProducto: { "1": { '{"254":100}': 5, '{"137":100}': 4 } }, delProveedor: {} },
      nombres: NOMBRES,
    });
    expect(s).toBeNull();
  });

  it("con un solo antecedente tampoco", () => {
    const s = sugerirAnalitica(1, {
      historial: { porProducto: { "1": { '{"254":100}': 1 } }, delProveedor: {} },
      nombres: NOMBRES,
    });
    expect(s).toBeNull();
  });

  it("sin equipo y sin historial, nada", () => {
    expect(sugerirAnalitica(1, { nombres: NOMBRES })).toBeNull();
  });

  it("una analítica que ya no está en el catálogo se muestra por su id", () => {
    const s = sugerirAnalitica(1, {
      historial: { porProducto: { "1": { '{"9999":100}': 4 } }, delProveedor: {} },
      nombres: NOMBRES,
    });
    expect(s?.detalle).toBe("#9999 100%");
  });
});

describe("el guion no decide si una analitica se encuentra", () => {
  // El formulario de Google escribe los equipos con los dos guiones y conviven
  // dentro de la misma seccion: medido sobre su PDF el 16/10/2026, 185
  // opciones con guion largo y 61 con corto. Una comparacion exacta fallaria
  // por un caracter que nadie ve.
  const CON_GUION = [
    { id: 900, nombre: "PO-A1 - EDIFICIO", empresa: 1 },
    { id: 901, nombre: "PO-A1-01 - ACARREADOR DE PLACAS", empresa: 1 },
  ];

  it("encuentra la analitica aunque el pedido traiga guion largo", () => {
    expect(analiticaPorNombre("PO-A1-01 – ACARREADOR DE PLACAS", CON_GUION, 1)?.id).toBe(901);
  });

  it("y al reves, si la analitica de Odoo es la del guion largo", () => {
    const enOdoo = [{ id: 902, nombre: "PO-A2 – EDIFICIO", empresa: 1 }];
    expect(analiticaPorNombre("PO-A2 - EDIFICIO", enOdoo, 1)?.id).toBe(902);
  });

  it("lo que importa es el caso sin codigo, que no tiene otra via", () => {
    // Un equipo con codigo lo resuelve igual `analiticaDelEquipo`. "Edificio"
    // no es un equipo: no tiene codigo, asi que esta comparacion por nombre es
    // su unica vía y un guion distinto la dejaba sin analitica en silencio.
    expect(analiticaPorNombre("PO-A1 – Edificio", CON_GUION, 1)?.id).toBe(900);
  });
});
