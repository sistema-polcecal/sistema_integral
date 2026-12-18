import { describe, it, expect } from "vitest";
import {
  COLOR_DE_LA_ENTREGA,
  ESTADOS_DE_LA_ENTREGA,
  ETIQUETA_DE_LA_ENTREGA,
  estadoDeLaEntrega,
} from "./relojDelPedido";

const HOY = new Date("2026-12-17T00:00:00Z");

describe("estadoDeLaEntrega", () => {
  it("sin fecha cargada es su propio estado, no verde", () => {
    expect(estadoDeLaEntrega(null, HOY)).toBe("sin_fecha");
  });

  it("una fecha futura está en fecha", () => {
    expect(estadoDeLaEntrega("2027-01-15", HOY)).toBe("en_fecha");
  });

  it("una fecha pasada está atrasada", () => {
    expect(estadoDeLaEntrega("2026-11-04", HOY)).toBe("atrasado");
  });

  /*
   * El borde. Lo prometido para hoy todavía puede llegar hoy, y un pedido que
   * aparece en rojo la mañana del día que el proveedor dijo es la forma más
   * rápida de que nadie vuelva a creerle a este color.
   */
  it("la fecha de hoy está en fecha y no atrasada", () => {
    expect(estadoDeLaEntrega("2026-12-17", HOY)).toBe("en_fecha");
  });

  /*
   * `hoy` trae hora —es un `new Date()` de la pantalla— y la estimada no, que
   * es un `date` de Postgres. Sin truncar la hora, el mismo pedido cambiaría
   * de color según el momento del día en que alguien mire.
   */
  it("la hora de hoy no mueve el borde", () => {
    expect(estadoDeLaEntrega("2026-12-17", new Date("2026-12-17T23:59:59Z"))).toBe("en_fecha");
  });

  it("la cadena vacía cuenta como sin fecha", () => {
    expect(estadoDeLaEntrega("", HOY)).toBe("sin_fecha");
  });

  /*
   * El borde se mide en Argentina y no en UTC.
   *
   * A las 21:00 de Argentina `toISOString()` ya dice el día siguiente, así que
   * calcular «hoy» en UTC pintaba de rojo, el día mismo, un pedido que el
   * proveedor había prometido para hoy. Son tres horas por día, todos los
   * días, sobre el único límite duro que tiene este reloj.
   *
   * `semaforo.ts` sí usa UTC, y está bien que difieran: allá un día de
   * corrimiento cae adentro de una banda de 30 o 90 y no cambia ningún color.
   */
  it("a las 21:00 de Argentina lo prometido para hoy sigue en fecha", () => {
    // 2026-12-18T00:30:00Z son las 21:30 del 17 en Argentina.
    expect(estadoDeLaEntrega("2026-12-17", new Date("2026-12-18T00:30:00Z"))).toBe("en_fecha");
  });

  it("y a la mañana siguiente ya está atrasado", () => {
    // 2026-12-18T12:00:00Z son las 9 de la mañana del 18 en Argentina.
    expect(estadoDeLaEntrega("2026-12-17", new Date("2026-12-18T12:00:00Z"))).toBe("atrasado");
  });
});

describe("las tres caras del reloj", () => {
  it("son tres, en orden de peor a mejor noticia al revés", () => {
    expect(ESTADOS_DE_LA_ENTREGA).toEqual(["sin_fecha", "en_fecha", "atrasado"]);
  });

  it("cada uno tiene etiqueta y color", () => {
    for (const e of ESTADOS_DE_LA_ENTREGA) {
      expect(ETIQUETA_DE_LA_ENTREGA[e]).toBeTruthy();
      expect(COLOR_DE_LA_ENTREGA[e]).toBeTruthy();
    }
  });

  /*
   * Gris, verde y rojo. No hay ámbar: acá el límite es duro —la fecha pasó o
   * no pasó— y un ámbar pediría inventar un corte sin un dato detrás.
   */
  it("sin fecha es gris y no verde", () => {
    expect(COLOR_DE_LA_ENTREGA.sin_fecha).toBe("gris");
    expect(COLOR_DE_LA_ENTREGA.en_fecha).toBe("verde");
    expect(COLOR_DE_LA_ENTREGA.atrasado).toBe("rojo");
  });
});
