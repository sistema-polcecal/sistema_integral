import { describe, it, expect } from "vitest";
import { diaDeLaBalanza } from "./diaDeLaBalanza";

const HOY = "2026-12-01";

describe("qué día mira la balanza", () => {
  it("sin fecha en la URL, hoy", () => {
    expect(diaDeLaBalanza(null, HOY)).toEqual({
      fecha: HOY,
      esHoy: true,
      puedeDarDeAlta: true,
      muestraAtrasadas: true,
    });
  });

  it("con una fecha pasada, ese día y nada más", () => {
    // Las atrasadas son «lo que quedó abierto y hay que cerrar»: son de hoy,
    // no de un día que ya pasó. Mezclarlas con un día viejo haría ver camiones
    // que no tienen nada que ver con lo que se está mirando.
    expect(diaDeLaBalanza("2026-11-27", HOY)).toEqual({
      fecha: "2026-11-27",
      esHoy: false,
      puedeDarDeAlta: false,
      muestraAtrasadas: false,
    });
  });

  it("una fecha futura se trae a hoy", () => {
    // No hay camiones mañana. Mostrar un día vacío y además sin poder dar de
    // alta es una pantalla muerta sin explicación.
    expect(diaDeLaBalanza("2027-03-04", HOY).fecha).toBe(HOY);
    expect(diaDeLaBalanza("2027-03-04", HOY).esHoy).toBe(true);
  });

  it("una fecha ilegible es como no haber puesto ninguna", () => {
    expect(diaDeLaBalanza("ayer", HOY).fecha).toBe(HOY);
    expect(diaDeLaBalanza("", HOY).fecha).toBe(HOY);
  });

  it("acepta el d/m que escribe la gente, no sólo el ISO", () => {
    // Misma regla que todo el resto del sistema: d/m y nunca m/d.
    expect(diaDeLaBalanza("27/11/2026", HOY).fecha).toBe("2026-11-27");
  });

  it("dar de alta un camión es siempre de hoy", () => {
    // Es la trampa de esta pantalla: el alta recibía la fecha que se está
    // mirando, así que elegir un día viejo habría fechado mal el camión — y
    // detrás del camión hay una orden de compra en la contabilidad del grupo.
    expect(diaDeLaBalanza("2026-01-05", HOY).puedeDarDeAlta).toBe(false);
  });
});
