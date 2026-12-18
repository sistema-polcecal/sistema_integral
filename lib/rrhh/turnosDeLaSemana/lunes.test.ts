import { describe, it, expect } from "vitest";
import { semanaDe } from "@/lib/core/fechas";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { empleadoPedido, lunesPedido } from "./lecturas";

const ok = (r: ReturnType<typeof lunesPedido>) => ("lunes" in r ? r.lunes : null);
const error = (r: ReturnType<typeof lunesPedido>) => ("error" in r ? r.error : null);
const okEmpleado = (r: ReturnType<typeof empleadoPedido>) => ("empleadoId" in r ? r.empleadoId : null);
const errorEmpleado = (r: ReturnType<typeof empleadoPedido>) => ("error" in r ? r.error : null);

describe("lunesPedido", () => {
  it("acepta un lunes", () => {
    expect(ok(lunesPedido("2026-12-07"))).toBe("2026-12-07");
  });

  it("rechaza un martes y dice cuál era el lunes", () => {
    // Que conteste 400 y no una grilla vacía: una semana a medio llenar se lee
    // igual que una semana que nadie cargó.
    const r = lunesPedido("2026-12-08");
    expect(ok(r)).toBeNull();
    expect(error(r)).toContain("2026-12-07");
  });

  it("rechaza un domingo", () => {
    expect(ok(lunesPedido("2026-12-13"))).toBeNull();
  });

  it("rechaza algo que no es una fecha", () => {
    expect(ok(lunesPedido("ayer"))).toBeNull();
    expect(ok(lunesPedido("2026-13-01"))).toBeNull();
    expect(ok(lunesPedido("07/12/2026"))).toBeNull();
  });

  it("sin valor devuelve el lunes de la semana de hoy", () => {
    expect(ok(lunesPedido(null))).toBe(semanaDe(hoyEnArgentina())[0]);
  });

  it("con cadena vacía también devuelve el lunes de hoy", () => {
    expect(ok(lunesPedido(""))).toBe(semanaDe(hoyEnArgentina())[0]);
  });
});

describe("empleadoPedido", () => {
  it("acepta un uuid", () => {
    const id = "3f1b2c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
    expect(okEmpleado(empleadoPedido(id))).toBe(id);
  });

  it("rechaza algo que no es un uuid, en castellano", () => {
    // Sin esto la cadena llega a PostgREST y vuelve como un 500 con
    // «invalid input syntax for type uuid», que es la clase de error crudo que
    // esta rama se propuso no dejar pasar.
    const r = empleadoPedido("abc");
    expect(okEmpleado(r)).toBeNull();
    expect(errorEmpleado(r)).toMatch(/empleado/i);
  });

  it("rechaza que no venga", () => {
    expect(okEmpleado(empleadoPedido(null))).toBeNull();
    expect(okEmpleado(empleadoPedido(""))).toBeNull();
  });
});
