import { describe, expect, it } from "vitest";
import { comoDecirlo, fechaImposible, relojRotoVigente, separarPorFecha } from "./fechas.mjs";

const AHORA = Date.UTC(2026, 11, 2, 14, 0, 0); // 02/12/2026

describe("fechaImposible", () => {
  it("atrapa el caso real: el reloj en 2107 que Node lee como 1971", () => {
    // Medido el 02/12/2026: `PORTERIA 2107-12-02 00;04;03.zip` sale por
    // statSync como 1971-10-25T20:35:49Z, por la vuelta de los 32 bits.
    expect(fechaImposible(new Date("1971-10-25T20:35:49.326Z"), AHORA)).toMatch(/anterior a 2020/);
  });

  it("atrapa un reloj adelantado que no llega a dar la vuelta", () => {
    expect(fechaImposible(new Date("2030-01-01T00:00:00Z"), AHORA)).toMatch(/todavía no pasó/);
  });

  it("deja pasar el archivo de hoy", () => {
    expect(fechaImposible(new Date("2026-12-02T09:00:05Z"), AHORA)).toBeNull();
  });

  it("deja pasar unas horas de adelanto, que es diferencia de reloj y no un salto", () => {
    expect(fechaImposible(new Date("2026-12-02T20:00:00Z"), AHORA)).toBeNull();
  });

  it("no deja pasar un año de adelanto", () => {
    expect(fechaImposible(new Date("2027-12-02T14:00:00Z"), AHORA)).toMatch(/todavía no pasó/);
  });

  it("deja pasar el archivo más viejo que hay en las carpetas, de 2024", () => {
    // `REGISTRO PORTERIA (Autoguardado).xlsx`, 20/05/2024. El piso tiene que
    // dejarlo entrar: si no, un origen sano quedaría marcado para siempre.
    expect(fechaImposible(new Date("2024-05-20T05:01:00Z"), AHORA)).toBeNull();
  });

  it("no revienta con una fecha ilegible", () => {
    expect(fechaImposible(new Date("no es una fecha"), AHORA)).toBe("no tiene fecha legible");
    expect(fechaImposible(undefined, AHORA)).toBe("no tiene fecha legible");
  });
});

describe("separarPorFecha", () => {
  it("separa los buenos de los imposibles sin perder ninguno", () => {
    const archivos = [
      { nombre: "hoy.zip", mtime: new Date("2026-12-02T09:00:00Z") },
      { nombre: "PORTERIA 2107-12-02.zip", mtime: new Date("1971-10-25T20:35:49Z") },
      { nombre: "ayer.zip", mtime: new Date("2026-12-01T09:00:00Z") },
    ];
    const { confiables, sospechosos } = separarPorFecha(archivos, AHORA);
    expect(confiables.map((a) => a.nombre)).toEqual(["hoy.zip", "ayer.zip"]);
    expect(sospechosos.map((a) => a.nombre)).toEqual(["PORTERIA 2107-12-02.zip"]);
    expect(confiables.length + sospechosos.length).toBe(archivos.length);
  });

  it("conserva el resto de los campos del archivo", () => {
    const { confiables } = separarPorFecha(
      [{ nombre: "a.zip", ruta: "Z:/x/a.zip", tamano: 10, mtime: new Date("2026-12-01T09:00:00Z") }],
      AHORA,
    );
    expect(confiables[0]).toMatchObject({ ruta: "Z:/x/a.zip", tamano: 10 });
  });
});

describe("comoDecirlo", () => {
  it("nombra uno y cuenta el resto, que es lo que hace falta para ir a mirar", () => {
    const { sospechosos } = separarPorFecha(
      [
        { nombre: "PORTERIA 2107-12-01 05;04;03.zip", mtime: new Date("1971-10-25T01:35:49Z") },
        { nombre: "PORTERIA 2107-12-02 00;04;03.zip", mtime: new Date("1971-10-25T20:35:49Z") },
      ],
      AHORA,
    );
    const texto = comoDecirlo(sospechosos);
    expect(texto).toContain("2 archivo(s)");
    expect(texto).toContain("PORTERIA 2107-12-01 05;04;03.zip");
    expect(texto).toContain("(y 1 más)");
    expect(texto).toContain("reloj");
  });

  it("no dice «y 0 más» cuando hay uno solo", () => {
    const { sospechosos } = separarPorFecha(
      [{ nombre: "raro.zip", mtime: new Date("1971-10-25T01:35:49Z") }],
      AHORA,
    );
    expect(comoDecirlo(sospechosos)).not.toContain("más)");
  });
});

describe("relojRotoVigente", () => {
  it("sin declarar no hay permiso", () => {
    expect(relojRotoVigente(undefined, AHORA)).toBeNull();
    expect(relojRotoVigente("", AHORA)).toBeNull();
  });

  it("vale hasta el final del dia que dice, inclusive", () => {
    expect(relojRotoVigente("2026-12-18", AHORA)).toEqual({ vigente: true, hasta: "2026-12-18" });
    expect(relojRotoVigente("2026-12-02", AHORA)).toEqual({ vigente: true, hasta: "2026-12-02" });
  });

  it("vencido deja de valer, que es el punto de ponerle fecha", () => {
    expect(relojRotoVigente("2026-12-01", AHORA)).toEqual({ vigente: false, hasta: "2026-12-01" });
  });

  it("una fecha mal escrita no apaga el control", () => {
    const r = relojRotoVigente("manana", AHORA);
    expect(r.vigente).toBe(false);
    expect(r.hasta).toContain("no es una fecha");
  });
});
