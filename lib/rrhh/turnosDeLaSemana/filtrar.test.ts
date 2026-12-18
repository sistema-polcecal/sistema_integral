import { describe, it, expect } from "vitest";
import { filtrarRenglones } from "./filtrar";
import type { RenglonParaElCliente } from "./proyeccion";

const renglon = (over: Partial<RenglonParaElCliente> = {}): RenglonParaElCliente => ({
  empleadoId: "e1",
  nombre: "CEJAS, MARIO",
  legajo: "PC_002",
  sectorDeLaFicha: "Producción - Fábrica de Cal",
  sectorDeLaFichaId: "s-cal",
  jornadaId: null,
  turnoDelTaller: null,
  bloqueado: false,
  pisadoPorElTaller: false,
  sectorId: null,
  observaciones: null,
  noViene: [],
  ...over,
});

const sinFiltros = { puesto: "", turno: "", texto: "", soloLosQueFaltan: false };
const ids = (r: RenglonParaElCliente[]) => r.map((x) => x.empleadoId);

describe("filtrarRenglones", () => {
  it("sin filtros devuelve todo", () => {
    const todos = [renglon(), renglon({ empleadoId: "e2" })];
    expect(ids(filtrarRenglones(todos, sinFiltros))).toEqual(["e1", "e2"]);
  });

  it("el filtro de puesto alcanza al que todavía no tiene turno cargado", () => {
    // El caso que importa y que el filtro no hacía: `sectorId` es el puesto
    // **cargado**, y es null justo en los renglones que faltan. Filtrando por
    // ahí, el contador decía siempre «N de N» y «sólo los que faltan» quedaba
    // vacío, que es lo contrario de lo que el spec pide.
    const todos = [
      renglon({ empleadoId: "cargado", sectorId: "s-cal", jornadaId: "j1" }),
      renglon({ empleadoId: "falta", sectorId: null }),
      renglon({ empleadoId: "otro-sector", sectorDeLaFichaId: "s-taller", sectorId: null }),
    ];
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, puesto: "s-cal" }))).toEqual(["cargado", "falta"]);
  });

  it("el puesto cargado le gana al de la ficha", () => {
    const todos = [renglon({ empleadoId: "mudado", sectorDeLaFichaId: "s-cal", sectorId: "s-filler" })];
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, puesto: "s-filler" }))).toEqual(["mudado"]);
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, puesto: "s-cal" }))).toEqual([]);
  });

  it("filtra por turno cargado", () => {
    const todos = [renglon({ empleadoId: "a", jornadaId: "j1" }), renglon({ empleadoId: "b", jornadaId: "j2" })];
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, turno: "j1" }))).toEqual(["a"]);
  });

  it("«sólo los que faltan» saca a los cargados y a los del taller", () => {
    const todos = [
      renglon({ empleadoId: "cargado", jornadaId: "j1" }),
      renglon({ empleadoId: "falta" }),
      renglon({ empleadoId: "taller", bloqueado: true }),
    ];
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, soloLosQueFaltan: true }))).toEqual(["falta"]);
  });

  it("el texto busca por nombre, legajo y sector de la ficha, sin importar mayúsculas", () => {
    const todos = [renglon({ empleadoId: "a" }), renglon({ empleadoId: "b", nombre: "ALVAREZ, ANA", legajo: "PC_009", sectorDeLaFicha: "Taller" })];
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, texto: "cejas" }))).toEqual(["a"]);
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, texto: "pc_009" }))).toEqual(["b"]);
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, texto: "taller" }))).toEqual(["b"]);
  });

  it("los filtros se suman", () => {
    const todos = [
      renglon({ empleadoId: "a", sectorDeLaFichaId: "s-cal", jornadaId: "j1" }),
      renglon({ empleadoId: "b", sectorDeLaFichaId: "s-cal" }),
      renglon({ empleadoId: "c", sectorDeLaFichaId: "s-taller" }),
    ];
    expect(ids(filtrarRenglones(todos, { ...sinFiltros, puesto: "s-cal", soloLosQueFaltan: true }))).toEqual(["b"]);
  });
});
