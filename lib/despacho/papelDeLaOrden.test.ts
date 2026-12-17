import { describe, it, expect } from "vitest";
import { destinoDelPdf, sigueSiendoMio } from "./papelDeLaOrden";

describe("qué hacer con el PDF de la orden cuando llega", () => {
  it("lo muestra en la pestaña que se abrió para eso", () => {
    expect(destinoDelPdf("ver", { closed: false })).toEqual({
      accion: "pestana",
      aviso: null,
    });
  });

  it("si el bloqueador frenó la pestaña, lo descarga Y LO DICE", () => {
    // El caso que convierte «Ver orden» en una descarga muda: el PDF termina
    // en Descargas sin que nadie lo haya pedido ahí, y con un camión esperando
    // eso es un archivo que hay que ir a buscar.
    const r = destinoDelPdf("ver", null);
    expect(r.accion).toBe("descargar");
    expect(r.aviso).toContain("bloqueó");
  });

  it("si la pestaña se cerró mientras Odoo renderizaba, lo descarga Y LO DICE", () => {
    // Son ocho segundos de pestaña en blanco con el foco puesto encima: que
    // alguien la cierre es lo esperable, no lo raro.
    const r = destinoDelPdf("ver", { closed: true });
    expect(r.accion).toBe("descargar");
    expect(r.aviso).toContain("cerró");
  });

  it("cuando se pidió descargar, descarga y no avisa nada", () => {
    expect(destinoDelPdf("bajar", null)).toEqual({ accion: "descargar", aviso: null });
  });
});

describe("de quién es el «Generando…» que se está limpiando", () => {
  it("lo limpia el que lo puso", () => {
    expect(
      sigueSiendoMio({ id: "a", que: "ver", doc: "orden" }, { id: "a", que: "ver", doc: "orden" })
    ).toBe(true);
  });

  it("no lo limpia el de otra fila que terminó antes", () => {
    // El caso real: se aprietan dos filas, la primera vuelve a los 8 s y su
    // limpieza apagaba el «Generando…» de la segunda, que seguía en vuelo.
    // Quien mira lee «no pasó nada» y aprieta de nuevo: otro render de 8 s en
    // el Odoo del grupo por un botón que alcanza con permiso de lectura.
    expect(
      sigueSiendoMio({ id: "b", que: "ver", doc: "orden" }, { id: "a", que: "ver", doc: "orden" })
    ).toBe(false);
  });

  it("no lo limpia el otro botón de la misma fila", () => {
    expect(
      sigueSiendoMio({ id: "a", que: "bajar", doc: "orden" }, { id: "a", que: "ver", doc: "orden" })
    ).toBe(false);
  });

  it("no confunde las dos descargas de la misma fila", () => {
    /*
     * La orden y el recibo de entrega se bajan los dos con `que: "bajar"` y
     * desde la misma recepción, así que sin el documento en la clave son
     * indistinguibles: apretar «Descargar recibo» encendería el «Generando…»
     * del botón de la orden, y el primero de los dos en volver apagaría el
     * cartel del otro, que sigue en vuelo.
     */
    expect(
      sigueSiendoMio(
        { id: "a", que: "bajar", doc: "recibo" },
        { id: "a", que: "bajar", doc: "orden" }
      )
    ).toBe(false);

    expect(
      sigueSiendoMio(
        { id: "a", que: "bajar", doc: "recibo" },
        { id: "a", que: "bajar", doc: "recibo" }
      )
    ).toBe(true);
  });

  it("no hay nada que limpiar si ya está limpio", () => {
    expect(sigueSiendoMio(null, { id: "a", que: "ver", doc: "orden" })).toBe(false);
  });
});
