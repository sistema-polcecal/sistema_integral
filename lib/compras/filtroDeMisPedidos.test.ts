import { describe, it, expect } from "vitest";
import {
  ESTADOS_QUE_ESPERAN,
  conAlcanceYBusqueda,
  conColor,
  conElRecorte,
  conLoPedido,
  conLoQueEspera,
  conLoTrabado,
  esEstadoQueEspera,
  type Filtrable,
  type RecorteDeMisPedidos,
} from "./filtroDeMisPedidos";
import { ESTADOS_DE_LA_ENTREGA } from "./relojDelPedido";

/**
 * Un doble de `Filtrable` que anota qué filtro se le pidió y se devuelve a sí
 * mismo.
 *
 * Es lo único que hace falta para probar estas funciones: lo que deciden es
 * **qué llamadas encadenan**, no qué devuelve PostgREST. Y es la única forma de
 * probarlas sin la base, que es donde este repo pone la línea.
 */
function espia() {
  const llamadas: [string, unknown][] = [];
  const q = {
    in: (c: string, v: readonly (string | number)[]) => (llamadas.push(["in", [c, v]]), q),
    eq: (c: string, v: string | number) => (llamadas.push(["eq", [c, v]]), q),
    neq: (c: string, v: string | number) => (llamadas.push(["neq", [c, v]]), q),
    or: (f: string) => (llamadas.push(["or", f]), q),
    gte: (c: string, v: string) => (llamadas.push(["gte", [c, v]]), q),
    lt: (c: string, v: string) => (llamadas.push(["lt", [c, v]]), q),
    is: (c: string, v: null) => (llamadas.push(["is", [c, v]]), q),
    order: () => q,
    range: () => Promise.resolve({ data: [], count: 0, error: null }),
    then: undefined as never,
    llamadas,
  };
  return q as unknown as Filtrable & { llamadas: [string, unknown][] };
}

/** Los nombres de los métodos que se encadenaron, en orden. */
const metodos = (q: { llamadas: [string, unknown][] }) => q.llamadas.map(([m]) => m);

/** El argumento de la primera llamada a ese método, o undefined. */
function arg(q: { llamadas: [string, unknown][] }, metodo: string) {
  return q.llamadas.find(([m]) => m === metodo)?.[1];
}

function recorte(p: Partial<RecorteDeMisPedidos> = {}): RecorteDeMisPedidos {
  return {
    alcance: "todos", misAreas: [], busqueda: "",
    color: null, estado: null, entrega: null,
    ...p,
  };
}

const HOY = new Date("2026-12-01T12:00:00-03:00");

describe("esEstadoQueEspera", () => {
  it("acepta los cuatro que esperan a Compras", () => {
    for (const e of ESTADOS_QUE_ESPERAN) expect(esEstadoQueEspera(e)).toBe(true);
    expect(ESTADOS_QUE_ESPERAN).toHaveLength(4);
  });

  it("rechaza los estados que quedan afuera a propósito", () => {
    // Si alguno de éstos pasara, el reporte dejaría de ser «lo trabado».
    expect(esEstadoQueEspera("PEDIDO")).toBe(false);
    expect(esEstadoQueEspera("EN_ESPERA")).toBe(false);
    expect(esEstadoQueEspera("RECIBIDO")).toBe(false);
    expect(esEstadoQueEspera("DENEGADO")).toBe(false);
  });

  it("rechaza lo que no es un estado, que es lo que llega por la URL", () => {
    expect(esEstadoQueEspera("")).toBe(false);
    expect(esEstadoQueEspera(null)).toBe(false);
    expect(esEstadoQueEspera(undefined)).toBe(false);
    expect(esEstadoQueEspera("sin_iniciar")).toBe(false);
    expect(esEstadoQueEspera("SIN_INICIAR; drop")).toBe(false);
  });
});

describe("conLoQueEspera", () => {
  it("sin estado acota a los cuatro y descarta las denegadas", () => {
    const q = espia();
    conLoQueEspera(q, null);
    expect(arg(q, "in")).toEqual(["estado_compra", ESTADOS_QUE_ESPERAN]);
    expect(arg(q, "neq")).toEqual(["estado_aprobacion", "DENEGADA"]);
  });

  it("con un estado acota a ése y SIGUE descartando las denegadas", () => {
    // El `neq` es lo que separa 14 de 41 en SIN_INICIAR. Perderlo al elegir un
    // estado haría que los chips cuenten pedidos que gerencia ya denegó.
    const q = espia();
    conLoQueEspera(q, "EN_COMPARATIVA");
    expect(arg(q, "in")).toEqual(["estado_compra", ["EN_COMPARATIVA"]]);
    expect(arg(q, "neq")).toEqual(["estado_aprobacion", "DENEGADA"]);
  });
});

describe("conAlcanceYBusqueda", () => {
  it("con alcance «todos» no filtra por área", () => {
    const q = espia();
    conAlcanceYBusqueda(q, recorte({ alcance: "todos", misAreas: ["a"] }));
    expect(metodos(q)).not.toContain("in");
  });

  it("con alcance «mios» filtra por las áreas de la persona", () => {
    const q = espia();
    conAlcanceYBusqueda(q, recorte({ alcance: "mios", misAreas: ["a", "b"] }));
    expect(arg(q, "in")).toEqual(["area_id", ["a", "b"]]);
  });

  it("un número suelto se busca como N° de RI y no como texto", () => {
    const q = espia();
    conAlcanceYBusqueda(q, recorte({ busqueda: "123" }));
    expect(arg(q, "eq")).toEqual(["nro_ri", 123]);
    expect(metodos(q)).not.toContain("or");
  });

  it("limpia los caracteres que rompen el or() de PostgREST", () => {
    // Review Focus 3: `%`, `,`, `(` y `)` cortan la expresión del `or` y la
    // consulta vuelve 400 sin decir por qué. Llegan tipeados a mano.
    const q = espia();
    conAlcanceYBusqueda(q, recorte({ busqueda: "bulon 50%, (x)" }));
    const filtro = String(arg(q, "or"));
    // Cuatro espacios entre «50» y la «x»: el %, la coma, el espacio que ya
    // estaba y el paréntesis de apertura. Y uno al final, del de cierre.
    expect(filtro).toBe(
      "descripcion.ilike.%bulon 50    x %,codigo.ilike.%bulon 50    x %," +
        "solicitante_nombre.ilike.%bulon 50    x %"
    );
    // Lo único entre comodines es el texto limpio: ningún paréntesis ni coma.
    expect(filtro.replace(/\.ilike\.%|%,|%$/g, "")).not.toMatch(/[(),]/);
  });
});

describe("conColor", () => {
  it("pone sólo el rango de fechas, no el conjunto", () => {
    // Es lo que cambió al partir la función vieja en dos: el `in` y el `neq`
    // ahora los pone `conLoQueEspera`, para que el estado y el color se puedan
    // aplicar por separado en los conteos cruzados.
    const q = espia();
    conColor(q, "rojo", HOY);
    expect(metodos(q)).toEqual(["lt"]);
  });

  it("el verde va con gte y el amarillo con los dos bordes", () => {
    // El espía se toma aparte y no de lo que devuelve `conColor`: lo que
    // devuelve es un `Filtrable`, que no promete el `llamadas` del doble.
    const verde = espia();
    conColor(verde, "verde", HOY);
    expect(metodos(verde)).toEqual(["gte"]);

    const amarillo = espia();
    conColor(amarillo, "amarillo", HOY);
    expect(metodos(amarillo)).toEqual(["gte", "lt"]);
  });
});

describe("conElRecorte", () => {
  it("sin color ni estado NO acota el conjunto: la lista muestra todo", () => {
    // Esta pantalla también sirve para buscar si alguien ya pidió lo mismo, y
    // eso necesita ver los RECIBIDO.
    const q = espia();
    conElRecorte(q, recorte(), HOY);
    expect(metodos(q)).not.toContain("in");
    expect(metodos(q)).not.toContain("neq");
  });

  it("con un estado elegido acota a lo que espera a Compras", () => {
    const q = espia();
    conElRecorte(q, recorte({ estado: "APROBADO" }), HOY);
    expect(arg(q, "in")).toEqual(["estado_compra", ["APROBADO"]]);
    expect(arg(q, "neq")).toEqual(["estado_aprobacion", "DENEGADA"]);
  });

  it("con un color elegido acota igual, aunque no haya estado", () => {
    const q = espia();
    conElRecorte(q, recorte({ color: "rojo" }), HOY);
    expect(arg(q, "in")).toEqual(["estado_compra", ESTADOS_QUE_ESPERAN]);
    expect(metodos(q)).toContain("lt");
  });
});

describe("conLoTrabado", () => {
  it("acota el conjunto SIEMPRE, aunque no haya ningún filtro puesto", () => {
    // Es la diferencia con `conElRecorte` y el motivo por el que son dos: el
    // reporte es de trabados aunque la pantalla esté mostrando los 2.385.
    const q = espia();
    conLoTrabado(q, recorte(), HOY);
    expect(arg(q, "in")).toEqual(["estado_compra", ESTADOS_QUE_ESPERAN]);
    expect(arg(q, "neq")).toEqual(["estado_aprobacion", "DENEGADA"]);
  });

  it("arrastra el alcance, la búsqueda, el estado y el color", () => {
    const q = espia();
    conLoTrabado(
      q,
      recorte({ alcance: "mios", misAreas: ["a"], busqueda: "122", estado: "PARA_COMPRAR", color: "rojo" }),
      HOY
    );
    expect(arg(q, "in")).toEqual(["area_id", ["a"]]);
    expect(q.llamadas.filter(([m]) => m === "in")[1]).toEqual(["in", ["estado_compra", ["PARA_COMPRAR"]]]);
    expect(arg(q, "eq")).toEqual(["nro_ri", 122]);
    expect(metodos(q)).toContain("lt");
  });
});

describe("lo pedido que todavía no llegó", () => {
  it("sin fecha se filtra por el nulo", () => {
    const q = espia();
    conLoPedido(q, "sin_fecha", HOY);
    expect(q.llamadas).toEqual([
      ["eq", ["estado_compra", "PEDIDO"]],
      ["neq", ["estado_aprobacion", "DENEGADA"]],
      ["is", ["fecha_estimada_recepcion", null]],
    ]);
  });

  it("lo que está en fecha compara desde hoy, inclusive", () => {
    const q = espia();
    conLoPedido(q, "en_fecha", HOY);
    expect(q.llamadas).toContainEqual(["gte", ["fecha_estimada_recepcion", "2026-12-01"]]);
  });

  it("lo atrasado compara antes de hoy", () => {
    const q = espia();
    conLoPedido(q, "atrasado", HOY);
    expect(q.llamadas).toContainEqual(["lt", ["fecha_estimada_recepcion", "2026-12-01"]]);
  });

  /*
   * Un pedido que gerencia denegó no está esperando llegar, aunque su
   * `estado_compra` siga diciendo PEDIDO. Es la misma regla que `conLoQueEspera`
   * aplica del otro lado, y por el mismo motivo: las dos columnas de estado
   * pueden sacarlo de la cola.
   */
  it("descarta siempre las denegadas", () => {
    for (const e of ESTADOS_DE_LA_ENTREGA) {
      const q = espia();
      conLoPedido(q, e, HOY);
      expect(q.llamadas).toContainEqual(["neq", ["estado_aprobacion", "DENEGADA"]]);
    }
  });

  /*
   * Las dos poblaciones son excluyentes: lo que espera a Compras y lo que
   * espera al proveedor. Si el recorte con entrega puesta también aplicara el
   * `.in()` de los cuatro estados, la lista volvería vacía siempre.
   */
  it("el recorte con entrega puesta usa lo pedido y no lo trabado", () => {
    const q = espia();
    conElRecorte(q, recorte({ entrega: "atrasado" }), HOY);
    expect(q.llamadas).toContainEqual(["eq", ["estado_compra", "PEDIDO"]]);
    expect(q.llamadas.some(([m, a]) => m === "in" && (a as unknown[])[0] === "estado_compra")).toBe(
      false
    );
  });

  it("el recorte con entrega respeta el alcance y la búsqueda", () => {
    const q = espia();
    conElRecorte(
      q,
      recorte({ alcance: "mios", misAreas: ["a"], busqueda: "bomba", entrega: "sin_fecha" }),
      HOY
    );
    expect(q.llamadas).toContainEqual(["in", ["area_id", ["a"]]]);
    expect(metodos(q)).toContain("or");
    expect(q.llamadas).toContainEqual(["is", ["fecha_estimada_recepcion", null]]);
  });

  /*
   * La entrega gana sobre el color: la pantalla los suelta al elegir uno, pero
   * si alguna vez llegaran los dos puestos lo correcto es mostrar los pedidos
   * y no una lista vacía.
   */
  it("la entrega le gana al color si vinieran los dos", () => {
    const q = espia();
    conElRecorte(q, recorte({ color: "rojo", entrega: "atrasado" }), HOY);
    expect(q.llamadas).toContainEqual(["eq", ["estado_compra", "PEDIDO"]]);
    expect(q.llamadas).toContainEqual(["lt", ["fecha_estimada_recepcion", "2026-12-01"]]);
    expect(q.llamadas.some(([m, a]) => m === "gte" && (a as unknown[])[0] === "fecha")).toBe(false);
  });
});
