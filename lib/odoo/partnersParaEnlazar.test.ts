import { describe, expect, it } from "vitest";
import { conElExactoPrimero, dominioDeBusqueda } from "./partnersParaEnlazar";

describe("dominioDeBusqueda", () => {
  it("nunca filtra por supplier_rank: el partner que falta enlazar suele tener 0", () => {
    // `garellia` (rank 0) es el caso medido: con ese filtro desaparece y alguien
    // crea el duplicado que esta búsqueda existe para evitar.
    for (const q of ["garelli", "20-12696875-3", "20126968753"]) {
      expect(JSON.stringify(dominioDeBusqueda(q))).not.toContain("supplier_rank");
    }
  });

  it("busca sólo por nombre cuando lo escrito no es un CUIT", () => {
    expect(dominioDeBusqueda("garelli")).toEqual([["name", "ilike", "garelli"]]);
    // diez dígitos no son un CUIT
    expect(JSON.stringify(dominioDeBusqueda("2012696875"))).not.toContain('"vat"');
  });

  it("suma la rama del CUIT sólo cuando quedan once dígitos, con o sin guiones", () => {
    for (const q of ["20-12696875-3", "20126968753"]) {
      const d = JSON.stringify(dominioDeBusqueda(q));
      expect(d).toContain('["vat","=","20126968753"]');
      expect(d).toContain('["name","ilike"');
    }
  });
});

describe("conElExactoPrimero", () => {
  const lista = [
    { nombre: "AAA", vat: "30111968753" },
    { nombre: "BBB", vat: "20126968753" },
    { nombre: "CCC", vat: null },
  ];

  it("sube al que coincide exacto aunque el CUIT venga con guiones", () => {
    expect(conElExactoPrimero(lista, "20-12696875-3").map((c) => c.nombre)).toEqual(["BBB", "AAA", "CCC"]);
  });

  it("no toca el orden cuando lo escrito no es un CUIT", () => {
    expect(conElExactoPrimero(lista, "garelli")).toBe(lista);
  });
});
