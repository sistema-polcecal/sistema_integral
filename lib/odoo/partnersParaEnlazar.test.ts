import { describe, expect, it } from "vitest";
import { conElExactoPrimero, dominioDeBusqueda, dominioDelVatExacto, juntarConLosExactos } from "./partnersParaEnlazar";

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

describe("la consulta exacta del CUIT", () => {
  it("pregunta por el vat entero, pelado o con guiones, y sin supplier_rank", () => {
    const d = JSON.stringify(dominioDelVatExacto("20-12696875-3"));
    expect(d).toContain('["vat","=","20126968753"]');
    expect(d).toContain('["vat","=","20-12696875-3"]');
    expect(d).not.toContain("supplier_rank");
    expect(dominioDelVatExacto("garelli")).toEqual([]);
  });

  it("pone al exacto al frente aunque la ancha no lo haya traído", () => {
    const exacto = { id: 9, nombre: "ZZZ", vat: "20126968753" };
    const anchos = [{ id: 1, nombre: "AAA", vat: "30111968753" }];
    expect(juntarConLosExactos([exacto], anchos, "20126968753").map((c) => c.id)).toEqual([9, 1]);
  });

  it("no duplica al que ya venía en la ancha", () => {
    const exacto = { id: 9, nombre: "ZZZ", vat: "20126968753" };
    const anchos = [{ id: 1, nombre: "AAA", vat: "30111968753" }, exacto];
    expect(juntarConLosExactos([exacto], anchos, "20126968753").map((c) => c.id)).toEqual([9, 1]);
  });

  it("si la exacta vino vacía, igual acomoda al que matchea con otro formato", () => {
    const anchos = [
      { id: 1, nombre: "AAA", vat: "30111968753" },
      { id: 2, nombre: "BBB", vat: "20-12696875-3" },
    ];
    expect(juntarConLosExactos([], anchos, "20126968753").map((c) => c.id)).toEqual([2, 1]);
  });
});
