import { describe, it, expect } from "vitest";
import type { EmpleadoLiviano, ParteDB } from "./consultas";
import { operariosDeLosPartes, parteSinLoDelFormulario } from "./recortes";

/** Lo que no le viaja al navegador de un permiso limitado a secciones. */

const PARTE: ParteDB = {
  id: "p1", planta_id: "pl1", fecha: "2026-12-03", orden: 2, estado: "opero",
  motivo_no_operativo: "SECRETO lluvia", material: "Dolomita", origen: "D1",
  hora_inicio: "04:00:00", hora_fin: "12:00:00", operario_id: "e1", operario_raw: "Pérez, Juan",
  horas_mantenimiento: 1, horas_falta_piedra: 2, horas_produccion: 0.5, horas_otro: 0.25,
  motivo_otro: "SECRETO otro", camiones_llegados: 9, toneladas_procesadas: 300,
  observaciones: "SECRETO nota", sheets_pendiente: "Google dijo que no", sheets_pendiente_en: "SECRETO cuándo",
  cargado_por: "SECRETO u1", cargado_en: "SECRETO 1", actualizado_por: "SECRETO u2", actualizado_en: "SECRETO 2",
};

describe("recortes para el limitado", () => {
  it("del parte se va lo del formulario y queda lo que la tabla muestra o usa para calcular", () => {
    const recortado = parteSinLoDelFormulario(PARTE);
    // Lo que llega al navegador es el JSON.
    expect(JSON.stringify(recortado)).not.toContain("SECRETO");
    expect(recortado).toEqual({
      ...PARTE,
      motivo_no_operativo: null, motivo_otro: null, observaciones: null, sheets_pendiente_en: null,
      cargado_por: null, cargado_en: "", actualizado_por: null, actualizado_en: null,
    });
    // No toca el original.
    expect(PARTE.observaciones).toBe("SECRETO nota");
  });

  it("de los operarios, sólo los de esos partes", () => {
    const empleados: EmpleadoLiviano[] = [
      { id: "e1", nombre: "Juan", apellido: "Pérez" },
      { id: "e2", nombre: "Ana", apellido: "Gómez" },
    ];
    expect(operariosDeLosPartes(empleados, [PARTE, { ...PARTE, operario_id: null }]).map((e) => e.id)).toEqual(["e1"]);
    expect(operariosDeLosPartes(empleados, [])).toEqual([]);
  });

  it("un operario que ya no está en la lista no aparece, y el parte conserva el nombre escrito", () => {
    const deBaja = { ...PARTE, operario_id: "se-fue" };
    expect(operariosDeLosPartes([{ id: "e2", nombre: "Ana", apellido: "Gómez" }], [deBaja])).toEqual([]);
    expect(parteSinLoDelFormulario(deBaja).operario_raw).toBe("Pérez, Juan");
  });
});
