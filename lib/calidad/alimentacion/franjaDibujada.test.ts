import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TAMICES } from "./tamices";
import type { EnsayoDeLaBase, EstadoDeLaPlanilla } from "./consultas";
import type { Ensayo, Molino } from "./tipos";

/**
 * La franja de la planilla de alimentación **dibujada**, de punta a punta: desde lo
 * que contesta el escritor de verdad hasta el HTML que lee una persona.
 *
 * **No es una plantilla para probar componentes**, y por el mismo motivo que
 * `lib/mantenimiento/historialDeLaOT.test.ts`: lo que la franja *decide* vive en
 * `laFranja()` y se prueba en `pantalla.test.ts`. Lo que ningún test de `lib/` podía
 * ver es **qué se dibuja de lo que ella devuelve**, y ahí estaba el defecto que
 * justifica este archivo: `detalle` se calculaba en el freno —con el aviso de no
 * borrar a mano las columnas de un molino, que es lo único que evita que la planilla
 * quede imposible de redibujar— y se dibujaba sólo en el fallo. El texto existía,
 * estaba bien escrito, y no se veía nunca. Un test sobre la constante no lo habría
 * atrapado: la constante estaba bien.
 *
 * Por eso el camino arranca en `redibujarLaPlanilla` de verdad, con la planilla
 * fingida en `lib/core/sheets`: el texto que se afirma que la persona lee es el que
 * el escritor escribe, no una copia pegada acá que puede quedar vieja sola.
 *
 * **Nada de acá escribe en una planilla real.**
 */

let grilla: string[][] = [];
let fallarEnLaEscritura: number | null = null;
let escrituras = 0;

vi.mock("@/lib/core/google", () => ({ hayCredencialesGoogle: () => true }));
vi.mock("@/lib/core/sheets", () => ({
  leerValores: async () => grilla,
  asegurarColumnas: async () => undefined,
  escribirBloque: async () => {
    escrituras += 1;
    if (fallarEnLaEscritura !== null && escrituras === fallarEnLaEscritura) {
      throw new Error("Google dijo: 503");
    }
  },
}));

import { redibujarLaPlanilla, type ResultadoDeLaRedibujada } from "./planilla/escribir";
import { laFranja, type LoQueSeHizo } from "./pantalla";
import FranjaDeLaPlanilla from "@/app/(app)/calidad/ensayos/alimentacion/FranjaDeLaPlanilla";

/** Dos bloques, con las fechas que se le pasen. Es la misma forma que usa la ruta en sus tests. */
function planilla(deFiller1: string[], deFiller2: string[]): string[][] {
  const g: string[][] = Array.from({ length: 40 }, () => []);
  const columnas = (n: number) => {
    const e = ["Tamiz"];
    for (let i = 0; i < n; i++) e.push("Retenido (g)", "Retenido (%)");
    e.push("Malla (mm)", "Retenido (%)", "Retenido (%)");
    return e;
  };
  g[2] = ["Filler 1"];
  g[3] = ["Fecha:", ...deFiller1.flatMap((f) => [f, ""]), "Promedio"];
  g[4] = ["Muestra inicial (g)", ...deFiller1.map(() => "200")];
  g[5] = columnas(deFiller1.length);
  g[20] = ["Filler 2"];
  g[21] = ["Fecha:", ...deFiller2.flatMap((f) => [f, ""]), "Promedio"];
  g[22] = ["Muestra inicial (g)", ...deFiller2.map(() => "200")];
  g[23] = columnas(deFiller2.length);
  return g;
}

function ensayo(molino: Molino, fecha: string): Ensayo & EnsayoDeLaBase {
  return {
    id: `${molino}-${fecha}`,
    molino,
    fecha,
    muestra_inicial_g: 200,
    observaciones: null,
    retenidos: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, retenido_g: 10 })),
    sheets_pendiente: false,
  };
}

/** Lo que `anotarLaPlanilla` hace con el resultado del escritor: la única señal es la lista de fechas. */
function comoLoAnotaLaRuta(r: ResultadoDeLaRedibujada): EstadoDeLaPlanilla {
  if (r.ok) return { ok: true };
  const sobran = r.fechasQueSobran ?? [];
  return sobran.length > 0
    ? { ok: false, reintentable: false, error: r.error, fechasQueSobran: sobran }
    : { ok: false, reintentable: true, error: r.error };
}

function dibujar(
  ensayos: EnsayoDeLaBase[],
  ultimo: EstadoDeLaPlanilla | null,
  loQueSeHizo: LoQueSeHizo | null = null
): string {
  const franja = laFranja(ensayos, ultimo, loQueSeHizo);
  if (!franja) return "";
  return renderToStaticMarkup(
    createElement(FranjaDeLaPlanilla, {
      franja,
      puedeEditar: true,
      reintentando: false,
      onReintentar: () => undefined,
    })
  );
}

beforeEach(() => {
  process.env.GOOGLE_SHEETS_ALIMENTACION_ID = "planilla-de-mentira";
  grilla = planilla(["8/7/2026"], ["8/7/2026"]);
  fallarEnLaEscritura = null;
  escrituras = 0;
});

describe("el freno del bloque que quedaría vacío", () => {
  /**
   * El camino real: se borra el último ensayo de Filler 2, así que esa fecha entra
   * como `puedenSacarse` —la persona acaba de pedirlo— y el escritor llega al freno
   * del molino vaciado, que es el que lleva el aviso largo.
   */
  async function elFrenoDelMolinoVaciado() {
    const quedan = [ensayo("Filler 1", "2026-07-08")];
    const resultado = await redibujarLaPlanilla(quedan, {
      puedenSacarse: [{ molino: "Filler 2", fecha: "2026-07-08" }],
    });
    return { quedan, resultado };
  }

  it("el aviso de no borrar las columnas a mano llega al HTML: es lo único que evita dejar la planilla imposible de redibujar", async () => {
    const { quedan, resultado } = await elFrenoDelMolinoVaciado();
    expect(resultado.ok).toBe(false);
    // Que el escritor lo diga es la precondición; lo que se prueba acá es que se dibuja.
    expect(resultado.ok === false && resultado.error).toContain("No conviene borrar esas columnas a mano");

    const html = dibujar(quedan, comoLoAnotaLaRuta(resultado));

    expect(html).toContain("No conviene borrar esas columnas a mano");
    expect(html).toContain("no se podría redibujar nada ni cargar un ensayo nuevo de ningún molino");
    // Y la salida que acá existe de verdad, que la hace una persona. **Una sola**: con el
    // molino sin ningún ensayo en el sistema no hay ninguna «fecha nueva» que escribir
    // encima de la vieja, así que ese camino no se ofrece (se comprueba en
    // `planilla/escribir.test.ts`).
    expect(html).toContain("volver a cargar en el sistema los ensayos que la planilla todavía muestra");
    expect(html).not.toContain("encima de la vieja");
  });

  it("nada de lo que dice la pantalla recomienda sacar esas columnas de la planilla", async () => {
    const { quedan, resultado } = await elFrenoDelMolinoVaciado();
    const html = dibujar(quedan, comoLoAnotaLaRuta(resultado));

    // La línea genérica del freno recomendaba «sacarlos de la planilla», que acá es
    // exactamente la acción que el aviso de arriba existe para impedir.
    expect(html).not.toMatch(/sacarlos de la planilla|sacarlas de la planilla/);
  });
});

describe("el freno de las fechas que sobran", () => {
  /** La planilla tiene el 25/11 de Filler 1 y el sistema no: el freno de siempre. */
  async function elFrenoDeSiempre() {
    grilla = planilla(["8/7/2026", "25/11/2026"], ["8/7/2026"]);
    const ensayos = [ensayo("Filler 1", "2026-07-08"), ensayo("Filler 2", "2026-07-08")];
    return { ensayos, resultado: await redibujarLaPlanilla(ensayos) };
  }

  it("también dibuja su detalle, que ahí sí manda a sacarlas de la planilla y no se contradice con nada", async () => {
    const { ensayos, resultado } = await elFrenoDeSiempre();
    const html = dibujar(ensayos, comoLoAnotaLaRuta(resultado));

    expect(html).toContain("volver a intentar tal cual está no lo arregla nunca");
    // Acá la recomendación es correcta —el bloque no se queda sin fechas— y es el
    // detalle quien la da, una sola vez.
    expect(html.match(/sacarlos de la planilla/g)).toHaveLength(1);
    // La fecha como la lee quien va a buscar esa columna en la planilla, no en ISO.
    expect(html).toContain("molino Filler 1, 25/11/2026");
  });
});

describe("el fallo: cuatro caminos distintos y una sola primera frase", () => {
  it("una escritura cortada a la mitad no dice que no se escribió nada", async () => {
    fallarEnLaEscritura = 2;
    const ensayos = [ensayo("Filler 1", "2026-07-08"), ensayo("Filler 2", "2026-07-08")];
    const resultado = await redibujarLaPlanilla(ensayos);
    expect(resultado.ok === false && resultado.error).toContain("quedó a medio redibujar");

    const html = dibujar(ensayos, comoLoAnotaLaRuta(resultado));

    expect(html).toContain("quedó a medio redibujar");
    // La frase de arriba decía lo contrario de lo que el detalle de abajo dice.
    expect(html).not.toMatch(/No se pudo escribir la planilla|La planilla no se pudo escribir/);
  });

  it("un fallo al leer la base tampoco se afirma como «no se escribió»: la frase vale para los cuatro caminos", () => {
    // Lo que devuelve `redibujarConLoQueHay` cuando la lectura de la base falla, y lo
    // que el reintento guarda cuando el que se cae es el navegador.
    for (const error of [
      "No se pudieron leer los ensayos para redibujar la planilla, así que no se escribió nada. fetch failed",
      "Failed to fetch",
    ]) {
      const html = dibujar([ensayo("Filler 1", "2026-07-08")], { ok: false, reintentable: true, error });
      expect(html).not.toMatch(/No se pudo escribir la planilla|La planilla no se pudo escribir/);
      expect(html).toContain(error);
    }
  });
});

describe("lo que se dice de los marcados cuando un guardado quedó a medias", () => {
  it("con un solo marcado no se lo acusa de ser el que quedó a medias: puede ser otro y la marca puede no haber llegado", () => {
    // El caso normal: ya había UN ensayo marcado por un fallo de Google anterior, y el
    // que acaba de quedar mezclado es otro. Hasta que la pantalla se refresque —o para
    // siempre, si la marca no entró— la lista nombra al sano y el mezclado no aparece.
    const html = dibujar(
      [{ ...ensayo("Filler 1", "2026-09-01"), sheets_pendiente: true }],
      null,
      { tipo: "a-medias", error: "El ensayo quedó inconsistente." }
    );

    expect(html).toContain("Marcados:");
    expect(html).not.toContain("El ensayo marcado es el que quedó a medias");
    expect(html).toMatch(/no (lo )?sabe|no puede decir/);
  });
});

describe("lo que se promete del botón cuando sólo queda la marca", () => {
  it("no promete que el botón diga cuál de esas dos es: puede contestar una tercera cosa", () => {
    const html = dibujar([{ ...ensayo("Filler 2", "2026-12-01"), sheets_pendiente: true }], null);

    expect(html).toContain("Probar de nuevo");
    expect(html).not.toContain("dice cuál de esas dos es");
  });
});
