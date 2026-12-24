import { describe, it, expect } from "vitest";
import { celdasDeAplicacion, esPendientePermanente } from "./seguimiento";

/**
 * Qué pendientes no se arreglan reintentando.
 *
 * Lo que de verdad defiende este archivo no es el predicado sino **el empalme**:
 * el mensaje lo arma `celdasDeAplicacion` y lo lee el barrido, y son dos
 * archivos distintos. Un test que le pase al predicado una frase escrita a mano
 * afirma que el predicado reconoce esa frase —cierto e inútil—, porque el día
 * que alguien corrija una tilde en el productor el test sigue en verde y el cron
 * vuelve a reintentar para siempre. Por eso el primer caso **no escribe el
 * motivo**: se lo pide al productor, con el mismo prefijo de pestaña que le pone
 * `exportarAplicacionEnPestana`.
 *
 * Es la misma lección que el payload del push: los dos handlers por separado
 * estaban bien y lo roto era el empalme.
 */
describe("esPendientePermanente", () => {
  it("reconoce el motivo tal cual lo produce celdasDeAplicacion", () => {
    // `COMPRAS ALMACÉN`: la columna de la fecha es fórmula en las 980 celdas.
    const { aEscribir, salteadas } = celdasDeAplicacion(
      ["NºRI", "Se aplicó?", "Fecha de Aplicación"],
      [2],
      { seAplico: null, fechaAplicacion: "2026-12-23" }
    );

    expect(aEscribir).toEqual([]);
    expect(salteadas).toHaveLength(1);

    // El prefijo que le agrega quien lo manda a la cola.
    const motivo = `COMPRAS ALMACÉN: ${salteadas[0]}`;
    expect(esPendientePermanente(motivo)).toBe(true);
  });

  it("reconoce la columna que no está, también desde el productor", () => {
    const { salteadas } = celdasDeAplicacion(["NºRI", "Se aplicó?"], [], {
      seAplico: null,
      fechaAplicacion: "2026-12-23",
    });

    expect(salteadas).toHaveLength(1);
    expect(esPendientePermanente(`COMPRAS ALMACÉN: ${salteadas[0]}`)).toBe(true);
  });

  it("la pestaña que no existe tampoco se arregla reintentando", () => {
    expect(esPendientePermanente("COMPRAS TALLER: la pestaña no existe")).toBe(true);
  });

  it("una cuota y un FILTER que todavía no bajó sí se reintentan", () => {
    expect(
      esPendientePermanente("COMPRAS ALMACÉN: la planilla no dio lugar por cuota; se reintenta solo")
    ).toBe(false);
    expect(
      esPendientePermanente(
        "COMPRAS ALMACÉN: el RI todavía no aparece (el FILTER puede tardar); se reintenta solo"
      )
    ).toBe(false);
  });

  it("un RI sin área se reintenta: el área se le puede poner después", () => {
    expect(esPendientePermanente("la aplicación no se pudo ubicar: el RI no tiene área")).toBe(false);
  });

  it("con dos motivos permanentes juntos sigue siendo permanente", () => {
    expect(
      esPendientePermanente(
        "COMPRAS ALMACÉN: Fecha de Aplicación (es una fórmula en la planilla); " +
          "COMPRAS ALMACÉN: Se aplicó? (la pestaña no tiene esa columna)"
      )
    ).toBe(true);
  });

  it("alcanza con que uno sea transitorio para volver a intentarlo", () => {
    // Y no se pierde el permanente: el reintento reescribe el pendiente entero.
    expect(
      esPendientePermanente(
        "COMPRAS ALMACÉN: Fecha de Aplicación (es una fórmula en la planilla); " +
          "COMPRAS ALMACÉN: la planilla no dio lugar por cuota; se reintenta solo"
      )
    ).toBe(false);
  });

  it("sin pendiente no hay nada que decidir", () => {
    expect(esPendientePermanente(null)).toBe(false);
    expect(esPendientePermanente(undefined)).toBe(false);
    expect(esPendientePermanente("")).toBe(false);
    expect(esPendientePermanente("   ")).toBe(false);
  });

  it("un error de Google que nadie tradujo se reintenta", () => {
    expect(esPendientePermanente("COMPRAS ALMACÉN: 503 Service Unavailable")).toBe(false);
  });
});
