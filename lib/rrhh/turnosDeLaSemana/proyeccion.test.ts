import { describe, it, expect } from "vitest";
import type { RenglonDeLaSemana } from "./armar";
import { proyectarLaSemana } from "./proyeccion";

// Los motivos salen de acá y no de una lista escrita a mano: un valor nuevo
// del enum de `tipo_ausencia` queda cubierto solo.
const MOTIVOS = ["ENFERMEDAD_ACCIDENTE_INCULPABLE", "LICENCIA_ART", "SUSPENSION", "VACACIONES", "FRANCO"];

const RENGLONES: RenglonDeLaSemana[] = MOTIVOS.map((motivo, i) => ({
  empleadoId: `e${i}`,
  nombre: `APELLIDO${i}, NOMBRE`,
  legajo: `PC_00${i}`,
  sectorDeLaFicha: "Producción - Fábrica de Cal",
  sectorDeLaFichaId: "s-cal",
  jornadaId: i % 2 === 0 ? "j-manana" : null,
  turnoDelTaller: null,
  bloqueado: false,
  pisadoPorElTaller: false,
  sectorId: "s-filler",
  observaciones: null,
  noViene: [{ dia: "2026-12-08", motivo }],
}));

describe("proyectarLaSemana", () => {
  it("con veElMotivo deja pasar el motivo", () => {
    const [primero] = proyectarLaSemana(RENGLONES, { veElMotivo: true });
    expect(primero.noViene[0].motivo).toBe("ENFERMEDAD_ACCIDENTE_INCULPABLE");
  });

  it("sin veElMotivo deja el día y pone el motivo en null", () => {
    const [primero] = proyectarLaSemana(RENGLONES, { veElMotivo: false });
    expect(primero.noViene).toEqual([{ dia: "2026-12-08", motivo: null }]);
  });

  it("ningún motivo de la entrada aparece en el JSON serializado", () => {
    // Se pregunta sobre el JSON y no sobre el objeto: es lo único que llega
    // del otro lado del cable.
    const json = JSON.stringify(proyectarLaSemana(RENGLONES, { veElMotivo: false }));
    for (const motivo of MOTIVOS) expect(json).not.toContain(motivo);
  });

  it("todo lo demás del renglón sí viaja", () => {
    const [primero] = proyectarLaSemana(RENGLONES, { veElMotivo: false });
    expect(primero).toMatchObject({
      empleadoId: "e0", nombre: "APELLIDO0, NOMBRE", legajo: "PC_000",
      sectorDeLaFicha: "Producción - Fábrica de Cal",
      jornadaId: "j-manana", turnoDelTaller: null, bloqueado: false,
      sectorId: "s-filler", observaciones: null,
    });
  });

  it("no arrastra campos que no estén en RenglonParaElCliente", () => {
    // Un campo nuevo y sensible agregado a `armar.ts` no se filtra solo: esta
    // proyección se arma campo por campo, no con un spread.
    const conDeMas = [{ ...RENGLONES[0], cuit: "20-12345678-9" } as RenglonDeLaSemana];
    const json = JSON.stringify(proyectarLaSemana(conDeMas, { veElMotivo: true }));
    expect(json).not.toContain("cuit");
    expect(json).not.toContain("20-12345678-9");
  });

  it("un renglón sin días marcados viaja con la lista vacía", () => {
    const sano = [{ ...RENGLONES[0], noViene: [] }];
    expect(proyectarLaSemana(sano, { veElMotivo: false })[0].noViene).toEqual([]);
  });
});
