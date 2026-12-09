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
  antes: { molino: "Filler 1", fecha: "2026-07-08" },
  despues: { molino: "Filler 1", fecha: "2026-07-08" },
};

describe("textoDeLoInconsistente", () => {
  it("dice qué cambió de verdad, sin nombrar lo que no cambió", () => {
    const t = textoDeLoInconsistente(base);
    // La lista de los campos en duda es la que no puede nombrar de más; el texto entero
    // sí dice «molino», porque el ensayo se nombra por su molino y su fecha.
    expect(t).toMatch(/: muestra inicial puede tener el valor nuevo o el de antes/);
    expect(t).not.toMatch(/observaciones/);
    expect(t).not.toMatch(/, fecha|fecha,/);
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

  it("no condiciona la vuelta del botón a la marca de ESTE ensayo: alcanza con que haya cualquiera marcado", () => {
    // «Vuelve al recargar si este ensayo quedó marcado» es suficiente y no necesaria. En
    // el caso normal —otro ensayo ya pendiente, que es de lo que trata toda esta
    // pantalla— el botón vuelve igual; quien lea el condicional y lo vea concluye que la
    // marca entró, y se saltea justo la frase que le dice cuál era el ensayo.
    const t = textoDeLoInconsistente(base);
    expect(t).not.toMatch(/si este ensayo quedó marcado/);
    expect(t).toMatch(/puede ser otro/);
    expect(t).toMatch(/no va a decir nada de este ensayo/);
  });

  it("nombra el ensayo en vez de pedir que lo anoten: la ruta tiene el molino y la fecha ahí al lado", () => {
    const t = textoDeLoInconsistente(base);
    expect(t).not.toMatch(/anotá cuál es/i);
    expect(t).toContain("molino Filler 1 del 08/07/2026");
  });

  it("si la clave cambió y el encabezado quedó en duda, imprime las dos claves posibles", () => {
    // El mismo texto dice dos frases antes que molino y fecha «pueden tener el valor
    // nuevo o el de antes»: nombrar una sola sería contradecirse, y pedir que la anoten
    // sería pedir un dato que la pantalla acaba de declarar que no sabe.
    const t = textoDeLoInconsistente({
      ...base,
      cambios: ["molino", "fecha"],
      despues: { molino: "Filler 2", fecha: "2026-07-09" },
    });
    expect(t).toContain("molino Filler 1 del 08/07/2026");
    expect(t).toContain("molino Filler 2 del 09/07/2026");
    expect(t).toContain("el molino y la fecha son de lo que quedó en duda");
  });

  it("si lo único que cambió fue la fecha, no declara en duda también el molino", () => {
    /*
     * Las dos claves que se imprimen son correctas —el ensayo puede figurar con la fecha
     * nueva o con la vieja—, pero la cláusula del final nombraba siempre «el molino y la
     * fecha», y acá el molino es Filler 1 en las dos. Peor: unas cláusulas antes el mismo
     * párrafo dice «: fecha puede tener el valor nuevo o el de antes», así que el texto
     * se contradecía sobre qué campos quedaron en duda. Un texto que afirma de más enseña
     * a no leerlo la vez que sí importaba, que es la regla de este archivo.
     */
    const t = textoDeLoInconsistente({
      ...base,
      cambios: ["fecha"],
      despues: { molino: "Filler 1", fecha: "2026-07-09" },
    });
    expect(t).toContain("molino Filler 1 del 08/07/2026");
    expect(t).toContain("molino Filler 1 del 09/07/2026");
    expect(t).toContain("la fecha es de lo que quedó en duda");
    expect(t).not.toContain("el molino y la fecha son de lo que quedó en duda");
  });

  it("y si lo único que cambió fue el molino, tampoco declara en duda la fecha", () => {
    const t = textoDeLoInconsistente({
      ...base,
      cambios: ["molino"],
      despues: { molino: "Filler 2", fecha: "2026-07-08" },
    });
    expect(t).toContain("el molino es de lo que quedó en duda");
    expect(t).not.toContain("la fecha es de lo que quedó en duda");
  });

  it("si el encabezado se devolvió, la clave es la de antes y no se ofrecen dos", () => {
    const t = textoDeLoInconsistente({
      ...base,
      cambios: ["molino", "fecha"],
      despues: { molino: "Filler 2", fecha: "2026-07-09" },
      encabezadoDevuelto: true,
      pesosDevueltos: false,
      errorAlDevolverElEncabezado: null,
      errorAlDevolverLosPesos: "se cayó",
    });
    expect(t).toContain("molino Filler 1 del 08/07/2026");
    expect(t).not.toContain("Filler 2");
  });
});
