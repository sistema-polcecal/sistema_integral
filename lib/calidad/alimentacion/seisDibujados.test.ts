import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TAMICES } from "./tamices";
import type { EnsayoDeLaBase } from "./consultas";
import type { Molino } from "./tipos";

/**
 * La pantalla de alimentación **dibujada**: los seis números y los encabezados de
 * la tabla de cada molino, tal como los lee una persona.
 *
 * **No es una plantilla para probar componentes**, por el mismo motivo que
 * `franjaDibujada.test.ts` y `lib/mantenimiento/historialDeLaOT.test.ts`: lo que
 * esta pantalla *decide* vive en `pantalla.ts` y se prueba ahí. Lo que ningún test
 * de `lib/` podía ver son las dos cosas que justifican este archivo, y las dos son
 * de cableado:
 *
 *  - que la línea de procedencia de los seis —cuántos de los ensayos promediados
 *    tienen algo para revisar— **se dibuje**. La hermana de este defecto ya pasó en
 *    esta rama: `detalle` de la franja se calculaba bien y se dibujaba sólo en la
 *    otra variante, y un test sobre la constante no lo habría atrapado porque la
 *    constante estaba bien;
 *  - que los botones de cada columna actúen sobre **el ensayo de esa columna**.
 *    La columna se dibujaba desde `tabla.columnas` y los botones se cableaban desde
 *    un segundo arreglo filtrado aparte, con el índice como único puente: dos
 *    listas que hoy coinciden y que nada obliga a coincidir. Por eso los botones
 *    llevan un `aria-label` con la fecha del ensayo sobre el que van a actuar, que
 *    es lo que vuelve visible —en el HTML, no en un comentario— que son el mismo.
 *
 * Sólo se mira el HTML que sale; nunca los clics.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("@/components/ConfirmProvider", () => ({ useConfirm: () => async () => false }));

import { losSeisPorMolino, MOLINOS, tablaDeUnMolino, type TablaDeUnMolino } from "./pantalla";
import AlimentacionClient from "@/app/(app)/calidad/ensayos/alimentacion/AlimentacionClient";

/**
 * Un ensayo con los doce tamices pesados. `pasante` dice cuánto se deja sin pesar:
 * en negativo, lo retenido supera la muestra y el ensayo queda «para revisar».
 */
function ensayo(molino: Molino, fecha: string, { pasante = 10 } = {}): EnsayoDeLaBase {
  const porTamiz = (100 - pasante) / TAMICES.length;
  return {
    id: `${molino}|${fecha}`,
    molino,
    fecha,
    muestra_inicial_g: 100,
    observaciones: null,
    retenidos: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, retenido_g: porTamiz })),
    sheets_pendiente: false,
  };
}

function dibujar(ensayos: EnsayoDeLaBase[], tablas?: Record<Molino, TablaDeUnMolino>): string {
  return renderToStaticMarkup(
    createElement(AlimentacionClient, {
      ensayos,
      losSeis: losSeisPorMolino(ensayos),
      tablas:
        tablas ??
        (Object.fromEntries(
          MOLINOS.map((m) => [m, tablaDeUnMolino(ensayos.filter((e) => e.molino === m))])
        ) as Record<Molino, TablaDeUnMolino>),
      puedeEditar: true,
      hoy: "2026-12-09",
    })
  );
}

/** El HTML sin etiquetas ni entidades, que es lo que una persona termina leyendo. */
function comoSeLee(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#xB7;|&middot;/g, "·")
    .replace(/\s+/g, " ")
    .trim();
}

describe("los seis números dibujados", () => {
  it("dicen cuántos de los ensayos promediados tienen algo para revisar", () => {
    const texto = comoSeLee(
      dibujar([
        ensayo("Filler 1", "2026-07-08"),
        ensayo("Filler 1", "2026-09-23", { pasante: -8 }),
        ensayo("Filler 2", "2026-07-08"),
      ])
    );
    expect(texto).toContain("1 de 2 ensayos promediados tiene algo para revisar");
  });

  it("no dicen nada cuando los ensayos promediados están todos sanos", () => {
    const texto = comoSeLee(dibujar([ensayo("Filler 1", "2026-07-08"), ensayo("Filler 2", "2026-07-08")]));
    expect(texto).not.toContain("para revisar");
  });

  /**
   * Es la razón de ser de la línea: los seis suman 100 por construcción —la arena
   * es el complemento—, así que no pueden delatar un ensayo que devolvió más de lo
   * que se le dio (no que lo resistan: medido el 09/12/2026, de a uno sobre 16 de
   * Filler 1 y 15 de Filler 2, mueve hasta 0,97 y 1,18 puntos). Sin la línea, la
   * única superficie que mira gerencia es la única que no puede mostrarlo.
   */
  it("nombran los dos molinos cuando los dos tienen algo para revisar", () => {
    const texto = comoSeLee(
      dibujar([
        ensayo("Filler 1", "2026-07-08"),
        ensayo("Filler 1", "2026-09-23", { pasante: -8 }),
        ensayo("Filler 2", "2026-07-08", { pasante: -1 }),
      ])
    );
    expect(texto).toContain("molino Filler 1: 1 de 2 ensayos promediados tiene algo para revisar");
    expect(texto).toContain("molino Filler 2: 1 de 1 ensayo promediado tiene algo para revisar");
  });

  /**
   * Se pidió explícitamente: los seis no se comparan con nada, así que acá no hay
   * límites, alertas ni colores de umbral. Esta línea dice de dónde salen los
   * números y no emite ningún juicio sobre ellos.
   */
  it("no pinta la línea de ningún color ni la llama alerta", () => {
    const html = dibujar([ensayo("Filler 1", "2026-07-08", { pasante: -8 }), ensayo("Filler 2", "2026-07-08")]);
    const donde = html.indexOf("ensayos promediados");
    const linea = html.slice(html.lastIndexOf("<p", donde), html.indexOf("</p>", donde));
    expect(linea).not.toMatch(/role="alert"|text-red-|text-amber-|bg-red-|bg-amber-/);
  });
});

describe("los botones de cada columna", () => {
  /**
   * El caso que el índice no sobrevive: `tabla.columnas` en un orden y la lista de
   * ensayos en otro. Hoy no pasa —las dos salen del mismo filtro—, y el día que
   * pase no habría error ninguno: «Borrar» se llevaría el ensayo de al lado.
   */
  it("nombran el ensayo de su propia columna aunque las dos listas estén en otro orden", () => {
    const uno = ensayo("Filler 1", "2026-07-08");
    const dos = ensayo("Filler 1", "2026-09-23");
    const deFiller2 = ensayo("Filler 2", "2026-07-08");
    // La tabla, al revés de como vienen los ensayos.
    const tablas = {
      "Filler 1": tablaDeUnMolino([dos, uno]),
      "Filler 2": tablaDeUnMolino([deFiller2]),
    } as Record<Molino, TablaDeUnMolino>;

    const html = dibujar([uno, dos, deFiller2], tablas);
    // En el HTML, el encabezado de cada columna trae su fecha y después sus botones.
    const columnaDeLa23 = html.slice(html.indexOf("23/09/2026"), html.indexOf("08/07/2026"));
    expect(columnaDeLa23).toContain('aria-label="Corregir el ensayo de molino Filler 1 del 23/09/2026"');
    expect(columnaDeLa23).toContain('aria-label="Borrar el ensayo de molino Filler 1 del 23/09/2026"');
    expect(columnaDeLa23).not.toContain("08/07/2026");
  });

  it("no se dibujan cuando no se puede editar", () => {
    const html = renderToStaticMarkup(
      createElement(AlimentacionClient, {
        ensayos: [ensayo("Filler 1", "2026-07-08"), ensayo("Filler 2", "2026-07-08")],
        losSeis: losSeisPorMolino([ensayo("Filler 1", "2026-07-08"), ensayo("Filler 2", "2026-07-08")]),
        tablas: Object.fromEntries(
          MOLINOS.map((m) => [m, tablaDeUnMolino([ensayo(m, "2026-07-08")])])
        ) as Record<Molino, TablaDeUnMolino>,
        puedeEditar: false,
        hoy: "2026-12-09",
      })
    );
    expect(html).not.toContain("aria-label=\"Borrar el ensayo");
  });
});
