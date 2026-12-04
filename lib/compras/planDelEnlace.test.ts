import { describe, it, expect } from "vitest";
import { planDelEnlace, cuitAGuardar, parDeAuditoria, contextoDeAuditoria, type EstadoDeUnaEmpresa } from "./planDelEnlace";
import { filaDeAuditoria } from "@/lib/core/auditoria";
import type { CandidatoParaEnlazar } from "./enlaceAMano";

const candidato: CandidatoParaEnlazar = {
  id: 501, nombre: "GARELLI SA", empresa: null, activo: true,
  esContactoDeOtro: false, usos: 3, vat: "20126968753",
};
const polcecal = { id: "e1", odooCompanyId: 1, nombre: "Polcecal" };
const polysan = { id: "e2", odooCompanyId: 2, nombre: "Polysan" };
const proveedor = { id: "p1", cuit: "20-12696875-3" };
const libre = (): Map<string, EstadoDeUnaEmpresa> => new Map();

describe("planDelEnlace", () => {
  it("enlaza lo libre sin avisos", () => {
    const p = planDelEnlace({ candidato, empresas: [polcecal], estado: libre(), proveedor, confirmar: false });
    expect(p).toMatchObject({ tipo: "enlaza", aEnlazar: [polcecal], salteadas: [], avisos: [] });
  });

  it("un aviso frena la primera vez y entra con confirmar", () => {
    const sinCuit = { id: "p1", cuit: null };
    const primera = planDelEnlace({ candidato, empresas: [polcecal], estado: libre(), proveedor: sinCuit, confirmar: false });
    expect(primera).toMatchObject({ tipo: "frena", status: 409, requiereConfirmar: true });
    const segunda = planDelEnlace({ candidato, empresas: [polcecal], estado: libre(), proveedor: sinCuit, confirmar: true });
    expect(segunda.tipo).toBe("enlaza");
    if (segunda.tipo === "enlaza") expect(segunda.avisos).toHaveLength(1);
  });

  it("lo que bloquea no se levanta con confirmar", () => {
    const deLaOtra = { ...candidato, empresa: 2 };
    const p = planDelEnlace({ candidato: deLaOtra, empresas: [polcecal], estado: libre(), proveedor, confirmar: true });
    expect(p).toMatchObject({ tipo: "frena", requiereConfirmar: false });
  });

  it("un partner que ya es de otro proveedor frena y nombra a quién", () => {
    const estado = new Map<string, EstadoDeUnaEmpresa>([
      ["e1", { yaEnlazadoA: null, duenioDelPartner: { proveedorId: "p9", nombre: "Garelli S.A." } }],
    ]);
    const p = planDelEnlace({ candidato, empresas: [polcecal], estado, proveedor, confirmar: true });
    expect(p.tipo).toBe("frena");
    if (p.tipo === "frena") expect(p.error).toContain("Garelli S.A.");
  });

  it("un partner que ya es de este mismo proveedor no es un duplicado", () => {
    const estado = new Map<string, EstadoDeUnaEmpresa>([
      ["e1", { yaEnlazadoA: 501, duenioDelPartner: { proveedorId: "p1", nombre: "x" } }],
    ]);
    const p = planDelEnlace({ candidato, empresas: [polcecal], estado, proveedor, confirmar: false });
    expect(p.tipo).toBe("frena");
    if (p.tipo === "frena") expect(p.error).toContain("mismo");
  });

  it("no pisa un enlace que el proveedor ya tiene en esa empresa", () => {
    const estado = new Map<string, EstadoDeUnaEmpresa>([["e1", { yaEnlazadoA: 77, duenioDelPartner: null }]]);
    const p = planDelEnlace({ candidato, empresas: [polcecal], estado, proveedor, confirmar: true });
    expect(p.tipo).toBe("frena");
    if (p.tipo === "frena") expect(p.error).toContain("desenlazalo");
  });

  it("con dos empresas enlaza la que se puede e informa la otra", () => {
    const estado = new Map<string, EstadoDeUnaEmpresa>([["e2", { yaEnlazadoA: 77, duenioDelPartner: null }]]);
    const p = planDelEnlace({ candidato, empresas: [polcecal, polysan], estado, proveedor, confirmar: false });
    expect(p.tipo).toBe("enlaza");
    if (p.tipo === "enlaza") {
      expect(p.aEnlazar).toEqual([polcecal]);
      expect(p.salteadas).toHaveLength(1);
      expect(p.salteadas[0].empresa).toBe("Polysan");
    }
  });
});

describe("cuitAGuardar", () => {
  it("copia cuando no hay nada escrito", () => {
    expect(cuitAGuardar({ copiar: true, cuit: "20126968753" }, null).cuit).toBe("20126968753");
    expect(cuitAGuardar({ copiar: true, cuit: "20126968753" }, "  ").cuit).toBe("20126968753");
  });
  it("no pisa uno mal cargado: sólo un null o vacío se completa", () => {
    expect(cuitAGuardar({ copiar: true, cuit: "20126968753" }, "20-1269687").cuit).toBeNull();
  });
  it("avisa cuando el CUIT ya es de otro proveedor, y no cuando simplemente ya hay uno", () => {
    expect(cuitAGuardar({ copiar: false, motivo: "ya es de otro", deQuien: "ACME" }, null).aviso).toContain("ACME");
    expect(cuitAGuardar({ copiar: false, motivo: "ya tiene" }, "x").aviso).toBeNull();
  });
});

describe("la auditoría del enlace", () => {
  it("un alta lleva el par con anterior null, y es válida para `corregir`", () => {
    const par = parDeAuditoria(null, 501);
    expect(par).toEqual({ valorAnterior: null, valorNuevo: "501" });
    const r = filaDeAuditoria({
      modulo: "compras", entidad: "proveedores_odoo", entidadId: "p1", accion: "corregir",
      usuario: { id: "u", nombre: "Ana" }, ...par,
      contexto: contextoDeAuditoria({
        proveedor: "Garelli", empresa: "Polcecal",
        partnerEnOdoo: { id: 501, nombre: "GARELLI SA", vat: "20126968753" }, cuitCoincidia: true,
      }),
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.fila.contexto).toMatchObject({ partnerEnOdoo: { id: 501 } });
  });
  it("un desenlace invierte el par", () => {
    expect(parDeAuditoria(501, null)).toEqual({ valorAnterior: "501", valorNuevo: null });
  });
  it("los avisos confirmados quedan en el contexto sólo si los hubo", () => {
    const base = { proveedor: "a", empresa: "b", partnerEnOdoo: null, cuitCoincidia: null };
    expect(contextoDeAuditoria(base)).not.toHaveProperty("avisosConfirmados");
    expect(contextoDeAuditoria({ ...base, avisosConfirmados: ["x"] })).toHaveProperty("avisosConfirmados");
  });
});
