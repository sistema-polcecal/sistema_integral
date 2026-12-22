import { describe, expect, it } from "vitest";
import { aQuienAvisarDeLaAsignacion, correoDeAsignacion } from "./avisoDeAsignacion";

describe("aQuienAvisarDeLaAsignacion", () => {
  it("avisa al responsable nuevo", () => {
    expect(aQuienAvisarDeLaAsignacion({ responsableId: "ana", quienAsignaId: "beto" })).toBe("ana");
  });
  it("avisa al que entra cuando la tarjeta cambia de manos", () => {
    expect(aQuienAvisarDeLaAsignacion({
      responsableId: "ana", quienAsignaId: "beto", responsableAnterior: "caro",
    })).toBe("ana");
  });
  it("no avisa a quien se la asignó a sí mismo", () => {
    expect(aQuienAvisarDeLaAsignacion({ responsableId: "ana", quienAsignaId: "ana" })).toBeNull();
  });
  it("no avisa si el responsable no cambió", () => {
    expect(aQuienAvisarDeLaAsignacion({
      responsableId: "ana", quienAsignaId: "beto", responsableAnterior: "ana",
    })).toBeNull();
  });
  it("no avisa si la tarjeta quedó sin responsable", () => {
    expect(aQuienAvisarDeLaAsignacion({ responsableId: null, quienAsignaId: "beto" })).toBeNull();
    expect(aQuienAvisarDeLaAsignacion({
      responsableId: null, quienAsignaId: "beto", responsableAnterior: "ana",
    })).toBeNull();
  });
});

describe("correoDeAsignacion", () => {
  const url = "https://sdg.ejemplo/agenda/tareas?tarea=12";
  const correo = (tarea: { titulo?: string; vence?: string | null } = {}) =>
    correoDeAsignacion({
      tarea: { numero: 12, titulo: "Pintar la baranda", vence: "2027-01-05", ...tarea },
      quienAsignaNombre: "Beto Sosa",
      url,
    });

  it("nombra la tarea por su número y dice para cuándo", () => {
    const { asunto, cuerpo } = correo();
    expect(asunto).toContain("N° 12");
    expect(cuerpo).toContain("Pintar la baranda");
    expect(cuerpo).toContain("Beto Sosa");
    expect(cuerpo).toContain("05/01/2027");
    expect(cuerpo).toContain(url);
  });
  it("una sin fecha no inventa una", () => {
    const { asunto, cuerpo } = correo({ vence: null });
    expect(`${asunto}\n${cuerpo}`).not.toMatch(/vence/i);
    expect(cuerpo).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });
  // El título lo tipea una persona y el asunto es una cabecera.
  it("un título con saltos de línea no parte el asunto", () => {
    expect(correo({ titulo: "Pintar\r\nla baranda" }).asunto).not.toMatch(/[\r\n]/);
  });
});
