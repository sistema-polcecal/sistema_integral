import { describe, it, expect } from "vitest";
import {
  frenoDelCandidato,
  empresasDelEnlace,
  decidirCopiaDeCuit,
  type CandidatoParaEnlazar,
} from "./enlaceAMano";

// Garelli: el caso medido que motivó el enlace a mano.
const base: CandidatoParaEnlazar = {
  id: 501,
  nombre: "GARELLI SA",
  empresa: 1,
  activo: true,
  esContactoDeOtro: false,
  usos: 12,
  vat: "20126968753",
};

describe("frenoDelCandidato", () => {
  it("bloquea el partner de la otra empresa", () => {
    expect(frenoDelCandidato({ ...base, empresa: 2 }, 1, "20126968753").tipo).toBe("bloquea");
  });
  it("bloquea el contacto hijo", () => {
    expect(frenoDelCandidato({ ...base, esContactoDeOtro: true }, 1, "20126968753").tipo).toBe("bloquea");
  });
  it("deja pasar el partner compartido", () => {
    expect(frenoDelCandidato({ ...base, empresa: null }, 1, "20126968753").tipo).toBe("libre");
  });
  it("avisa del archivado", () => {
    expect(frenoDelCandidato({ ...base, activo: false }, 1, "20126968753").tipo).toBe("avisa");
  });
  it("avisa cuando el CUIT no coincide, y nombra los dos valores", () => {
    const f = frenoDelCandidato({ ...base, vat: "30111111118" }, 1, "20126968753");
    expect(f.tipo).toBe("avisa");
    if (f.tipo === "libre") throw new Error("no debía ser libre");
    expect(f.motivo).toContain("30111111118");
    expect(f.motivo).toContain("20126968753");
  });
  it("avisa cuando el proveedor no tiene CUIT", () => {
    expect(frenoDelCandidato(base, 1, null).tipo).toBe("avisa");
  });
  it("distingue un CUIT del proveedor mal cargado de uno vacío, y lo muestra crudo", () => {
    expect(frenoDelCandidato(base, 1, null)).toEqual({
      tipo: "avisa",
      motivo: "El proveedor del SdG no tiene CUIT, así que no se puede comprobar contra Odoo.",
    });
    for (const cuit of ["30-1234-5", "ABC"]) {
      const f = frenoDelCandidato(base, 1, cuit);
      expect(f.tipo).toBe("avisa");
      if (f.tipo === "libre") throw new Error("no debía ser libre");
      expect(f.motivo).toContain(`«${cuit}»`);
      expect(f.motivo).toContain("mal cargado");
    }
  });
  it("avisa cuando el partner no tiene CUIT, aunque el proveedor sí", () => {
    const f = frenoDelCandidato({ ...base, vat: null }, 1, "20126968753");
    expect(f).toEqual({
      tipo: "avisa",
      motivo: "El proveedor de Odoo no tiene CUIT cargado, así que no se puede comprobar.",
    });
  });
  it("distingue un vat mal cargado de uno vacío, y lo muestra crudo", () => {
    for (const vat of ["30-1234-5", "ABC"]) {
      const f = frenoDelCandidato({ ...base, vat }, 1, "20126968753");
      expect(f.tipo).toBe("avisa");
      if (f.tipo === "libre") throw new Error("no debía ser libre");
      expect(f.motivo).toContain(`«${vat}»`);
      expect(f.motivo).toContain("mal cargado");
    }
  });
  it("bloquea antes de avisar: la otra empresa gana sobre el CUIT distinto", () => {
    expect(frenoDelCandidato({ ...base, empresa: 2, vat: "30111111118" }, 1, "20126968753").tipo).toBe("bloquea");
  });
  it("es libre cuando todo coincide, aunque el CUIT venga con guiones", () => {
    expect(frenoDelCandidato(base, 1, "20-12696875-3").tipo).toBe("libre");
  });
});

describe("empresasDelEnlace", () => {
  const todas = [
    { id: "a", odoo_company_id: 1 },
    { id: "b", odoo_company_id: 2 },
  ];
  it("usa la empresa que declara el proveedor y no mira lo elegido", () => {
    const r = empresasDelEnlace({ empresa_id: "a", trabaja_con_ambas: false }, { empresa_id: "b" }, todas);
    expect(r).toEqual([{ id: "a", odooCompanyId: 1 }]);
  });
  it("usa lo que eligió la persona cuando el proveedor no declara nada", () => {
    // 202 de los 203 sin enlace están así: es el caso normal, no el raro.
    const r = empresasDelEnlace({ empresa_id: null, trabaja_con_ambas: false }, { empresa_id: "b" }, todas);
    expect(r).toEqual([{ id: "b", odooCompanyId: 2 }]);
  });
  it("devuelve las dos empresas con trabaja_con_ambas", () => {
    const r = empresasDelEnlace({ empresa_id: null, trabaja_con_ambas: true }, {}, todas);
    expect(r).toHaveLength(2);
  });
  it("devuelve vacío cuando no declara ninguna y la persona no eligió", () => {
    expect(empresasDelEnlace({ empresa_id: null, trabaja_con_ambas: false }, { empresa_id: "" }, todas)).toEqual([]);
  });
  it("saltea la empresa sin odoo_company_id", () => {
    const r = empresasDelEnlace(
      { empresa_id: null, trabaja_con_ambas: true },
      {},
      [...todas, { id: "c", odoo_company_id: null }]
    );
    expect(r.map((e) => e.id)).toEqual(["a", "b"]);
  });
});

describe("decidirCopiaDeCuit", () => {
  const padron = [
    { id: "p1", nombre: "GARELLI", cuit: null },
    { id: "p2", nombre: "FARA", cuit: "20-12696875-3" },
  ];
  it("copia cuando el proveedor no tiene y el partner sí", () => {
    const d = decidirCopiaDeCuit({ id: "p1", cuit: null }, { ...base, vat: "30111111118" }, padron);
    expect(d).toEqual({ copiar: true, cuit: "30111111118" });
  });
  it("no copia si el proveedor ya tiene: nunca pisa", () => {
    const d = decidirCopiaDeCuit({ id: "p1", cuit: "30111111118" }, base, padron);
    expect(d).toEqual({ copiar: false, motivo: "ya tiene" });
  });
  it("no pisa un CUIT mal cargado: lo que no normaliza igual es lo que se escribió", () => {
    const d = decidirCopiaDeCuit({ id: "p1", cuit: "20-1269687" }, { ...base, vat: "30111111118" }, padron);
    expect(d).toEqual({ copiar: false, motivo: "ya tiene" });
  });
  it("un blanco sí se completa", () => {
    const d = decidirCopiaDeCuit({ id: "p1", cuit: "   " }, { ...base, vat: "30111111118" }, padron);
    expect(d).toEqual({ copiar: true, cuit: "30111111118" });
  });
  it("no copia si el partner no tiene vat", () => {
    const d = decidirCopiaDeCuit({ id: "p1", cuit: null }, { ...base, vat: null }, padron);
    expect(d).toEqual({ copiar: false, motivo: "el partner no tiene" });
  });
  it("no copia si ese CUIT ya es de otro proveedor, y dice de quién", () => {
    // Crearía el primer CUIT repetido del padrón y cruzarProveedores() se
    // negaría a enlazar a LOS DOS.
    const d = decidirCopiaDeCuit({ id: "p1", cuit: null }, base, padron);
    expect(d).toEqual({ copiar: false, motivo: "ya es de otro", deQuien: "FARA" });
  });
  it("compara normalizado: el padrón con guiones y Odoo sin ellos son el mismo", () => {
    const d = decidirCopiaDeCuit({ id: "p1", cuit: null }, { ...base, vat: "20126968753" }, padron);
    expect(d).toEqual({ copiar: false, motivo: "ya es de otro", deQuien: "FARA" });
  });
  it("ignora al propio proveedor: su fila del padrón no lo acusa de repetido", () => {
    const conSuFila = [{ id: "p1", nombre: "GARELLI", cuit: "20-12696875-3" }];
    // El proveedor llega sin CUIT (la fila del padrón es la misma, desactualizada).
    const d = decidirCopiaDeCuit({ id: "p1", cuit: null }, base, conSuFila);
    expect(d).toEqual({ copiar: true, cuit: "20126968753" });
  });
});
