import { describe, it, expect } from "vitest";
import type { EquipoTallerVial } from "./consultas";
import type { EstadoDeServicePorTier } from "./service";
import type { CargaDB, EstadoDiarioDB, ReparacionDB, ServiceDB } from "./types";
import {
  cargasParaElLimitado, equiposDeEsasFilas, equiposDeLasCargas, equiposSinEstado, estadoDeServiceParaElLimitado,
  estadoSinAutor, estadosDeEsosEquipos, filasConEquipo, reparacionSinAutor, repuestosParaElLimitado, serviceSinAutor,
} from "./recortes";

/** Lo que no le viaja al navegador de un permiso limitado a secciones. Lo que llega es el JSON. */

const EQUIPOS: EquipoTallerVial[] = [
  { id: "e1", code: "EM1", name: "Pala", status: "SECRETO" },
  { id: "e2", code: "EM2", name: "Camión", status: "SECRETO" },
];

const CARGA: CargaDB & { trabajado: number | null; consumoPorUnidad: number | null } = {
  id: "c1", equipo_id: "e1", equipo_raw: "EM1 pala", fecha: "2026-12-03", litros: 100, lectura: 500,
  observaciones: "se ve", sheets_pendiente: "Google dijo que no",
  cargado_por: "SECRETO", cargado_en: "SECRETO", actualizado_por: "SECRETO", actualizado_en: "SECRETO",
  trabajado: 10, consumoPorUnidad: 10,
};

const sinSecretos = (v: unknown) => expect(JSON.stringify(v)).not.toContain("SECRETO");

describe("recortes para el limitado", () => {
  it("de la carga queda lo que la tabla muestra, sin quién la cargó", () => {
    const [c] = cargasParaElLimitado([CARGA], EQUIPOS);
    sinSecretos(c);
    expect(c).toEqual({
      id: "c1", equipo_id: "e1", equipo_raw: "EM1 pala", fecha: "2026-12-03", litros: 100, lectura: 500,
      observaciones: "se ve", sheets_pendiente: "Google dijo que no", trabajado: 10, consumoPorUnidad: 10,
    });
  });

  it("lo trabajado de un equipo que la pantalla no reconoce sale en —, así que no viaja", () => {
    const [c] = cargasParaElLimitado([{ ...CARGA, equipo_id: "de-baja" }], EQUIPOS);
    expect(c).toMatchObject({ trabajado: null, consumoPorUnidad: null, litros: 100 });
  });

  it("de los equipos se va el estado, y en Cargas también los demás y el nombre", () => {
    sinSecretos(equiposSinEstado(EQUIPOS));
    expect(equiposSinEstado(EQUIPOS).map((e) => e.name)).toEqual(["Pala", "Camión"]);
    expect(equiposDeEsasFilas(EQUIPOS, ["e2", null])).toEqual([{ id: "e2", code: "EM2", name: "Camión", status: "" }]);
    expect(equiposDeLasCargas(EQUIPOS, [CARGA])).toEqual([{ id: "e1", code: "EM1", name: "", status: "" }]);
  });

  it("el último estado de un equipo que no está en la tabla no viaja", () => {
    expect(estadosDeEsosEquipos({ e1: "OPERATIVO", deBaja: "SECRETO" }, EQUIPOS)).toEqual({ e1: "OPERATIVO" });
  });

  it("de estados, services y reparaciones se va quién lo cargó", () => {
    const estado: EstadoDiarioDB = {
      id: "s", equipo_id: "e1", fecha: "2026-12-01", estado: "OPERATIVO", observaciones: "o",
      cargado_por: "SECRETO", sheets_pendiente: "p",
    };
    const service: ServiceDB = {
      id: "s", equipo_id: "e1", tier: 250, fecha: "2026-12-01", horometro: 5, observaciones: "o",
      cargado_por: "SECRETO", cargado_en: "SECRETO",
    };
    const reparacion: ReparacionDB = {
      id: "r", equipo_id: "e1", tipo: "Revisión", fecha: "2026-12-01", descripcion: "d", horas: 1, horometro: 2,
      observaciones: "o", cargado_por: "SECRETO", cargado_en: "SECRETO",
    };
    expect(estadoSinAutor(estado)).toEqual({ ...estado, cargado_por: null });
    expect(serviceSinAutor(service)).toEqual({ ...service, cargado_por: null, cargado_en: "" });
    expect(reparacionSinAutor(reparacion)).toEqual({ ...reparacion, cargado_por: null, cargado_en: "" });
    // No toca el original.
    expect(service.cargado_por).toBe("SECRETO");
  });

  it("del service de un equipo se van su estado y el horómetro del último, que la tarjeta no muestra", () => {
    const esc: EstadoDeServicePorTier & { fechaEstimada: string | null } = {
      tier: 250, ultimoHorometro: 1000, ultimaFecha: "2026-12-01", proximoVencimiento: 1250,
      horasFaltantes: 20, lectura: "PROXIMO", fechaEstimada: "2027-01-02",
    };
    const recortado = estadoDeServiceParaElLimitado({ equipo: EQUIPOS[0], horometroActual: 1230, escalones: [esc] });
    sinSecretos(recortado);
    expect(recortado).toEqual({
      equipo: { ...EQUIPOS[0], status: "" }, horometroActual: 1230, escalones: [{ ...esc, ultimoHorometro: null }],
    });
  });

  it("del informe se van las filas de un equipo que la pantalla saltea", () => {
    const filas = [{ equipoId: "e1", cargas: 1 }, { equipoId: "de-baja", cargas: 2 }];
    expect(filasConEquipo(filas, EQUIPOS)).toEqual([filas[0]]);
  });

  it("del repuesto, el renglón; el artículo que no se pudo leer sale en texto vacío", () => {
    const reservas = [
      { id: "x1", articulo_id: "a1", cantidad: 2, estado: "reservado" as const },
      { id: "x2", articulo_id: "a2", cantidad: 1, estado: "confirmado" as const },
    ];
    expect(repuestosParaElLimitado(reservas, [{ id: "a1", codigo: "F-1", descripcion: "Filtro" }])).toEqual([
      { id: "x1", cantidad: 2, estado: "reservado", articulo_codigo: "F-1", articulo_descripcion: "Filtro" },
      { id: "x2", cantidad: 1, estado: "confirmado", articulo_codigo: "", articulo_descripcion: "" },
    ]);
  });
});
