import { describe, it, expect } from "vitest";
import { aQuienesCopiar, type FilaParaCopiar } from "./copiar";

const fila = (empleado_id: string): FilaParaCopiar => ({
  empleado_id,
  jornada_id: "j1",
  sector_id: null,
});

const ids = (f: FilaParaCopiar[]) => f.map((x) => x.empleado_id);

describe("aQuienesCopiar", () => {
  it("copia a todos los activos que no son del taller", () => {
    const r = aQuienesCopiar([fila("a"), fila("b")], new Set(), new Set(["a", "b"]));
    expect(ids(r)).toEqual(["a", "b"]);
  });

  it("saltea a quien pasó a estar en el padrón del taller esa semana", () => {
    // Su turno lo calcula Mantenimiento, así que la fila copiada no se ve y no
    // se puede editar — queda escondida hasta el día que salga del padrón, y
    // ahí reaparece como su turno meses después.
    const r = aQuienesCopiar([fila("a"), fila("tallerista")], new Set(["tallerista"]), new Set(["a", "tallerista"]));
    expect(ids(r)).toEqual(["a"]);
  });

  it("saltea a quien ya no está activo", () => {
    // Quien se fue en noviembre no tiene turno en diciembre. Su fila vieja se
    // queda donde está —esa semana sí trabajó—, pero no se copia hacia adelante.
    const r = aQuienesCopiar([fila("a"), fila("se-fue")], new Set(), new Set(["a"]));
    expect(ids(r)).toEqual(["a"]);
  });

  it("si no queda nadie devuelve una lista vacía", () => {
    expect(aQuienesCopiar([fila("se-fue")], new Set(), new Set())).toEqual([]);
  });
});
