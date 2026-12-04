import { describe, it, expect } from "vitest";
import {
  MINIMO_PARA_BUSCAR, consultaValida, declaraEmpresa, empresaParaEnviar, empresasDelModal,
  juzgarCandidato, leerRespuestaDelEnlace, textoSinCandidatos, textoDelAvisoDeBusqueda, OPCION_AMBAS,
} from "./pantallaDelEnlace";
import { MINIMO_DE_CARACTERES } from "@/lib/odoo/partnersParaEnlazar";
import type { CandidatoParaEnlazar } from "./enlaceAMano";
import { planDelEnlace } from "./planDelEnlace";

const POLCECAL = { id: "e1", nombre: "POLCECAL", odoo_company_id: 1 };
const POLYSAN = { id: "e2", nombre: "POLYSAN", odoo_company_id: 2 };
const todas = [POLCECAL, POLYSAN];

const sinDeclarar = { nombre: "GARELLI", cuit: "20126968753", empresa_id: null, trabaja_con_ambas: false };

const candidato: CandidatoParaEnlazar = {
  id: 7, nombre: "GARELLI SA", vat: "20126968753", empresa: null, activo: true, esContactoDeOtro: false, usos: 3,
};

describe("consultaValida", () => {
  it("usa el mismo mínimo que la ruta", () => {
    expect(MINIMO_PARA_BUSCAR).toBe(MINIMO_DE_CARACTERES);
  });
  it("no cuenta los blancos", () => {
    expect(consultaValida("  ab ")).toBe(false);
    expect(consultaValida("abc")).toBe(true);
  });
});

describe("la empresa", () => {
  it("el proveedor que declara no manda nada", () => {
    expect(declaraEmpresa({ empresa_id: "e1", trabaja_con_ambas: false })).toBe(true);
    expect(empresaParaEnviar({ ...sinDeclarar, empresa_id: "e1" }, "e2")).toEqual({});
  });
  it("sin declarar y sin elegir: falta elegir y no hay empresas", () => {
    const r = empresasDelModal(sinDeclarar, "", todas, []);
    expect(r.faltaElegir).toBe(true);
    expect(r.pendientes).toEqual([]);
  });
  it("elegir 'las dos' manda trabaja_con_ambas y deja las dos pendientes", () => {
    expect(empresaParaEnviar(sinDeclarar, OPCION_AMBAS)).toEqual({ empresa_id: null, trabaja_con_ambas: true });
    expect(empresasDelModal(sinDeclarar, OPCION_AMBAS, todas, []).pendientes.map((e) => e.nombre))
      .toEqual(["POLCECAL", "POLYSAN"]);
  });
  it("elegir una manda su id", () => {
    expect(empresaParaEnviar(sinDeclarar, "e2")).toEqual({ empresa_id: "e2", trabaja_con_ambas: false });
  });
  it("lo ya enlazado sale de lo pendiente y se nombra aparte", () => {
    const r = empresasDelModal({ ...sinDeclarar, trabaja_con_ambas: true }, "", todas, ["e1"]);
    expect(r.faltaElegir).toBe(false);
    expect(r.pendientes.map((e) => e.nombre)).toEqual(["POLYSAN"]);
    expect(r.yaEnlazadas).toEqual(["POLCECAL"]);
  });
});

describe("juzgarCandidato", () => {
  const dos = [
    { nombre: "POLCECAL", odooCompanyId: 1 },
    { nombre: "POLYSAN", odooCompanyId: 2 },
  ];
  it("libre cuando todo coincide", () => {
    expect(juzgarCandidato(candidato, dos, "20-12696875-3").tipo).toBe("libre");
  });
  it("avisa y trae el motivo de frenoDelCandidato tal cual", () => {
    const j = juzgarCandidato({ ...candidato, vat: "30500010912" }, dos.slice(0, 1), "20126968753");
    expect(j.tipo).toBe("avisa");
    expect(j.motivos).toEqual(["El CUIT no coincide: el SdG tiene 20126968753 y Odoo 30500010912."]);
  });
  it("junta sin repetir el mismo aviso de las dos empresas", () => {
    expect(juzgarCandidato({ ...candidato, activo: false }, dos, "20126968753").motivos).toHaveLength(1);
  });
  it("bloquea si bloquea en todas, con el motivo de cada empresa", () => {
    const j = juzgarCandidato({ ...candidato, esContactoDeOtro: true }, dos, "20126968753");
    expect(j.tipo).toBe("bloquea");
    expect(j.motivos).toHaveLength(2);
    expect(j.motivos[0]).toMatch(/^POLCECAL: /);
  });
  it("con una sola empresa el motivo va sin prefijo", () => {
    const j = juzgarCandidato({ ...candidato, empresa: 2 }, dos.slice(0, 1), "20126968753");
    expect(j.tipo).toBe("bloquea");
    expect(j.motivos[0]).not.toMatch(/^POLCECAL: /);
  });
  it("un partner de una empresa con 'las dos' no bloquea: se saltea la otra y se dice", () => {
    const j = juzgarCandidato({ ...candidato, empresa: 1 }, dos, "20126968753");
    expect(j.tipo).toBe("libre");
    expect(j.salteadas).toHaveLength(1);
    expect(j.salteadas[0]).toMatch(/^POLYSAN: /);
  });
});

describe("leerRespuestaDelEnlace", () => {
  it("el 409 que pide confirmar trae los avisos", () => {
    expect(leerRespuestaDelEnlace(409, { error: "x", requiereConfirmar: true, avisos: ["a", "b"] }))
      .toEqual({ tipo: "confirmar", motivos: ["a", "b"] });
  });
  it("un 409 duro no se confirma: es un error", () => {
    expect(leerRespuestaDelEnlace(409, { error: "Ya está enlazado", requiereConfirmar: false, avisos: [] }))
      .toEqual({ tipo: "error", mensaje: "Ya está enlazado" });
  });
  it("el 201 trae enlaces, avisos y CUIT copiado", () => {
    const r = leerRespuestaDelEnlace(201, { enlaces: [{ empresa: "POLCECAL", partnerId: 7 }], cuitCopiado: "20126968753", avisos: ["ojo"] });
    expect(r).toEqual({ tipo: "ok", enlaces: [{ empresa: "POLCECAL", partnerId: 7 }], avisos: ["ojo"], cuitCopiado: "20126968753" });
  });
  it("un cuerpo roto no tira", () => {
    expect(leerRespuestaDelEnlace(500, null)).toEqual({ tipo: "error", mensaje: "No se pudo enlazar (500)." });
  });
});

describe("el modo degradado de la búsqueda", () => {
  it("el vacío con la exacta caída no dice que no esté en Odoo", () => {
    expect(textoSinCandidatos("timeout")).toMatch(/no se puede asegurar/);
    expect(textoSinCandidatos(null)).not.toMatch(/no se puede asegurar/);
  });
  it("el aviso lleva lo que dijo Odoo, sin traducir", () => {
    expect(textoDelAvisoDeBusqueda("Odoo Server Error")).toMatch(/Odoo Server Error/);
    expect(textoDelAvisoDeBusqueda(null)).toBeNull();
  });
});

describe("paridad con planDelEnlace", () => {
  // Lo que sostiene que la pantalla nunca ofrezca algo que la ruta rechace son
  // dos llamadas a las mismas funciones; este test avisa si alguien agrega un
  // criterio de un lado y no del otro.
  const cuits = [null, "", "20126968753", "20-12696875-3", "123", "30500010912"];
  const vats = [null, "20126968753", "30500010912", "abc"];
  const sets = [[POLCECAL], [POLYSAN], [POLCECAL, POLYSAN]];

  for (const cuit of cuits) for (const vat of vats) for (const empresa of [null, 1, 2])
  for (const activo of [true, false]) for (const esContactoDeOtro of [false, true])
  for (const conjunto of sets) {
    const nombre = `cuit=${cuit} vat=${vat} empresa=${empresa} activo=${activo} contacto=${esContactoDeOtro} en ${conjunto.map((e) => e.nombre).join("+")}`;
    it(nombre, () => {
      const c: CandidatoParaEnlazar = { ...candidato, vat, empresa, activo, esContactoDeOtro };
      const empresasPlan = conjunto.map((e) => ({ id: e.id, odooCompanyId: e.odoo_company_id!, nombre: e.nombre }));
      const juicio = juzgarCandidato(c, empresasPlan, cuit);
      const entrada = { candidato: c, empresas: empresasPlan, estado: new Map(), proveedor: { id: "p", cuit } };
      const sinConfirmar = planDelEnlace({ ...entrada, confirmar: false });
      const confirmado = planDelEnlace({ ...entrada, confirmar: true });

      if (juicio.tipo === "bloquea") {
        expect(sinConfirmar).toMatchObject({ tipo: "frena", requiereConfirmar: false });
        expect(confirmado.tipo).toBe("frena");
      } else if (juicio.tipo === "avisa") {
        expect(sinConfirmar).toMatchObject({ tipo: "frena", requiereConfirmar: true });
        expect(confirmado.tipo).toBe("enlaza");
      } else {
        expect(sinConfirmar.tipo).toBe("enlaza");
        expect(confirmado.tipo).toBe("enlaza");
      }
    });
  }
});
