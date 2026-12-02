import { describe, it, expect } from "vitest";
import { loQueFalta, cantidadDelMovimiento, sectorDelMovimiento, stockQueQueda, avisoDeStockNegativo, avisoDeStockBajo, necesitaSaberSiEstaPedido } from "./movimiento";

const completo = {
  articuloId: "a-1",
  tipo: "salida" as const,
  cantidad: "3",
  solicitanteId: "e-1",
};

describe("que le falta a un movimiento para poder registrarse", () => {
  it("con articulo, cantidad y quien lo pidio no falta nada", () => {
    expect(loQueFalta(completo)).toEqual([]);
  });

  it("sin articulo no hay movimiento", () => {
    expect(loQueFalta({ ...completo, articuloId: null })).toContain("Elegí el artículo.");
    expect(loQueFalta({ ...completo, articuloId: "  " })).toContain("Elegí el artículo.");
  });

  /**
   * La columna F del kardex viene llena en 3.793 de 3.794 filas. Dejarla vacia
   * desde la app seria empeorar un documento que hoy esta completo.
   */
  it("una entrada y una salida piden quien lo pidio", () => {
    expect(loQueFalta({ ...completo, solicitanteId: "" })).toContain("Falta quién lo pidió.");
    expect(loQueFalta({ ...completo, tipo: "entrada", solicitanteId: null }))
      .toContain("Falta quién lo pidió.");
  });

  /** Un ajuste no lo pide nadie: es alguien contando de nuevo. */
  it("un ajuste no pide quien lo pidio", () => {
    expect(loQueFalta({ ...completo, tipo: "ajuste", cantidad: "7", solicitanteId: "", motivo: "conteo del lunes" })).toEqual([]);
  });

  /**
   * Un ajuste es la unica de las tres que CONTRADICE lo anotado: el stock
   * decia 40 y pasa a decir 12. Sin el porque queda un numero nuevo que nadie
   * puede entender despues. El motivo se guarda en la auditoria.
   */
  it("un ajuste sin motivo no se puede registrar", () => {
    expect(loQueFalta({ ...completo, tipo: "ajuste", cantidad: "7", solicitanteId: "" }))
      .toContain("Un ajuste necesita un motivo: qué se encontró al contar.");
    expect(loQueFalta({ ...completo, tipo: "ajuste", cantidad: "7", solicitanteId: "", motivo: "   " }))
      .toContain("Un ajuste necesita un motivo: qué se encontró al contar.");
  });

  /** Una entrada y una salida cuentan algo que paso: no necesitan explicacion. */
  it("una entrada y una salida no piden motivo", () => {
    expect(loQueFalta({ ...completo, tipo: "salida" })).toEqual([]);
    expect(loQueFalta({ ...completo, tipo: "entrada" })).toEqual([]);
  });

  /** Vacio no es cero: "no puso nada" y "no hay" son cosas distintas. */
  it("la cantidad vacia falta, y el cero de un ajuste no", () => {
    expect(loQueFalta({ ...completo, cantidad: "" })).toContain("Poné la cantidad.");
    expect(loQueFalta({ ...completo, cantidad: null })).toContain("Poné la cantidad.");
    expect(loQueFalta({ ...completo, tipo: "ajuste", cantidad: "" }))
      .toContain("Poné cuánto hay en realidad.");
    expect(loQueFalta({ ...completo, tipo: "ajuste", cantidad: "0", solicitanteId: "", motivo: "no quedaba ninguno" })).toEqual([]);
  });

  it("una salida de cero o negativa no es una salida", () => {
    expect(loQueFalta({ ...completo, cantidad: "0" }))
      .toContain("La cantidad tiene que ser mayor a cero.");
    expect(loQueFalta({ ...completo, cantidad: "-2" }))
      .toContain("La cantidad tiene que ser mayor a cero.");
  });

  it("un ajuste negativo no existe", () => {
    expect(loQueFalta({ ...completo, tipo: "ajuste", cantidad: "-1" }))
      .toContain("El ajuste no puede ser negativo.");
  });

  it("lo que no es un numero falta igual que lo vacio", () => {
    expect(loQueFalta({ ...completo, cantidad: "dos" })).toContain("Poné la cantidad.");
  });

  it("junta todo lo que falta, no lo primero", () => {
    expect(loQueFalta({ articuloId: "", tipo: "salida", cantidad: "", solicitanteId: "" }))
      .toHaveLength(3);
  });
});

describe("de donde sale el destino", () => {
  it("sin elegir nada, el de quien retira", () => {
    expect(sectorDelMovimiento("", "s-mant")).toBe("s-mant");
    expect(sectorDelMovimiento(null, "s-mant")).toBe("s-mant");
  });

  /** Todo el punto de poder elegirlo: el material lo retira el mecanico para
   * una maquina de Filler 2, y eso solo lo sabe quien esta ahi. */
  it("lo elegido a mano pisa al de quien retira", () => {
    expect(sectorDelMovimiento("s-filler2", "s-mant")).toBe("s-filler2");
  });

  it("sin quien retira y sin eleccion queda en null, no en un parecido", () => {
    expect(sectorDelMovimiento("", null)).toBeNull();
    expect(sectorDelMovimiento(null, undefined)).toBeNull();
    expect(sectorDelMovimiento("  ", "  ")).toBeNull();
  });

  it("alguien sin destino en la lista no impide elegirlo a mano", () => {
    expect(sectorDelMovimiento("s-panol", null)).toBe("s-panol");
  });
});

describe("en cuanto queda el stock", () => {
  it("una entrada suma y una salida resta", () => {
    expect(stockQueQueda("entrada", 10, 4)).toBe(14);
    expect(stockQueQueda("salida", 10, 4)).toBe(6);
  });

  /** Lo que distingue a un ajuste: no suma ni resta, fija el numero. */
  it("un ajuste fija el numero, no lo suma", () => {
    expect(stockQueQueda("ajuste", 10, 4)).toBe(4);
    expect(stockQueQueda("ajuste", 10, 0)).toBe(0);
  });

  it("sin cantidad todavia no se puede decir nada", () => {
    expect(stockQueQueda("salida", 10, "")).toBeNull();
    expect(stockQueQueda("salida", 10, null)).toBeNull();
    expect(stockQueQueda("salida", 10, undefined)).toBeNull();
    expect(stockQueQueda("salida", 10, "dos")).toBeNull();
  });

  it("la cantidad llega como texto desde el formulario", () => {
    expect(stockQueQueda("salida", 10, "4")).toBe(6);
    expect(stockQueQueda("entrada", 10, "0.5")).toBe(10.5);
  });

  it("una salida mayor al stock da negativo, y se devuelve negativo", () => {
    expect(stockQueQueda("salida", 3, 50)).toBe(-47);
  });
});

describe("el aviso de stock negativo", () => {
  /**
   * El caso que motiva todo: hasta el 22/09/2026 el RPC restaba sin mirar el
   * resultado y la ruta no decia nada. La comprobacion vivia solo en el
   * formulario, con el stock que el navegador tenia cargado.
   */
  it("una salida mayor al stock avisa y dice en cuanto quedo", () => {
    expect(avisoDeStockNegativo(-47)).toContain("-47");
  });

  it("cero no es negativo: no hay nada que avisar", () => {
    expect(avisoDeStockNegativo(0)).toBeNull();
  });

  it("un stock que quedo bien no avisa", () => {
    expect(avisoDeStockNegativo(6)).toBeNull();
  });

  it("sin cantidad cargada no avisa nada", () => {
    expect(avisoDeStockNegativo(null)).toBeNull();
  });

  /** No recorta a cero: el numero negativo es justo lo que hay que ver. */
  it("el aviso dice el numero de verdad y no un cero disimulado", () => {
    expect(avisoDeStockNegativo(-0.5)).toContain("-0.5");
  });
});

/**
 * El bug de la coma decimal, 05/11/2026. El mismo que frenaba la carga de una
 * muestra en Calidad/Ensayos nombrando una malla que estaba escrita en la
 * pantalla: acá decía "Poné la cantidad." sobre un campo lleno.
 *
 * El campo declara `inputMode="decimal"`, así que el teclado del teléfono
 * ofrece la coma; `Number("1,5")` da `NaN` y `Number.isFinite(NaN)` es false,
 * que es el mismo camino que "no pusiste nada".
 */
describe("la cantidad se tipea con coma", () => {
  it("una cantidad con coma decimal no falta", () => {
    expect(loQueFalta({ ...completo, cantidad: "1,5" })).toEqual([]);
    expect(loQueFalta({ ...completo, cantidad: "0,25" })).toEqual([]);
  });

  it("el punto de miles es de miles: 1.200 tornillos son mil doscientos", () => {
    expect(cantidadDelMovimiento("1.200")).toBe(1200);
    expect(cantidadDelMovimiento("1,5")).toBeCloseTo(1.5);
  });

  /** La ruta y el formulario leen con esta misma función: ése era el bug. */
  it("lee igual lo que ya viene como número y lo que no es ninguno", () => {
    expect(cantidadDelMovimiento(3)).toBe(3);
    expect(cantidadDelMovimiento("")).toBeNull();
    expect(cantidadDelMovimiento("dos")).toBeNull();
  });

  it("el stock que queda se calcula con la coma, en vez de desaparecer", () => {
    expect(stockQueQueda("salida", 10, "1,5")).toBeCloseTo(8.5);
    expect(stockQueQueda("entrada", 10, "1.200")).toBe(1210);
    expect(stockQueQueda("ajuste", 10, "2,5")).toBeCloseTo(2.5);
  });

  it("una cantidad con coma sigue respetando el resto de las reglas", () => {
    expect(loQueFalta({ ...completo, cantidad: "-1,5" }))
      .toContain("La cantidad tiene que ser mayor a cero.");
    expect(loQueFalta({ ...completo, tipo: "ajuste", cantidad: "-0,5", solicitanteId: "", motivo: "conteo" }))
      .toContain("El ajuste no puede ser negativo.");
  });
});

/**
 * El aviso de que el stock quedo bajo el minimo, al terminar de cargar un
 * movimiento.
 *
 * Lo que se mide acá no es el calculo —es una resta— sino los cortes, que son
 * donde se decide si esto lo van a leer o a cerrar de memoria. Medido el
 * 26/11/2026 sobre las 296 salidas+ajustes de los ultimos 30 dias: con el
 * corte de abajo salta 43 veces (~2 por dia), y con `<=` y sin mirar los
 * pedidos abiertos saltaria 112 (~5 por dia, una de cada tres cargas).
 */
const bajo = {
  tipo: "salida" as const,
  descripcion: 'BULON 1/2 - 2"',
  stockResultante: 2,
  stockSeguridad: 10,
  riAbierto: null,
};

describe("el aviso de que el stock quedo bajo el minimo", () => {
  it("sin pedido en curso ofrece pedirlo", () => {
    const a = avisoDeStockBajo(bajo)!;
    expect(a.cartel).not.toBeNull();
    expect(a.cartel!.confirmText).toBe("Pedirlo");
    expect(a.cartel!.cancelText).toBe("Ahora no");
    expect(a.cartel!.message).toContain('BULON 1/2 - 2"');
    expect(a.cartel!.message).toContain("2");
    expect(a.cartel!.message).toContain("10");
    expect(a.texto).toContain("10");
  });

  /**
   * El corte es `faltante > 0`, que es la columna generada de
   * `inventario_articulos` y es estricta. Con `<=` el formulario llamaria
   * "bajo" a algo que /inventario/stock muestra como normal, y dos
   * definiciones de lo mismo en un modulo se separan sin que nadie lo note.
   */
  it("justo en el minimo no avisa", () => {
    expect(avisoDeStockBajo({ ...bajo, stockResultante: 10 })).toBeNull();
  });

  it("arriba del minimo no avisa", () => {
    expect(avisoDeStockBajo({ ...bajo, stockResultante: 11 })).toBeNull();
  });

  /**
   * 395 de 1.213 articulos tienen el minimo en 0. Sin minimo no hay contra que
   * comparar, e inventar un corte ahi seria adivinar un dato que nadie cargo.
   */
  it("sin minimo cargado no avisa", () => {
    expect(avisoDeStockBajo({ ...bajo, stockSeguridad: 0 })).toBeNull();
  });

  it("una entrada no avisa nunca", () => {
    expect(avisoDeStockBajo({ ...bajo, tipo: "entrada" })).toBeNull();
  });

  /** Mira donde quedo, no hacia donde se movio. */
  it("un ajuste que sube el stock pero lo deja bajo el minimo avisa igual", () => {
    expect(avisoDeStockBajo({ ...bajo, tipo: "ajuste" })).not.toBeNull();
  });

  /**
   * Son dos cosas distintas: una dice "falta reponerlo" y la otra "hay un
   * error de carga, falta registrar una entrada". Las dos tienen que verse.
   */
  it("con el stock negativo avisa igual", () => {
    expect(avisoDeStockBajo({ ...bajo, stockResultante: -3 })).not.toBeNull();
  });

  it("sin descripcion no dice null", () => {
    const a = avisoDeStockBajo({ ...bajo, descripcion: null })!;
    expect(a.cartel!.message).not.toContain("null");
    expect(a.cartel!.message).not.toContain("undefined");
  });

  /**
   * Mas de la mitad de los casos medidos: 59 de los 112. Ahi no hay nada que
   * decidir —el pedido ya esta hecho—, asi que no interrumpe.
   */
  it("con un pedido en curso no abre cartel y lo dice en el texto", () => {
    const a = avisoDeStockBajo({
      ...bajo,
      riAbierto: { id: "r-1", nro_ri: 1847, diasDelRi: 55, cuantosAbiertos: 1 },
    })!;
    expect(a.cartel).toBeNull();
    expect(a.texto).toContain("1847");
    expect(a.texto).toContain("hace 55 días");
  });

  /** Con uno solo la cuenta no agrega nada; con tres cambia la decision. */
  it("si hay mas de un pedido abierto lo dice", () => {
    const a = avisoDeStockBajo({
      ...bajo,
      riAbierto: { id: "r-1", nro_ri: 1847, diasDelRi: 55, cuantosAbiertos: 3 },
    })!;
    expect(a.texto).toContain("3 abiertos");
  });

  it("un pedido de hoy lo dice sin inventar un dia", () => {
    const a = avisoDeStockBajo({
      ...bajo,
      riAbierto: { id: "r-1", nro_ri: 1847, diasDelRi: 0, cuantosAbiertos: 1 },
    })!;
    expect(a.texto).toContain("hoy");
  });

  /**
   * No se propone un pedido que no se pudo comprobar que no sea duplicado.
   * Pedir dos veces sin enterarse es lo que hace hoy el Apps Script de la
   * planilla, y por lo que seis codigos acumulan mas de un RI.
   */
  it("si no se pudo comprobar si ya esta pedido, avisa pero no ofrece pedir", () => {
    const a = avisoDeStockBajo({ ...bajo, errorPedidos: "timeout" })!;
    expect(a.cartel).toBeNull();
    expect(a.texto).toContain("no se pudo comprobar");
  });
});

/**
 * El corte vive en un solo lugar.
 *
 * La ruta tiene que decidir si va a buscar el pedido abierto ANTES de llamar a
 * `avisoDeStockBajo`, y hasta el 26/11/2026 repetia los tres cortes en un `if`
 * propio. Mientras coincidan no pasa nada; el problema es la direccion en que
 * se separan. Si alguien afloja la regla en la funcion pura —el `<=` contra el
 * que el propio docstring argumenta— la ruta deja de consultar, `riAbierto`
 * queda en null, y el cartel afirma "No tiene ningun pedido en curso" sobre un
 * codigo que nadie pregunto. Eso es exactamente el fracaso que el spec nombra
 * —que empiecen a entrar RI duplicados del panol— y no lo atrapa nada: los
 * tests puros siguen pasando porque la funcion sigue teniendo razon, y las
 * rutas no tienen tests en este repo.
 */
describe("si hace falta preguntar por el pedido antes de avisar", () => {
  it("no hace falta en una entrada, ni sin minimo, ni si quedo en el minimo o arriba", () => {
    expect(necesitaSaberSiEstaPedido({ ...bajo, tipo: "entrada" })).toBe(false);
    expect(necesitaSaberSiEstaPedido({ ...bajo, stockSeguridad: 0 })).toBe(false);
    expect(necesitaSaberSiEstaPedido({ ...bajo, stockResultante: 10 })).toBe(false);
    expect(necesitaSaberSiEstaPedido({ ...bajo, stockResultante: 11 })).toBe(false);
  });

  it("hace falta cuando quedo abajo del minimo", () => {
    expect(necesitaSaberSiEstaPedido(bajo)).toBe(true);
    expect(necesitaSaberSiEstaPedido({ ...bajo, tipo: "ajuste" })).toBe(true);
    expect(necesitaSaberSiEstaPedido({ ...bajo, stockResultante: -3 })).toBe(true);
  });

  /**
   * La invariante que importa, y la que ata las dos puntas: el cartel afirma
   * "No tiene ningun pedido en curso", y esa afirmacion solo es honesta si
   * alguien fue a mirar.
   */
  it("nunca ofrece pedir sin que antes hubiera hecho falta preguntar", () => {
    for (const tipo of ["entrada", "salida", "ajuste"] as const) {
      for (const stockSeguridad of [0, 1, 10]) {
        for (const stockResultante of [-3, 0, 2, 9, 10, 11]) {
          const datos = { tipo, descripcion: "X", stockResultante, stockSeguridad, riAbierto: null };
          if (avisoDeStockBajo(datos)?.cartel) {
            expect(necesitaSaberSiEstaPedido(datos)).toBe(true);
          }
        }
      }
    }
  });
});
