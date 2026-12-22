import { describe, it, expect } from "vitest";
import { nombreDeCarpetaDeMes, elegirCarpetaDelMes, type HijoDeDrive } from "./carpetaDeFacturas";

const CARPETA = "application/vnd.google-apps.folder";
const carpeta = (name: string, id = name): HijoDeDrive => ({ id, name, mimeType: CARPETA });
const archivo = (name: string): HijoDeDrive => ({ id: name, name, mimeType: "application/pdf" });

/**
 * Los nombres son los de la carpeta de verdad, leídos el 22/12/2026: mes en
 * MAYÚSCULAS y año, «NOVIEMBRE 2026». Lo que hace falta probar no es el caso
 * feliz sino los vecinos, porque la madre no tiene sólo meses — tiene una
 * carpeta «2025» con los meses de ese año adentro, una «FACTURAS DE SERVICIO
 * ELÉCTRICO» y hasta PDFs sueltos.
 */
describe("el nombre de la carpeta de un mes", () => {
  it("es el mes en mayusculas y el año", () => {
    expect(nombreDeCarpetaDeMes("2026-11")).toBe("NOVIEMBRE 2026");
    expect(nombreDeCarpetaDeMes("2026-01")).toBe("ENERO 2026");
    expect(nombreDeCarpetaDeMes("2026-12")).toBe("DICIEMBRE 2026");
  });
});

describe("elegir la carpeta del mes", () => {
  const madre = [
    carpeta("2025"),
    carpeta("ABRIL 2026"),
    carpeta("NOVIEMBRE 2026", "id-nov"),
    carpeta("DICIEMBRE 2026", "id-dic"),
    carpeta("FACTURAS DE SERVICIO ELÉCTRICO"),
    archivo("GUIA DE CUENTAS CONTABLES ACTUAL (A CORREGIR).xlsx"),
    archivo("POLYSAN SA-Factura A-0005-00003827 - TORRACO.PDF"),
  ];

  it("encuentra la del mes", () => {
    expect(elegirCarpetaDelMes(madre, "2026-11")).toBe("id-nov");
    expect(elegirCarpetaDelMes(madre, "2026-12")).toBe("id-dic");
  });

  /**
   * Y devuelve null, que la pantalla dice como «no se pudo leer». Un mes sin
   * carpeta NO es un mes con cero facturas: es un mes que nadie archivó
   * todavía, o uno cuya carpeta se llama distinto. Decir «0 recibidas» al lado
   * de «342 cargadas» sería inventar un faltante de 342.
   */
  it("devuelve null si el mes no tiene carpeta", () => {
    expect(elegirCarpetaDelMes(madre, "2026-02")).toBeNull();
  });

  /** Un archivo que se llame como el mes no es la carpeta del mes. */
  it("no confunde un archivo con una carpeta", () => {
    expect(elegirCarpetaDelMes([archivo("NOVIEMBRE 2026")], "2026-11")).toBeNull();
  });

  /**
   * Las carpetas con acento existen en la madre —«FACTURAS DE SERVICIO
   * ELÉCTRICO»— y ningún mes del castellano los lleva, pero la comparación
   * ignora acentos igual: es la misma regla que el resto del sistema y evita
   * que un día alguien escriba un nombre con tilde y el mes desaparezca sin
   * que nada avise.
   */
  it("no se cuelga con los acentos ni con las minusculas", () => {
    const raros = [carpeta("Noviembre 2026", "id-min"), carpeta("DICIÉMBRE 2026", "id-ac")];
    expect(elegirCarpetaDelMes(raros, "2026-11")).toBe("id-min");
    expect(elegirCarpetaDelMes(raros, "2026-12")).toBe("id-ac");
  });

  /** Espacios de más al tipear el nombre de la carpeta. */
  it("tolera espacios de sobra", () => {
    expect(elegirCarpetaDelMes([carpeta("NOVIEMBRE  2026", "x")], "2026-11")).toBe("x");
  });
});
