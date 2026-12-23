import { describe, it, expect } from "vitest";
import {
  grillaDelResumen,
  hojaDelDetalle,
  hojaDelResumen,
  type FilaDeTrabado,
} from "./reporteDeTrabados";
import type { RecorteDeMisPedidos } from "./filtroDeMisPedidos";

/** Mediodía del 01/12/2026 en Argentina. */
const HOY = new Date("2026-12-01T12:00:00-03:00");

/** Fechas que caen en cada tramo contra HOY, para no repetir la cuenta. */
const VERDE = "2026-11-25"; // 6 días
const AMARILLO = "2026-10-01"; // 61 días
const ROJO = "2026-06-01"; // 183 días
const ADELANTADA = "2026-12-05"; // −4 días

function fila(p: Partial<FilaDeTrabado> = {}): FilaDeTrabado {
  return {
    nro_ri: 1,
    fecha: VERDE,
    estado_compra: "SIN_INICIAR",
    descripcion: "Rodamiento 6204",
    codigo: "ROD-6204",
    cantidad: 2,
    solicitante_nombre: "Pedro Arias",
    compras_areas: { nombre: "Mantenimiento" },
    proveedores: { nombre: "ConMet" },
    empresas: { nombre: "Polcecal" },
    ultimoMensaje: null,
    ...p,
  };
}

function recorte(p: Partial<RecorteDeMisPedidos> = {}): RecorteDeMisPedidos {
  return {
    alcance: "todos", misAreas: [], busqueda: "",
    color: null, estado: null, entrega: null,
    ...p,
  };
}

/** La fila de la hoja cuya primera celda es ese rótulo. */
const renglon = (hoja: unknown[][], rotulo: string) => hoja.find((f) => f[0] === rotulo);

describe("grillaDelResumen", () => {
  it("pone cada pedido en la celda de su estado y su antigüedad", () => {
    const g = grillaDelResumen(
      [
        fila({ estado_compra: "SIN_INICIAR", fecha: VERDE }),
        fila({ estado_compra: "EN_COMPARATIVA", fecha: ROJO }),
        fila({ estado_compra: "EN_COMPARATIVA", fecha: ROJO }),
        fila({ estado_compra: "APROBADO", fecha: AMARILLO }),
      ],
      HOY
    );
    expect(g.SIN_INICIAR.verde).toBe(1);
    expect(g.EN_COMPARATIVA.rojo).toBe(2);
    expect(g.APROBADO.amarillo).toBe(1);
    expect(g.PARA_COMPRAR.verde).toBe(0);
    expect(g.SIN_INICIAR.rojo).toBe(0);
  });

  it("un pedido con la fecha adelantada cuenta en verde y no se pierde", () => {
    // Review Focus 4: `diasEsperando` da negativo —los hay, el más nuevo
    // medido tenía −1— y una grilla que los dejara afuera sumaría menos
    // pedidos que los que tiene el Detalle, dentro del mismo archivo.
    const filas = [fila({ fecha: ADELANTADA }), fila({ fecha: ROJO })];
    const g = grillaDelResumen(filas, HOY);
    expect(g.SIN_INICIAR.verde).toBe(1);
    const total = Object.values(g).reduce(
      (s, porColor) => s + Object.values(porColor).reduce((a, b) => a + b, 0),
      0
    );
    expect(total).toBe(filas.length);
  });

  it("sin filas devuelve las doce celdas en cero", () => {
    const g = grillaDelResumen([], HOY);
    const celdas = Object.values(g).flatMap((c) => Object.values(c));
    expect(celdas).toHaveLength(12);
    expect(celdas.every((n) => n === 0)).toBe(true);
  });
});

describe("hojaDelResumen", () => {
  it("dice qué recorte tiene el archivo, porque el nombre siempre es el mismo", () => {
    const hoja = hojaDelResumen([], recorte({ alcance: "mios" }), "Mantenimiento", HOY);
    expect(hoja[0][0]).toBe("Pedidos trabados — esperando a Compras");
    expect(renglon(hoja, "Alcance:")?.[1]).toBe("Mi área (Mantenimiento)");
    expect(renglon(hoja, "Búsqueda:")?.[1]).toBe("—");
    expect(renglon(hoja, "Color:")?.[1]).toBe("—");
    expect(renglon(hoja, "Estado:")?.[1]).toBe("—");
    expect(renglon(hoja, "Generado:")?.[1]).toBe("01/12/2026");
  });

  it("nombra el recorte elegido con las mismas palabras que la pantalla", () => {
    const hoja = hojaDelResumen(
      [],
      recorte({ alcance: "todos", busqueda: "rodamiento", color: "rojo", estado: "APROBADO" }),
      "",
      HOY
    );
    expect(renglon(hoja, "Alcance:")?.[1]).toBe("Todas las áreas");
    expect(renglon(hoja, "Búsqueda:")?.[1]).toBe("rodamiento");
    expect(renglon(hoja, "Color:")?.[1]).toBe("más de 90 días");
    // La etiqueta sale de COMPRA_LABELS: «Compra aprobada», no «Aprobado».
    expect(renglon(hoja, "Estado:")?.[1]).toBe("Compra aprobada");
  });

  it("mantiene la forma de cuatro estados por tres colores aunque el recorte deje una sola celda", () => {
    // Con estado y color elegidos los números son de ese recorte, pero la
    // grilla entera sigue ahí: una hoja llamada «Resumen» reducida a una celda
    // con tres totales iguales parece rota.
    const hoja = hojaDelResumen(
      [fila({ estado_compra: "EN_COMPARATIVA", fecha: ROJO })],
      recorte({ estado: "EN_COMPARATIVA", color: "rojo" }),
      "",
      HOY
    );
    expect(renglon(hoja, "")?.slice(1)).toEqual([
      "hasta 30 días", "31 a 90 días", "más de 90 días", "Total",
    ]);
    expect(renglon(hoja, "Sin iniciar")).toEqual(["Sin iniciar", 0, 0, 0, 0]);
    expect(renglon(hoja, "En comparativa")).toEqual(["En comparativa", 0, 0, 1, 1]);
    expect(renglon(hoja, "Compra aprobada")).toEqual(["Compra aprobada", 0, 0, 0, 0]);
    expect(renglon(hoja, "Total")).toEqual(["Total", 0, 0, 1, 1]);
  });

  it("los totales suman su fila y su columna", () => {
    const hoja = hojaDelResumen(
      [
        fila({ estado_compra: "SIN_INICIAR", fecha: VERDE }),
        fila({ estado_compra: "SIN_INICIAR", fecha: ROJO }),
        fila({ estado_compra: "PARA_COMPRAR", fecha: VERDE }),
      ],
      recorte(),
      "",
      HOY
    );
    expect(renglon(hoja, "Sin iniciar")).toEqual(["Sin iniciar", 1, 0, 1, 2]);
    expect(renglon(hoja, "Total")).toEqual(["Total", 2, 0, 1, 3]);
  });

  it("sin filas sale con su encabezado y la grilla en cero", () => {
    // Review Focus 5: la ruta es alcanzable por URL aunque el botón esté
    // escondido.
    const hoja = hojaDelResumen([], recorte(), "", HOY);
    expect(renglon(hoja, "Total")).toEqual(["Total", 0, 0, 0, 0]);
    expect(hoja.length).toBeGreaterThan(6);
  });
});

describe("hojaDelDetalle", () => {
  it("lleva las columnas de la pantalla, en orden", () => {
    expect(hojaDelDetalle([], HOY)).toEqual([
      ["N° RI", "Fecha del pedido", "Días esperando", "Color", "Estado", "Área",
       "Descripción", "Código", "Cantidad", "Quién pidió", "Proveedor", "Empresa",
       "Último mensaje"],
    ]);
  });

  it("escribe la fecha en d/m/aaaa y el estado con su etiqueta larga", () => {
    const [, f] = hojaDelDetalle(
      [fila({ nro_ri: 2301, fecha: AMARILLO, estado_compra: "APROBADO" })],
      HOY
    );
    expect(f[0]).toBe(2301);
    expect(f[1]).toBe("01/10/2026");
    expect(f[2]).toBe(61);
    expect(f[3]).toBe("31 a 90 días");
    expect(f[4]).toBe("Compra aprobada");
  });

  it("deja la celda vacía donde el dato no está, y nunca «—»", () => {
    // Un guión en una celda de Excel no se filtra ni se ordena como un vacío.
    const [, f] = hojaDelDetalle(
      [fila({
        descripcion: null, codigo: null, cantidad: null, solicitante_nombre: null,
        compras_areas: null, proveedores: null, empresas: null, ultimoMensaje: null,
      })],
      HOY
    );
    expect(f.slice(5)).toEqual(["", "", "", "", "", "", "", ""]);
  });

  it("muestra la fecha del último mensaje cuando la hay", () => {
    const [, f] = hojaDelDetalle([fila({ ultimoMensaje: "2026-11-28T14:05:00+00:00" })], HOY);
    expect(f[12]).toBe("28/11/2026");
  });

  it("ordena del más viejo al más nuevo, y desempata por N° de RI descendente", () => {
    const filas = hojaDelDetalle(
      [
        fila({ nro_ri: 10, fecha: VERDE }),
        fila({ nro_ri: 20, fecha: ROJO }),
        fila({ nro_ri: 30, fecha: ROJO }),
      ],
      HOY
    );
    expect(filas.slice(1).map((f) => f[0])).toEqual([30, 20, 10]);
  });
});
