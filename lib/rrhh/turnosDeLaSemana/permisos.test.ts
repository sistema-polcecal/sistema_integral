import { describe, it, expect } from "vitest";
import type { Modulo, NivelAcceso, Rol, UsuarioModulo } from "@/lib/core/types";
import { puedeCargarLosTurnos, puedeVerLosTurnos, veElMotivoDeLaAusencia } from "./permisos";

let n = 0;
function grant(modulo: Modulo, nivel: NivelAcceso): UsuarioModulo {
  return { id: `g${++n}`, usuario_id: "u1", modulo, nivel, secciones: null };
}

const ENCARGADO: Rol = "encargado";
const OPERARIO: Rol = "operario";
const ADMIN_SISTEMA: Rol = "admin_sistema";

describe("puedeVerLosTurnos", () => {
  it("deja entrar con cualquier nivel de rrhh", () => {
    expect(puedeVerLosTurnos(ENCARGADO, [grant("rrhh", "lectura")])).toBe(true);
  });

  it("deja entrar con cualquier nivel de produccion", () => {
    expect(puedeVerLosTurnos(ENCARGADO, [grant("produccion", "lectura")])).toBe(true);
  });

  it("no deja entrar sin ninguno de los dos", () => {
    expect(puedeVerLosTurnos(ENCARGADO, [grant("compras", "admin")])).toBe(false);
  });

  it("no deja entrar sin ningún permiso", () => {
    expect(puedeVerLosTurnos(OPERARIO, [])).toBe(false);
  });

  it("deja entrar a admin_sistema sin ningún grant", () => {
    expect(puedeVerLosTurnos(ADMIN_SISTEMA, [])).toBe(true);
  });

  it("un permiso de Producción limitado a secciones no entra", () => {
    const limitado = { ...grant("produccion", "lectura"), secciones: ["dia"] };
    expect(puedeVerLosTurnos(ENCARGADO, [limitado])).toBe(false);
  });
});

describe("puedeCargarLosTurnos", () => {
  // El caso que importa: hoy hay dos personas reales con `rrhh = lectura` y
  // ninguna con `rrhh = edicion`.
  it("no alcanza lectura en rrhh", () => {
    expect(puedeCargarLosTurnos(ENCARGADO, [grant("rrhh", "lectura")])).toBe(false);
  });

  it("no alcanza lectura en produccion", () => {
    expect(puedeCargarLosTurnos(ENCARGADO, [grant("produccion", "lectura")])).toBe(false);
  });

  it("acepta edicion en produccion", () => {
    expect(puedeCargarLosTurnos(ENCARGADO, [grant("produccion", "edicion")])).toBe(true);
  });

  it("acepta admin en rrhh", () => {
    expect(puedeCargarLosTurnos(ENCARGADO, [grant("rrhh", "admin")])).toBe(true);
  });

  it("acepta edicion en uno aunque el otro sea lectura", () => {
    expect(
      puedeCargarLosTurnos(ENCARGADO, [grant("rrhh", "lectura"), grant("produccion", "edicion")])
    ).toBe(true);
  });

  it("deja cargar a admin_sistema sin ningún grant", () => {
    expect(puedeCargarLosTurnos(ADMIN_SISTEMA, [])).toBe(true);
  });
});

describe("veElMotivoDeLaAusencia", () => {
  it("con permiso de rrhh, aunque sea lectura, sí", () => {
    expect(veElMotivoDeLaAusencia(ENCARGADO, [grant("rrhh", "lectura")])).toBe(true);
  });

  it("con permiso de produccion, aunque sea admin del módulo, no", () => {
    expect(veElMotivoDeLaAusencia(ENCARGADO, [grant("produccion", "admin")])).toBe(false);
  });

  it("quien puede cargar por Producción igual no ve el motivo", () => {
    const grants = [grant("produccion", "edicion")];
    expect(puedeCargarLosTurnos(ENCARGADO, grants)).toBe(true);
    expect(veElMotivoDeLaAusencia(ENCARGADO, grants)).toBe(false);
  });

  it("admin_sistema lo ve", () => {
    expect(veElMotivoDeLaAusencia(ADMIN_SISTEMA, [])).toBe(true);
  });
});
