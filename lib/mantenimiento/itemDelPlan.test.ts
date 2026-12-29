import { describe, expect, it } from "vitest";
import { cambiosDelItemDelPlan } from "./itemDelPlan";

describe("cambiosDelItemDelPlan", () => {
  it("no toca la fecha de ejecución si el cuerpo no la trae", () => {
    // Es exactamente lo que manda la pantalla de asignar: tres campos, sin fecha.
    const cambios = cambiosDelItemDelPlan({
      action: "update_item",
      item_id: "x",
      assigned_to: "",
      assigned_name: "Juan",
      notas_item: "Llevar llave 32",
    });
    expect(cambios).toEqual({ assigned_to: null, assigned_name: "Juan", notas_item: "Llevar llave 32" });
    // La clave no puede estar ni siquiera en undefined: PostgREST arma el
    // update con las claves del objeto.
    expect("fecha_ejecucion" in cambios).toBe(false);
  });

  it("escribe la fecha cuando viene", () => {
    expect(cambiosDelItemDelPlan({ fecha_ejecucion: "2026-12-30" }).fecha_ejecucion).toBe("2026-12-30");
  });

  it("una fecha que viene vacía es sacarle la fecha", () => {
    const cambios = cambiosDelItemDelPlan({ fecha_ejecucion: "" });
    expect("fecha_ejecucion" in cambios).toBe(true);
    expect(cambios.fecha_ejecucion).toBeNull();
  });

  it("recorta los textos y deja en null lo vacío", () => {
    expect(
      cambiosDelItemDelPlan({ assigned_to: "  ", assigned_name: "  Ana  ", notas_item: "" })
    ).toEqual({ assigned_to: null, assigned_name: "Ana", notas_item: null });
  });

  it("lo que no es texto no entra", () => {
    expect(cambiosDelItemDelPlan({ assigned_to: 5, assigned_name: null, notas_item: undefined })).toEqual({
      assigned_to: null,
      assigned_name: null,
      notas_item: null,
    });
  });
});
