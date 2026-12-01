import { describe, it, expect } from "vitest";
import type { AusenciaCruda, FrancoCrudo } from "@/lib/mantenimiento/disponibilidad";
import type { TurnoDelTaller } from "./taller";
import {
  armarLaSemana,
  contarCargados,
  type EmpleadoCrudo,
  type FilaDeTurno,
  type VacacionCruda,
} from "./armar";

const LUNES = "2026-12-07"; // lunes; la semana va hasta el domingo 13

function empleado(over: Partial<EmpleadoCrudo> = {}): EmpleadoCrudo {
  return {
    id: "e1", nombre: "MARIO", apellido: "CEJAS", legajo: "PC_002",
    activo: true, sector_id: "s-cal", sector_nombre: "Producción - Fábrica de Cal",
    ...over,
  };
}

const vacio = {
  cargadas: [] as FilaDeTurno[],
  taller: [] as TurnoDelTaller[],
  ausencias: [] as AusenciaCruda[],
  vacaciones: [] as VacacionCruda[],
  francos: [] as FrancoCrudo[],
};

const armar = (over: Partial<Parameters<typeof armarLaSemana>[0]> = {}) =>
  armarLaSemana({ lunes: LUNES, empleados: [empleado()], ...vacio, ...over });

const diasMarcados = (r: { noViene: { dia: string }[] }) => r.noViene.map((n) => n.dia);

describe("armarLaSemana", () => {
  it("un empleado sin fila cargada sale igual, con jornadaId null", () => {
    const [renglon] = armar();
    expect(renglon.empleadoId).toBe("e1");
    expect(renglon.jornadaId).toBeNull();
    expect(renglon.bloqueado).toBe(false);
  });

  it("un empleado con fila cargada trae su jornada, su puesto y sus notas", () => {
    const [renglon] = armar({
      cargadas: [{ empleado_id: "e1", jornada_id: "j1", sector_id: "s-filler", observaciones: "cubre a Pérez" }],
    });
    expect(renglon.jornadaId).toBe("j1");
    expect(renglon.sectorId).toBe("s-filler");
    expect(renglon.observaciones).toBe("cubre a Pérez");
  });

  it("ordena por sector de la ficha y después por apellido", () => {
    const renglones = armar({
      empleados: [
        empleado({ id: "c", apellido: "ZARATE", sector_nombre: "Cantera" }),
        empleado({ id: "a", apellido: "BECKER", sector_nombre: "Cantera" }),
        empleado({ id: "b", apellido: "ALVAREZ", sector_nombre: "Taller" }),
      ],
    });
    expect(renglones.map((r) => r.empleadoId)).toEqual(["a", "c", "b"]);
  });

  it("un empleado del taller sale bloqueado con su turno calculado", () => {
    const [renglon] = armar({ taller: [{ empleadoId: "e1", turno: "4-12", etiqueta: "Turno Mañana" }] });
    expect(renglon.bloqueado).toBe(true);
    expect(renglon.turnoDelTaller).toBe("Turno Mañana");
  });

  it("si además tiene una fila cargada a mano, gana el taller y sigue bloqueado", () => {
    const [renglon] = armar({
      taller: [{ empleadoId: "e1", turno: "4-12", etiqueta: "Turno Mañana" }],
      cargadas: [{ empleado_id: "e1", jornada_id: "j-noche", sector_id: null, observaciones: null }],
    });
    expect(renglon.bloqueado).toBe(true);
    expect(renglon.jornadaId).toBeNull();
    expect(renglon.turnoDelTaller).toBe("Turno Mañana");
  });

  it("y además se dice: la fila pisada se marca", () => {
    // La mitad que faltaba. Descartar la fila en silencio la deja escondida
    // hasta el día que la persona sale del padrón del taller, y ahí reaparece
    // como su turno meses después sin que nadie la haya cargado.
    const [renglon] = armar({
      taller: [{ empleadoId: "e1", turno: "4-12", etiqueta: "Turno Mañana" }],
      cargadas: [{ empleado_id: "e1", jornada_id: "j-noche", sector_id: null, observaciones: null }],
    });
    expect(renglon.pisadoPorElTaller).toBe(true);
  });

  it("un bloqueado sin fila cargada no está pisado", () => {
    const [renglon] = armar({ taller: [{ empleadoId: "e1", turno: "4-12", etiqueta: "Turno Mañana" }] });
    expect(renglon.pisadoPorElTaller).toBe(false);
  });

  it("lleva el id del sector de la ficha, no sólo su nombre", () => {
    // El filtro por puesto lo necesita: `sectorId` es el puesto cargado y es
    // null justo en los renglones que faltan cargar.
    const [renglon] = armar();
    expect(renglon.sectorDeLaFichaId).toBe("s-cal");
  });

  it("un empleado inactivo no aparece", () => {
    const renglones = armar({ empleados: [empleado({ activo: false })] });
    expect(renglones).toHaveLength(0);
  });

  it("un empleado inactivo con fila cargada esa semana sí aparece", () => {
    const renglones = armar({
      empleados: [empleado({ activo: false })],
      cargadas: [{ empleado_id: "e1", jornada_id: "j1", sector_id: null, observaciones: null }],
    });
    expect(renglones).toHaveLength(1);
    expect(renglones[0].jornadaId).toBe("j1");
  });

  it("una ausencia marca sus días con el motivo", () => {
    const [renglon] = armar({
      ausencias: [{ empleado_id: "e1", fecha_desde: "2026-12-08", fecha_hasta: "2026-12-09", tipo: "ENFERMEDAD_ACCIDENTE_INCULPABLE" }],
    });
    expect(diasMarcados(renglon)).toEqual(["2026-12-08", "2026-12-09"]);
    expect(renglon.noViene[0].motivo).toBe("ENFERMEDAD_ACCIDENTE_INCULPABLE");
  });

  it("una ausencia que empieza antes del lunes marca sólo los días de la semana", () => {
    const [renglon] = armar({
      ausencias: [{ empleado_id: "e1", fecha_desde: "2026-11-24", fecha_hasta: "2026-12-08", tipo: "LICENCIA_ART" }],
    });
    expect(diasMarcados(renglon)).toEqual(["2026-12-07", "2026-12-08"]);
  });

  it("una vacación sin ausencia marca los días igual", () => {
    // Los períodos huérfanos: se cargaron por la puerta que no creaba la
    // ausencia. Al 30/11/2026 son 23 de 44, y tres estaban en curso ese día.
    const [renglon] = armar({
      vacaciones: [{ empleado_id: "e1", fecha_desde: "2026-12-07", fecha_hasta: "2026-12-20" }],
    });
    expect(diasMarcados(renglon)).toEqual([
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10",
      "2026-12-11", "2026-12-12", "2026-12-13",
    ]);
    expect(renglon.noViene[0].motivo).toBe("VACACIONES");
  });

  it("una TARDANZA no marca ningún día", () => {
    const [renglon] = armar({
      ausencias: [{ empleado_id: "e1", fecha_desde: "2026-12-08", fecha_hasta: "2026-12-08", tipo: "TARDANZA" }],
    });
    expect(renglon.noViene).toEqual([]);
  });

  it("un franco con fecha_descanso dentro de la semana marca ese día", () => {
    const [renglon] = armar({
      francos: [{ empleado_id: "e1", estado: "TOMADO", fecha_descanso: "2026-12-10" }],
    });
    expect(diasMarcados(renglon)).toEqual(["2026-12-10"]);
    expect(renglon.noViene[0].motivo).toBe("FRANCO");
  });

  it("un franco sin fecha_descanso no marca nada", () => {
    // Los 56 viejos: su día real nunca se registró.
    const [renglon] = armar({
      francos: [{ empleado_id: "e1", estado: "TOMADO", fecha_descanso: null }],
    });
    expect(renglon.noViene).toEqual([]);
  });

  it("un franco PENDIENTE no marca nada", () => {
    const [renglon] = armar({
      francos: [{ empleado_id: "e1", estado: "PENDIENTE", fecha_descanso: "2026-12-10" }],
    });
    expect(renglon.noViene).toEqual([]);
  });

  it("un día con ausencia y franco a la vez se marca una sola vez", () => {
    const [renglon] = armar({
      ausencias: [{ empleado_id: "e1", fecha_desde: "2026-12-10", fecha_hasta: "2026-12-10", tipo: "SUSPENSION" }],
      francos: [{ empleado_id: "e1", estado: "TOMADO", fecha_descanso: "2026-12-10" }],
    });
    expect(diasMarcados(renglon)).toEqual(["2026-12-10"]);
  });

  it("tira si lunes no es lunes", () => {
    expect(() => armarLaSemana({ lunes: "2026-12-08", empleados: [empleado()], ...vacio })).toThrow();
  });
});

describe("contarCargados", () => {
  const renglon = (over: { empleadoId: string; jornadaId?: string | null; bloqueado?: boolean }) => ({
    empleadoId: over.empleadoId, nombre: "X", legajo: null,
    sectorDeLaFicha: null, sectorDeLaFichaId: null,
    jornadaId: over.jornadaId ?? null, turnoDelTaller: null,
    bloqueado: over.bloqueado ?? false, pisadoPorElTaller: false,
    sectorId: null, observaciones: null,
    noViene: [],
  });

  it("cuenta como cargado al que tiene jornadaId", () => {
    expect(contarCargados([renglon({ empleadoId: "a", jornadaId: "j1" }), renglon({ empleadoId: "b" })]))
      .toEqual({ cargados: 1, total: 2 });
  });

  it("no cuenta los bloqueados del taller en el denominador", () => {
    const filas = [
      renglon({ empleadoId: "a", jornadaId: "j1" }),
      renglon({ empleadoId: "t", bloqueado: true }),
    ];
    expect(contarCargados(filas)).toEqual({ cargados: 1, total: 1 });
  });
});
