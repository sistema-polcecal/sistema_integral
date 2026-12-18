import { describe, it, expect } from "vitest";
import {
  TEXTO_DEL_LINK,
  esUnaDireccion,
  peticionDelLink,
} from "@/lib/compras/celdaDeComparativa";

/** Lo que importa de la petición, sin escarbar el JSON en cada test. */
function partes(p: ReturnType<typeof peticionDelLink>) {
  const req = (p.requests[0] as Record<string, Record<string, unknown>>).updateCells;
  const celda = (req.rows as { values: Record<string, unknown>[] }[])[0].values[0];
  return {
    rango: req.range as Record<string, number>,
    fields: req.fields as string,
    valor: (celda.userEnteredValue as { stringValue: string }).stringValue,
    runs: celda.textFormatRuns as { startIndex: number; format: { link: { uri: string } } }[],
  };
}

const URL_DE_PRUEBA = "https://docs.google.com/spreadsheets/d/ABC/edit";

describe("esUnaDireccion", () => {
  it("acepta http y https", () => {
    expect(esUnaDireccion("https://docs.google.com/x")).toBe(true);
    expect(esUnaDireccion("http://docs.google.com/x")).toBe(true);
    expect(esUnaDireccion("  HTTPS://docs.google.com/x  ")).toBe(true);
  });

  it("rechaza lo que no lleva a ninguna parte", () => {
    // La columna guardó de todo. Nada de esto puede terminar en un `link.uri`:
    // Google rechaza la escritura entera y, si la aceptara, quedaría una
    // palabra "LINK" que no abre nada.
    expect(esUnaDireccion("LINK")).toBe(false);
    expect(esUnaDireccion("por mail")).toBe(false);
    expect(esUnaDireccion("docs.google.com/x")).toBe(false);
    expect(esUnaDireccion("")).toBe(false);
    expect(esUnaDireccion(null)).toBe(false);
    expect(esUnaDireccion(undefined)).toBe(false);
  });
});

describe("peticionDelLink", () => {
  it("deja la celda diciendo LINK", () => {
    const { valor, runs } = partes(
      peticionDelLink({ sheetId: 352154649, fila: 5, columna: 13, url: URL_DE_PRUEBA })
    );
    expect(valor).toBe(TEXTO_DEL_LINK);
    expect(valor).toBe("LINK");
    expect(runs).toEqual([{ startIndex: 0, format: { link: { uri: URL_DE_PRUEBA } } }]);
  });

  it("la fila 5 de la planilla es [4, 5): 0-based y con el final excluido", () => {
    // Es la trampa de este endpoint. Un off-by-one acá no falla: escribe el
    // link de un pedido en la fila del de al lado, en una columna que después
    // nadie vuelve a mirar porque "dice LINK, como siempre".
    const { rango } = partes(
      peticionDelLink({ sheetId: 7, fila: 5, columna: 13, url: URL_DE_PRUEBA })
    );
    expect(rango).toEqual({
      sheetId: 7,
      startRowIndex: 4,
      endRowIndex: 5,
      startColumnIndex: 13,
      endColumnIndex: 14,
    });
  });

  it("la primera fila de datos —la 2— no se corre a la 1, que es el encabezado", () => {
    const { rango } = partes(
      peticionDelLink({ sheetId: 7, fila: 2, columna: 0, url: URL_DE_PRUEBA })
    );
    expect(rango.startRowIndex).toBe(1);
    expect(rango.endRowIndex).toBe(2);
  });

  it("toca sólo el valor y el vínculo", () => {
    // Sin este `fields`, `updateCells` vacía todo lo demás de la celda: el
    // formato, el borde y la nota. La columna está formateada a mano en las
    // once pestañas.
    expect(partes(peticionDelLink({ sheetId: 7, fila: 2, columna: 0, url: URL_DE_PRUEBA })).fields)
      .toBe("userEnteredValue,textFormatRuns");
  });

  it("no escribe la URL como texto en ninguna parte", () => {
    // El bug que esto arregla, dicho como test: la dirección va en el `uri` y
    // nunca en lo que se ve.
    const p = peticionDelLink({ sheetId: 7, fila: 9, columna: 13, url: URL_DE_PRUEBA });
    expect(partes(p).valor).not.toContain("http");
  });
});
