import { describe, it, expect } from "vitest";
import { cabeceraDeDescarga, nombreAscii, nombreDeLaCabecera } from "./descarga";

describe("el nombre reducido a ASCII", () => {
  it("translitera los acentos en vez de borrarlos", () => {
    // Es el nombre real que devuelve Odoo para una orden sin confirmar.
    expect(nombreAscii("Solicitud de cotización - P02429.pdf")).toBe(
      "Solicitud de cotizacion - P02429.pdf"
    );
  });

  it("deja intacto lo que ya es ASCII", () => {
    expect(nombreAscii("Orden de compra - P02420.pdf")).toBe("Orden de compra - P02420.pdf");
  });

  it("neutraliza las comillas, que cerrarían la cabecera antes de tiempo", () => {
    expect(nombreAscii('raro".pdf')).not.toContain('"');
  });

  it("neutraliza las barras y los saltos de línea", () => {
    const r = nombreAscii("a/b\\c\nd.pdf");
    expect(r).not.toMatch(/[/\\\r\n]/);
  });

  it("nunca devuelve vacío, porque un archivo sin nombre no se guarda", () => {
    expect(nombreAscii("")).toBe("archivo");
    expect(nombreAscii("   ")).toBe("archivo");
    expect(nombreAscii("的")).toBe("_");
  });
});

describe("la cabecera de descarga", () => {
  it("lleva las dos formas: la ASCII y la UTF-8 de la RFC 6266", () => {
    const c = cabeceraDeDescarga("Solicitud de cotización - P02429.pdf");
    expect(c).toContain('filename="Solicitud de cotizacion - P02429.pdf"');
    expect(c).toContain("filename*=UTF-8''Solicitud%20de%20cotizaci%C3%B3n%20-%20P02429.pdf");
  });

  it("hace bajar el archivo y no mostrarlo", () => {
    expect(cabeceraDeDescarga("x.pdf").startsWith("attachment;")).toBe(true);
  });

  it("el valor entero queda representable en una cabecera HTTP", () => {
    // Una cabecera es latin-1: si quedara un carácter fuera, el runtime
    // rechaza la respuesta entera y la descarga falla con un 500 opaco.
    const c = cabeceraDeDescarga("Órdenes ñandú «raras» - P1.pdf");
    expect([...c].every((ch) => ch.charCodeAt(0) < 256)).toBe(true);
  });
});

describe("el nombre leído de la cabecera", () => {
  it("lee el filename* percent-encoded, que es el que trae los acentos", () => {
    expect(
      nombreDeLaCabecera(
        `attachment; filename="Orden de compra - P02619.pdf"; filename*=UTF-8''Orden%20de%20compra%20-%20P02619.pdf`
      )
    ).toBe("Orden de compra - P02619.pdf");
  });

  it("devuelve los acentos que el filename= de respaldo perdió", () => {
    // Ida y vuelta contra la función que escribe la cabecera: el `filename=`
    // está transliterado a propósito, así que leer ése primero perdería la ó.
    expect(nombreDeLaCabecera(cabeceraDeDescarga("Solicitud de cotización - P02429.pdf"))).toBe(
      "Solicitud de cotización - P02429.pdf"
    );
  });

  it("devuelve entero el nombre de un recibo de entrega, con las barras del remito", () => {
    /*
     * El nombre real que devolvió Odoo el 04/12/2026 para el remito
     * `WH/IN/02341`. Es el primer archivo del sistema cuyo nombre trae barras
     * —los PDF de órdenes son `Orden de compra - P02619.pdf`— y las barras son
     * justamente lo que el `filename=` de respaldo tiene que neutralizar y el
     * `filename*` tiene que conservar. Con el respaldo, el archivo quedaría
     * guardado como `02341.pdf`.
     */
    const nombre = "Recibo de entrega - BRUZZONE JUAN ALBERTO - WH/IN/02341.pdf";
    const cabecera = cabeceraDeDescarga(nombre);

    expect(nombreDeLaCabecera(cabecera)).toBe(nombre);
    expect(cabecera).toContain('filename="Recibo de entrega - BRUZZONE JUAN ALBERTO - WH_IN_02341.pdf"');
  });

  it("cae al filename= común cuando no hay filename*", () => {
    expect(nombreDeLaCabecera(`attachment; filename="orden.pdf"`)).toBe("orden.pdf");
  });

  it("null cuando no hay cabecera o no hay nombre adentro", () => {
    expect(nombreDeLaCabecera(null)).toBeNull();
    expect(nombreDeLaCabecera("attachment")).toBeNull();
  });
});
