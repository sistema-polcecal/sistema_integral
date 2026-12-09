// lib/calidad/alimentacion/guardadoAMedias.test.ts
import { describe, expect, it } from "vitest";
import { camposQueCambiaron, textoDeLoInconsistente } from "./guardadoAMedias";

const antes = { molino: "Filler 1", fecha: "2026-07-08", muestra_inicial_g: 200.41, observaciones: null as string | null };

describe("camposQueCambiaron", () => {
  it("sólo los que cambiaron de valor, con su nombre de pantalla", () => {
    expect(camposQueCambiaron(antes, { ...antes, muestra_inicial_g: 999 })).toEqual(["muestra inicial"]);
    expect(camposQueCambiaron(antes, { ...antes, molino: "Filler 2", fecha: "2026-07-09" })).toEqual(["molino", "fecha"]);
  });

  it("un campo que se mandó igual no cuenta, y un número de la base como texto tampoco", () => {
    expect(camposQueCambiaron(antes, { ...antes })).toEqual([]);
    expect(camposQueCambiaron({ ...antes, muestra_inicial_g: "200.41" as unknown as number }, antes)).toEqual([]);
  });

  it("vacío y null son lo mismo en observaciones", () => {
    expect(camposQueCambiaron(antes, { ...antes, observaciones: "" })).toEqual([]);
    expect(camposQueCambiaron(antes, { ...antes, observaciones: "nueva" })).toEqual(["observaciones"]);
  });
});

const base = {
  cambios: ["muestra inicial"],
  encabezadoDevuelto: false,
  pesosDevueltos: true,
  errorDeLosPesos: "canceling statement due to statement timeout",
  errorAlDevolverElEncabezado: "connection reset",
  errorAlDevolverLosPesos: null as string | null,
};

describe("textoDeLoInconsistente", () => {
  it("dice qué cambió de verdad, sin nombrar lo que no cambió", () => {
    const t = textoDeLoInconsistente(base);
    expect(t).toContain("muestra inicial");
    expect(t).not.toMatch(/fecha|observaciones|molino/);
  });

  it("incluye el molino cuando es lo que cambió", () => {
    expect(textoDeLoInconsistente({ ...base, cambios: ["molino", "fecha"] })).toMatch(/molino, fecha/);
  });

  it("trae los errores de la base sin traducir", () => {
    const t = textoDeLoInconsistente(base);
    expect(t).toContain("canceling statement due to statement timeout");
    expect(t).toContain("connection reset");
  });

  it("que no se haya podido devolver el encabezado no prueba que no se devolviera: se dice en duda", () => {
    // Es el mismo razonamiento que obligó a devolver las dos mitades: un error no es
    // prueba de que el `update` no se haya confirmado. Afirmar que quedó cambiado es
    // afirmar de más, igual que afirmarlo de los pesos.
    const t = textoDeLoInconsistente(base);
    expect(t).not.toMatch(/Quedaron cambiados/);
    expect(t).toMatch(/puede tener el valor nuevo o el de antes/);
  });

  it("cambió la muestra: los porcentajes PUEDEN ser falsos, nunca «son falsos»", () => {
    // Con el encabezado en duda, la falsedad también lo está: el encabezado pudo volver
    // a la muestra de antes, que es la que va con los pesos que quedaron.
    expect(textoDeLoInconsistente(base)).toMatch(/pueden ser falsos/);
    expect(textoDeLoInconsistente(base)).not.toMatch(/son falsos\./);
  });

  it("con varios campos cambiados el verbo va en plural", () => {
    expect(textoDeLoInconsistente({ ...base, cambios: ["molino", "fecha"] })).toMatch(
      /pueden tener los valores nuevos o los de antes/
    );
  });

  it("si lo único que cambió fue el texto de observaciones, no dice que el ensayo quedó inconsistente", () => {
    // Los pesos se devolvieron y la muestra inicial no se tocó: los doce pesos y la
    // muestra con que se dividen son los mismos de siempre. Lo que quedó en duda es un
    // texto. «Inconsistente» afirma que los números no cierran, y acá cierran.
    const t = textoDeLoInconsistente({ ...base, cambios: ["observaciones"] });
    expect(t).not.toMatch(/quedó inconsistente/);
    expect(t).toMatch(/quedó a medias/);
    expect(t).not.toMatch(/falsos/);
  });

  it("sigue diciendo «inconsistente» cuando los números pueden no cerrar", () => {
    expect(textoDeLoInconsistente(base)).toMatch(/El ensayo quedó inconsistente\./);
  });

  it("no afirma que los porcentajes son falsos si la muestra inicial no cambió", () => {
    const t = textoDeLoInconsistente({ ...base, cambios: ["fecha"] });
    expect(t).not.toMatch(/falsos/);
  });

  it("si no se pudieron devolver los pesos, dice que pueden ser los nuevos o los de antes", () => {
    const t = textoDeLoInconsistente({
      ...base,
      encabezadoDevuelto: true,
      pesosDevueltos: false,
      errorAlDevolverElEncabezado: null,
      errorAlDevolverLosPesos: "se cayó",
    });
    expect(t).toContain("se cayó");
    expect(t).toMatch(/nuevos o los de antes/);
    // La muestra se devolvió, pero los pesos pueden ser los nuevos: puede ser falso.
    expect(t).toMatch(/pueden ser falsos/);
    // Y no dice que el encabezado quedó cambiado, porque se devolvió.
    expect(t).not.toMatch(/Quedaron cambiados/);
    // «Tampoco» necesita una negativa antes sobre otra devolución, y acá no la hay.
    expect(t).not.toMatch(/Tampoco/);
    expect(t).toMatch(/Y no se pudieron devolver los pesos anteriores/);
  });

  it("no afirma que los pesos no se guardaron, que es lo que el resto del texto desmiente", () => {
    // «No se pudieron guardar los doce pesos» y «pueden ser los nuevos o los de antes»
    // no pueden ser las dos ciertas. Lo que se sabe es que el `upsert` contestó un error,
    // y eso no prueba que no se haya confirmado: es la misma regla que el resto del texto.
    const t = textoDeLoInconsistente({ ...base, pesosDevueltos: false, errorAlDevolverLosPesos: "se cayó" });
    expect(t).not.toMatch(/No se pudieron guardar los doce pesos/);
    expect(t).toMatch(/El guardado de los doce pesos falló/);
    expect(t).toMatch(/pueden ser los nuevos o los de antes/);
  });

  it("«Tampoco» sólo cuando antes se dijo que no se pudo devolver el encabezado", () => {
    const t = textoDeLoInconsistente({ ...base, pesosDevueltos: false, errorAlDevolverLosPesos: "se cayó" });
    expect(t).toMatch(/Tampoco se pudieron devolver los pesos anteriores/);
  });

  it("si fallaron las dos devoluciones, nombra las dos", () => {
    const t = textoDeLoInconsistente({
      ...base,
      pesosDevueltos: false,
      errorAlDevolverLosPesos: "se cayó",
    });
    expect(t).toContain("connection reset");
    expect(t).toContain("se cayó");
    expect(t).toMatch(/pueden ser falsos/);
  });

  it("indica qué hacer, y al avisar de «Probar de nuevo» dice que el botón no está a la vista pero vuelve", () => {
    // Este texto se lee con el formulario abierto y con la franja «a medias» detrás, que
    // esconde el botón (`puedeReintentar: false`). Mandar a no apretar algo que no está
    // deja a la persona buscándolo; lo cierto es que reaparece al recargar.
    const t = textoDeLoInconsistente(base);
    expect(t).toMatch(/Corregilo de nuevo/);
    expect(t).toMatch(/no uses «Probar de nuevo»/);
    expect(t).toMatch(/recarg/i);
  });

  it("que el botón vuelva al recargar va condicionado a que el ensayo haya quedado marcado", () => {
    // El botón vuelve porque tras recargar la franja sale de `sheets_pendiente`, o sea de
    // la marca. Si esa marca NO entró —`anotarLaPlanilla` lo pega al final de este mismo
    // texto— no vuelve ningún botón y, peor, la pantalla no dice nada de este ensayo: no
    // hay nada durable que lo recuerde. Prometerlo sin condición era falso justo en el
    // caso en que la persona es lo único que queda.
    const t = textoDeLoInconsistente(base);
    expect(t).not.toMatch(/pero vuelve al recargar la página/);
    expect(t).toMatch(/si este ensayo quedó marcado/);
    // Y dice qué hacer si el agregado de abajo cuenta que la marca no entró.
    expect(t).toMatch(/no va a decir nada de este ensayo/);
  });
});
