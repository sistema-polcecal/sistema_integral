import { describe, it, expect } from "vitest";
import {
  entraAComparativaSinLibro, cabenLasSugerencias, TOPE_DE_SUGERENCIAS_POR_CORRIDA,
} from "./enlazarSugerida";

describe("cuándo corresponde sugerir un libro", () => {
  it("entra a comparativa desde otro estado y sin libro: sí", () => {
    expect(entraAComparativaSinLibro(
      { estado_compra: "SIN_INICIAR", comparativa_drive_id: null },
      { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null }
    )).toBe(true);
  });

  it("un pedido nuevo que nace en comparativa: sí", () => {
    expect(entraAComparativaSinLibro(
      null,
      { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null }
    )).toBe(true);
  });

  it("ya estaba en comparativa: no — eso es el atraso, no una entrada", () => {
    // Hay 739 pedidos sin libro, 673 ya aprobados. Preguntando "está en
    // comparativa y sin libro" la primera corrida los intentaría a todos, el
    // freno cortaría, y cortaría otra vez mañana. El atraso es otra decisión.
    expect(entraAComparativaSinLibro(
      { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null },
      { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: null }
    )).toBe(false);
  });

  it("entra con el libro que trajo la celda: no se pisa", () => {
    // La celda es una afirmación humana y le gana a una suposición.
    expect(entraAComparativaSinLibro(
      { estado_compra: "SIN_INICIAR", comparativa_drive_id: null },
      { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: "de-la-celda" }
    )).toBe(false);
  });

  it("ya tenía libro de antes: no se pisa", () => {
    expect(entraAComparativaSinLibro(
      { estado_compra: "SIN_INICIAR", comparativa_drive_id: "viejo" },
      { estado_compra: "EN_COMPARATIVA", comparativa_drive_id: "viejo" }
    )).toBe(false);
  });

  it("va a cualquier otro estado: no", () => {
    for (const destino of ["SIN_INICIAR", "PARA_COMPRAR", "APROBADO", "PEDIDO", "RECIBIDO", "EN_ESPERA", "DENEGADO"]) {
      expect(entraAComparativaSinLibro(
        { estado_compra: "SIN_INICIAR", comparativa_drive_id: null },
        { estado_compra: destino, comparativa_drive_id: null }
      )).toBe(false);
    }
  });
});

describe("el freno de la corrida", () => {
  it("deja pasar lo normal: la mediana es 2 y el maximo medido 16", () => {
    expect(cabenLasSugerencias(2)).toBe(true);
    expect(cabenLasSugerencias(16)).toBe(true);
    expect(cabenLasSugerencias(TOPE_DE_SUGERENCIAS_POR_CORRIDA)).toBe(true);
  });

  it("una pegada no entra, y entonces no se enlaza ninguno", () => {
    expect(cabenLasSugerencias(TOPE_DE_SUGERENCIAS_POR_CORRIDA + 1)).toBe(false);
    expect(cabenLasSugerencias(200)).toBe(false);
  });
});
