import { describe, expect, it } from "vitest";
import { veredictoDelEnlace, type DatosDelEnlace } from "./veredictoDelEnlace";

const A = "30712345678";
const B = "30799999990";

const base: DatosDelEnlace = {
  existeEnOdoo: true,
  enlazadoAMano: false,
  cuitNuestro: A,
  cuitDeOdoo: A,
};
const con = (c: Partial<DatosDelEnlace>) => veredictoDelEnlace({ ...base, ...c });

describe("lo que ES OTRO sigue significando: sin marca, nada cambió", () => {
  it("CUIT distinto sin marca es ES OTRO", () => {
    expect(con({ cuitDeOdoo: B })).toBe("esOtro");
  });
  it("partner sin CUIT en Odoo, sin marca, es ES OTRO", () => {
    expect(con({ cuitDeOdoo: null })).toBe("esOtro");
  });
  it("la marca ausente nunca perdona, tampoco con CUIT distinto y partner sin CUIT", () => {
    for (const cuitDeOdoo of [B, null]) {
      expect(con({ enlazadoAMano: false, cuitDeOdoo })).toBe("esOtro");
    }
  });
});

describe("el cuarto estado: hecha a mano", () => {
  it("CUIT distinto con marca no es ES OTRO", () => {
    expect(con({ enlazadoAMano: true, cuitDeOdoo: B })).toBe("hechaAMano");
  });
  it("partner sin CUIT con marca no es ES OTRO", () => {
    expect(con({ enlazadoAMano: true, cuitDeOdoo: null })).toBe("hechaAMano");
  });
  it("ficha sin CUIT con marca es hecha a mano, no un resto del cruce", () => {
    expect(con({ enlazadoAMano: true, cuitNuestro: null, cuitDeOdoo: B })).toBe("hechaAMano");
    expect(con({ enlazadoAMano: true, cuitNuestro: null, cuitDeOdoo: null })).toBe("hechaAMano");
  });
  it("hecha a mano que sí coincide por CUIT cuenta como coincide", () => {
    expect(con({ enlazadoAMano: true })).toBe("coincide");
  });
});

describe("lo que la marca no arregla", () => {
  it("un partner que no existe sigue sin existir, con o sin marca", () => {
    expect(con({ existeEnOdoo: false })).toBe("noExiste");
    expect(con({ existeEnOdoo: false, enlazadoAMano: true })).toBe("noExiste");
  });
});

describe("el resto de los estados no cambia", () => {
  it("coincide por CUIT", () => {
    expect(con({})).toBe("coincide");
  });
  it("ficha sin CUIT y sin marca es la nota de siempre, no ES OTRO", () => {
    expect(con({ cuitNuestro: null })).toBe("sinCuitDeNuestroLado");
  });
});
