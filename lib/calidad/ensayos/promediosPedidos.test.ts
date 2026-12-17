import { describe, expect, it } from "vitest";
import {
  escribirPromediosPedidos,
  idDelPromedio,
  leerPromediosPedidos,
} from "./promediosPedidos";
import { MUESTRAS_QUE_SE_ACEPTAN } from "./muestrasPedidas";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

describe("leerPromediosPedidos", () => {
  it("lee un grupo y varios", () => {
    expect(leerPromediosPedidos(`${A}.${B}`)).toEqual([[A, B]]);
    expect(leerPromediosPedidos(`${A}.${B}_${C}`)).toEqual([[A, B], [C]]);
  });

  it("sin parámetro no hay promedios", () => {
    expect(leerPromediosPedidos(undefined)).toEqual([]);
    expect(leerPromediosPedidos("")).toEqual([]);
  });

  /** Un id roto no puede llevarse el grupo entero: ver el docstring del archivo. */
  it("tira lo que no tiene forma de uuid y deja el resto", () => {
    expect(leerPromediosPedidos(`${A}.cualquiera.${B}`)).toEqual([[A, B]]);
    expect(leerPromediosPedidos("nada._tampoco")).toEqual([]);
  });

  it("un grupo que queda sin ids desaparece", () => {
    expect(leerPromediosPedidos(`${A}_basura_${B}`)).toEqual([[A], [B]]);
  });

  it("un id repetido en el grupo entra una vez", () => {
    expect(leerPromediosPedidos(`${A}.${A}.${B}`)).toEqual([[A, B]]);
  });

  /** Comparar una muestra contra el promedio que la incluye es un uso legítimo. */
  it("el mismo id puede estar en dos grupos", () => {
    expect(leerPromediosPedidos(`${A}.${B}_${A}.${C}`)).toEqual([
      [A, B],
      [A, C],
    ]);
  });

  it("toma el primero si el parámetro viene repetido", () => {
    expect(leerPromediosPedidos([A, B])).toEqual([[A]]);
  });

  it("corta de a grupos enteros cuando se pasa del tope de la consulta", () => {
    const grande = Array.from({ length: MUESTRAS_QUE_SE_ACEPTAN }, (_, i) =>
      `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`
    );
    const leidos = leerPromediosPedidos(`${grande.join(".")}_${A}.${B}`);
    expect(leidos).toHaveLength(1);
    expect(leidos[0]).toHaveLength(MUESTRAS_QUE_SE_ACEPTAN);
  });
});

describe("escribirPromediosPedidos", () => {
  it("es lo inverso de leer", () => {
    const grupos = [[A, B], [C]];
    expect(leerPromediosPedidos(escribirPromediosPedidos(grupos))).toEqual(grupos);
  });

  it("sin grupos da la cadena vacía", () => {
    expect(escribirPromediosPedidos([])).toBe("");
    expect(escribirPromediosPedidos([[]])).toBe("");
  });
});

describe("idDelPromedio", () => {
  it("no depende del orden en que se eligieron", () => {
    expect(idDelPromedio([B, A])).toBe(idDelPromedio([A, B]));
  });

  it("dos grupos distintos tienen ids distintos", () => {
    expect(idDelPromedio([A, B])).not.toBe(idDelPromedio([A, C]));
  });
});
