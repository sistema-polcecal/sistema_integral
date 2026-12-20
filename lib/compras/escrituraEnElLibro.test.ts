import { describe, it, expect } from "vitest";
import { hayQueConfirmarLaComparativa, AVISO_SIN_CONFIRMAR } from "./escrituraEnElLibro";

describe("cuándo hay que confirmar antes de escribir en el libro", () => {
  it("una suposición hay que confirmarla", () => {
    expect(hayQueConfirmarLaComparativa("sugerida")).toBe(true);
  });

  it("lo que puso la planilla o una persona, no", () => {
    expect(hayQueConfirmarLaComparativa("planilla")).toBe(false);
    expect(hayQueConfirmarLaComparativa("persona")).toBe(false);
  });

  it("los enlaces viejos sin origen tampoco: ninguno es una suposición", () => {
    // Son los 1.772 anteriores al 17/12/2026 que el relleno no alcanzó.
    // Tratarlos como suposición trabaría pedidos que vienen funcionando.
    expect(hayQueConfirmarLaComparativa(null)).toBe(false);
    expect(hayQueConfirmarLaComparativa(undefined)).toBe(false);
  });

  it("el aviso dice qué confirmar y qué pasa si no", () => {
    // Un rechazo que sólo se niega manda a la persona a adivinar.
    expect(AVISO_SIN_CONFIRMAR).toMatch(/eligió el sistema/);
    expect(AVISO_SIN_CONFIRMAR).toMatch(/otro artículo/);
  });
});
