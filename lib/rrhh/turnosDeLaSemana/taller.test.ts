import { describe, it, expect } from "vitest";
import type { PersonaDelTaller } from "@/lib/mantenimiento/disponibilidad";
import type { FilaDeReferencia } from "@/lib/mantenimiento/referenciaDelTaller";
import {
  jornadaDelTurnoDelTaller,
  turnosDelTaller,
  type JornadaCruda,
} from "./taller";

const MECANICO_A: PersonaDelTaller = {
  empleadoId: "mec-a", oficio: "mecanico", grupo: "A", desde: "2026-01-01", hasta: null,
};
const MECANICO_B: PersonaDelTaller = {
  empleadoId: "mec-b", oficio: "mecanico", grupo: "B", desde: "2026-01-01", hasta: null,
};
const ELECTRICISTA_1: PersonaDelTaller = {
  empleadoId: "ele-1", oficio: "electricista", grupo: null, desde: "2026-01-01", hasta: null,
};
const ELECTRICISTA_SUELTO: PersonaDelTaller = {
  empleadoId: "ele-x", oficio: "electricista", grupo: null, desde: "2026-01-01", hasta: null,
};

const REFERENCIA: FilaDeReferencia = {
  lunes: "2026-11-09",
  grupo_en_4a12: "A",
  electricista_4a12_id: "ele-1",
  electricista_8a16_id: "ele-2",
  electricista_12a20_id: "ele-3",
};

const JORNADAS: JornadaCruda[] = [
  { id: "j-manana", nombre: "Turno Mañana", hora_inicio: "04:00", hora_fin: "12:00" },
  { id: "j-oficina", nombre: "Oficina", hora_inicio: "08:00", hora_fin: "16:00" },
  { id: "j-pasantes", nombre: "Pasantes", hora_inicio: "08:00", hora_fin: "12:00" },
  { id: "j-tarde", nombre: "Turno Tarde", hora_inicio: "12:00", hora_fin: "20:00" },
  { id: "j-noche", nombre: "Turno Noche", hora_inicio: "20:00", hora_fin: "04:00" },
];

const turnoDe = (filas: { empleadoId: string; turno: string | null }[], id: string) =>
  filas.find((f) => f.empleadoId === id)?.turno ?? null;

describe("turnosDelTaller", () => {
  it("le da a cada persona el turno de su ciclo esa semana", () => {
    // En la semana de la referencia el grupo A está en 4-12 y el B en 12-20.
    const filas = turnosDelTaller([MECANICO_A, MECANICO_B], [REFERENCIA], "2026-11-09", JORNADAS);
    expect(turnoDe(filas, "mec-a")).toBe("4-12");
    expect(turnoDe(filas, "mec-b")).toBe("12-20");
  });

  it("una semana después los grupos se dieron vuelta", () => {
    const filas = turnosDelTaller([MECANICO_A, MECANICO_B], [REFERENCIA], "2026-11-16", JORNADAS);
    expect(turnoDe(filas, "mec-a")).toBe("12-20");
    expect(turnoDe(filas, "mec-b")).toBe("4-12");
  });

  it("deja fuera a quien ya no está vigente esa semana", () => {
    const sePropio = { ...MECANICO_A, hasta: "2026-11-06" }; // el viernes anterior
    const filas = turnosDelTaller([sePropio, MECANICO_B], [REFERENCIA], "2026-11-09", JORNADAS);
    expect(filas.map((f) => f.empleadoId)).toEqual(["mec-b"]);
  });

  it("incluye a quien empieza justo ese lunes", () => {
    const reciente = { ...MECANICO_A, desde: "2026-11-09" };
    const filas = turnosDelTaller([reciente], [REFERENCIA], "2026-11-09", JORNADAS);
    expect(filas.map((f) => f.empleadoId)).toEqual(["mec-a"]);
  });

  it("sin ninguna referencia devuelve a todos con turno null", () => {
    const filas = turnosDelTaller([MECANICO_A, ELECTRICISTA_1], [], "2026-11-09", JORNADAS);
    expect(filas).toHaveLength(2);
    expect(filas.every((f) => f.turno === null && f.etiqueta === null)).toBe(true);
  });

  it("un electricista que no es ninguno de los tres queda con turno null", () => {
    const filas = turnosDelTaller([ELECTRICISTA_SUELTO], [REFERENCIA], "2026-11-09", JORNADAS);
    expect(turnoDe(filas, "ele-x")).toBeNull();
  });

  it("la etiqueta es el nombre de la jornada que coincide en horas", () => {
    const filas = turnosDelTaller([MECANICO_A], [REFERENCIA], "2026-11-09", JORNADAS);
    expect(filas[0].etiqueta).toBe("Turno Mañana");
  });

  it("sin jornada que cruce, la etiqueta queda con el turno crudo", () => {
    const filas = turnosDelTaller([MECANICO_A], [REFERENCIA], "2026-11-09", []);
    expect(filas[0].turno).toBe("4-12");
    expect(filas[0].etiqueta).toBe("4-12");
  });
});

describe("jornadaDelTurnoDelTaller", () => {
  it("cruza 4-12 con la jornada de 04:00 a 12:00, no por nombre", () => {
    expect(jornadaDelTurnoDelTaller("4-12", JORNADAS)?.id).toBe("j-manana");
  });

  it("distingue 08:00-16:00 de 08:00-12:00", () => {
    // Las dos arrancan a las 8: si cruzara sólo por la hora de inicio, Oficina
    // y Pasantes serían la misma.
    expect(jornadaDelTurnoDelTaller("8-16", JORNADAS)?.id).toBe("j-oficina");
  });

  it("cruza 12-20 con Turno Tarde", () => {
    expect(jornadaDelTurnoDelTaller("12-20", JORNADAS)?.id).toBe("j-tarde");
  });

  it("devuelve null si no hay ninguna jornada con esas horas", () => {
    const sinManana = JORNADAS.filter((j) => j.id !== "j-manana");
    expect(jornadaDelTurnoDelTaller("4-12", sinManana)).toBeNull();
  });
});
