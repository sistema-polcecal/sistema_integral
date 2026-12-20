import { describe, it, expect } from "vitest";
import {
  resumenDelMes,
  porArea,
  porSector,
  porEmpresa,
  paretoDeProveedores,
  proveedoresHastaEl80,
  type RiParaInforme,
} from "./informeMensual";

/** Un RI con lo mínimo, para no repetir doce campos en cada caso. */
function ri(p: Partial<RiParaInforme> = {}): RiParaInforme {
  return {
    nro_ri: 1,
    fecha: "2026-11-05",
    estado_compra: "PEDIDO",
    estado_aprobacion: "APROBADA",
    costo_iva: null,
    costo_envio: null,
    area: "MANTENIMIENTO",
    ubicacion: null,
    empresa: "POLCECAL",
    paga_ambas: false,
    proveedor: null,
    ...p,
  };
}

describe("resumenDelMes", () => {
  it("cuenta los RI del mes", () => {
    expect(resumenDelMes([ri(), ri(), ri()]).ri_totales).toBe(3);
  });

  it("gestionado es todo menos lo denegado", () => {
    const r = resumenDelMes([
      ri({ estado_compra: "PEDIDO" }),
      ri({ estado_compra: "APROBADO" }),
      ri({ estado_compra: "EN_COMPARATIVA" }),
      ri({ estado_compra: "PARA_COMPRAR" }),
      ri({ estado_compra: "EN_ESPERA" }),
      ri({ estado_compra: "SIN_INICIAR" }),
      ri({ estado_compra: "RECIBIDO" }),
      ri({ estado_compra: "DENEGADO" }),
    ]);
    expect(r.ri_totales).toBe(8);
    expect(r.ri_gestionados).toBe(7);
  });

  /*
   * Es la diferencia deliberada con el informe hecho a mano, y la que va a
   * saltar al compararlos: la planilla no conoce RECIBIDO —lo escribe Despacho
   * al cerrar la recepción, de este lado— así que allá un pedido recibido
   * figura como PEDIDO. Excluirlo haría que el mismo mes diera menos
   * gestionados cada vez que alguien cierra una recepción vieja.
   */
  it("un pedido ya recibido sigue siendo gestionado", () => {
    expect(resumenDelMes([ri({ estado_compra: "RECIBIDO" })]).ri_gestionados).toBe(1);
  });

  it("desglosa los gestionados por estado", () => {
    const r = resumenDelMes([
      ri({ estado_compra: "PEDIDO" }),
      ri({ estado_compra: "PEDIDO" }),
      ri({ estado_compra: "PARA_COMPRAR" }),
      ri({ estado_compra: "DENEGADO" }),
    ]);
    expect(r.por_estado.PEDIDO).toBe(2);
    expect(r.por_estado.PARA_COMPRAR).toBe(1);
    expect(r.por_estado.DENEGADO).toBe(1);
    expect(r.por_estado.APROBADO).toBe(0);
  });

  /*
   * Es OTRO corte que el de gestionados, y por eso los dos números no cierran
   * entre sí. El informe de noviembre los publica como si cerraran.
   */
  it("pendiente de cierre son las tres etapas del medio", () => {
    const r = resumenDelMes([
      ri({ estado_compra: "EN_COMPARATIVA" }),
      ri({ estado_compra: "APROBADO" }),
      ri({ estado_compra: "PARA_COMPRAR" }),
      ri({ estado_compra: "PEDIDO" }),
      ri({ estado_compra: "EN_ESPERA" }),
      ri({ estado_compra: "SIN_INICIAR" }),
    ]);
    expect(r.pendientes_de_cierre).toBe(3);
  });

  it("la tasa de aprobación va sobre el total y no sobre los gestionados", () => {
    const r = resumenDelMes([
      ri({ estado_aprobacion: "APROBADA" }),
      ri({ estado_aprobacion: "APROBADA" }),
      ri({ estado_aprobacion: "PENDIENTE" }),
      ri({ estado_aprobacion: "DENEGADA", estado_compra: "DENEGADO" }),
    ]);
    expect(r.tasa_de_aprobacion).toBeCloseTo(0.5, 5);
  });

  it("sin RI la tasa es null y no una división por cero", () => {
    expect(resumenDelMes([]).tasa_de_aprobacion).toBeNull();
  });

  it("suma el gasto y el envío por separado", () => {
    const r = resumenDelMes([
      ri({ costo_iva: 1000, costo_envio: 50 }),
      ri({ costo_iva: 2500.5, costo_envio: null }),
      ri({ costo_iva: null, costo_envio: 20 }),
    ]);
    expect(r.gasto_total).toBe(3500.5);
    expect(r.gasto_envio).toBe(70);
  });

  /*
   * Un RI denegado que llegó a tener costo cargado no es gasto del mes: nadie
   * lo compró. Sin esto, denegar después de cotizar inflaría el informe.
   */
  it("lo denegado no suma al gasto", () => {
    expect(
      resumenDelMes([ri({ estado_compra: "DENEGADO", costo_iva: 9999 })]).gasto_total
    ).toBe(0);
  });
});

describe("porArea", () => {
  it("agrupa y ordena por gasto, de mayor a menor", () => {
    const filas = porArea([
      ri({ area: "ALMACÉN", costo_iva: 100 }),
      ri({ area: "MANTENIMIENTO", costo_iva: 500 }),
      ri({ area: "MANTENIMIENTO", costo_iva: 300 }),
    ]);
    expect(filas.map((f) => f.nombre)).toEqual(["MANTENIMIENTO", "ALMACÉN"]);
    expect(filas[0].gasto).toBe(800);
    expect(filas[0].ri).toBe(2);
  });

  /*
   * Enlazar al que se le parece es peor que dejar en null, y acá el null tiene
   * que verse: un área vacía es un RI que entró sin área en la planilla, no un
   * área llamada "—" que alguien pueda buscar.
   */
  it("los que no tienen área van juntos y se llaman «Sin área»", () => {
    const filas = porArea([ri({ area: null, costo_iva: 10 }), ri({ area: "", costo_iva: 5 })]);
    expect(filas).toHaveLength(1);
    expect(filas[0].nombre).toBe("Sin área");
    expect(filas[0].ri).toBe(2);
  });
});

describe("porSector", () => {
  it("acumula el porcentaje para el Pareto", () => {
    const filas = porSector([
      ri({ ubicacion: "MOLIENDA", costo_iva: 600 }),
      ri({ ubicacion: "CANTERA", costo_iva: 300 }),
      ri({ ubicacion: "TALLER", costo_iva: 100 }),
    ]);
    expect(filas.map((f) => f.nombre)).toEqual(["MOLIENDA", "CANTERA", "TALLER"]);
    expect(filas[0].porcentaje).toBeCloseTo(60, 5);
    expect(filas[1].acumulado).toBeCloseTo(90, 5);
    expect(filas[2].acumulado).toBeCloseTo(100, 5);
  });

  /*
   * El Pareto se dibuja sobre el gasto; si no hay ninguno, el porcentaje no es
   * 0 sino que no existe, y una barra en 0 dice algo que no se midió.
   */
  it("sin gasto no inventa porcentajes", () => {
    const filas = porSector([ri({ ubicacion: "MOLIENDA", costo_iva: null })]);
    expect(filas[0].porcentaje).toBeNull();
    expect(filas[0].acumulado).toBeNull();
  });
});

describe("porEmpresa", () => {
  /*
   * `paga_ambas` no es una tercera empresa: es el mismo gasto partido entre las
   * dos. El informe de noviembre lo reparte mitad y mitad, que es lo que hace
   * la planilla, y por eso la suma de las dos columnas da el total.
   */
  it("un RI que pagan las dos se reparte mitad y mitad", () => {
    const filas = porEmpresa([ri({ empresa: "POLCECAL", paga_ambas: true, costo_iva: 1000 })]);
    const porNombre = Object.fromEntries(filas.map((f) => [f.nombre, f.gasto]));
    expect(porNombre.POLCECAL).toBe(500);
    expect(porNombre.POLYSAN).toBe(500);
  });

  it("un RI de una sola empresa va entero ahí", () => {
    const filas = porEmpresa([ri({ empresa: "POLYSAN", costo_iva: 400 })]);
    expect(filas).toHaveLength(1);
    expect(filas[0].nombre).toBe("POLYSAN");
    expect(filas[0].gasto).toBe(400);
  });
});

describe("paretoDeProveedores", () => {
  it("devuelve los diez primeros con su acumulado", () => {
    const muchos = Array.from({ length: 12 }, (_, i) =>
      ri({ proveedor: `P${i}`, costo_iva: (12 - i) * 100 })
    );
    const filas = paretoDeProveedores(muchos);
    expect(filas).toHaveLength(10);
    expect(filas[0].nombre).toBe("P0");
    expect(filas[9].acumulado).toBeLessThan(100);
  });

  /*
   * El acumulado es sobre el total del mes y no sobre los diez que se muestran:
   * si fuera sobre los diez, el último siempre daría 100% y el corte del 80%
   * dejaría de significar nada.
   */
  it("el acumulado se mide contra el total del mes", () => {
    const filas = paretoDeProveedores([
      ri({ proveedor: "A", costo_iva: 500 }),
      ri({ proveedor: "B", costo_iva: 500 }),
    ]);
    expect(filas[1].acumulado).toBeCloseTo(100, 5);
  });

  it("los RI sin proveedor no arman un proveedor llamado null", () => {
    const filas = paretoDeProveedores([
      ri({ proveedor: null, costo_iva: 900 }),
      ri({ proveedor: "A", costo_iva: 100 }),
    ]);
    expect(filas.map((f) => f.nombre)).toEqual(["A"]);
  });
});

describe("proveedoresHastaEl80", () => {
  const fila = (acumulado: number | null) => ({ nombre: "x", ri: 1, gasto: 1, porcentaje: null, acumulado });

  it("cuenta hasta el primero que llega al 80%", () => {
    expect(proveedoresHastaEl80([fila(40), fila(70), fila(85), fila(95)])).toBe(3);
  });

  it("el que da exactamente 80 cuenta", () => {
    expect(proveedoresHastaEl80([fila(50), fila(80)])).toBe(2);
  });

  /*
   * Es el caso que apareció midiendo noviembre de 2026: el décimo proveedor
   * llega a 77,3% y ninguno al 80%. Devolver 10 —la cantidad que hay— se lee
   * como «10 proveedores juntan el 80%», que es lo contrario de lo que pasa.
   * Null obliga a quien escribe la prosa a decir otra frase.
   */
  it("si ninguno llega al 80% devuelve null y no la cantidad que hay", () => {
    expect(proveedoresHastaEl80([fila(40), fila(60), fila(77.3)])).toBeNull();
  });

  it("sin proveedores devuelve null", () => {
    expect(proveedoresHastaEl80([])).toBeNull();
  });

  it("un acumulado que no se pudo calcular no cuenta como llegar", () => {
    expect(proveedoresHastaEl80([fila(null), fila(null)])).toBeNull();
  });
});
