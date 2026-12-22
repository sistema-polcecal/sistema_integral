import { describe, it, expect } from "vitest";
import { loQueSeEncontro } from "./loQueSeEncontro";

describe("loQueSeEncontro", () => {
  it("trae el texto de la ejecución", () => {
    expect(loQueSeEncontro([
      { observations: "Se cambió el rodamiento del lado motor", executed_at: "2026-12-18" },
    ])).toEqual([
      { texto: "Se cambió el rodamiento del lado motor", cuando: "2026-12-18" },
    ]);
  });

  it("no devuelve nada cuando no hay ejecuciones", () => {
    expect(loQueSeEncontro([])).toEqual([]);
    expect(loQueSeEncontro(null)).toEqual([]);
    expect(loQueSeEncontro(undefined)).toEqual([]);
  });

  /**
   * Medido el 22/12/2026: de las 171 ejecuciones con `work_order_id`, 134 no
   * tienen observación. Una orden registrada sin escribir nada no tiene que
   * dibujar un bloque vacío.
   */
  it("saltea las ejecuciones sin texto", () => {
    expect(loQueSeEncontro([
      { observations: null, executed_at: "2026-12-21" },
      { observations: "   ", executed_at: "2026-12-20" },
      { observations: "Se rotan martillos", executed_at: "2026-12-18" },
    ])).toEqual([{ texto: "Se rotan martillos", cuando: "2026-12-18" }]);
  });

  it("recorta los espacios de los bordes", () => {
    expect(loQueSeEncontro([{ observations: "  Se ajustó la cadena\n", executed_at: null }]))
      .toEqual([{ texto: "Se ajustó la cadena", cuando: null }]);
  });

  /**
   * EL DÍA ES EL DE ARGENTINA, Y ES LA TRAMPA DE ESTE ARCHIVO
   *
   * `executed_at` es `timestamptz` y el modal lo guarda como medianoche de
   * Argentina: las 37 ejecuciones con observación medidas el 22/12/2026 tienen
   * exactamente `03:00Z`. Mostrar los diez primeros caracteres funciona para
   * esas 37 y se rompe sola con la primera que se guarde de otra forma, así que
   * el instante se convierte y no se recorta.
   *
   * Y al revés: una fecha **pelada** no se convierte. `new Date("2026-12-18")`
   * es medianoche UTC, que en Argentina son las 21:00 del 17 — el mismo día de
   * menos que `fechaDeLaOT` evita no pasando por `Date`.
   */
  it("convierte el instante al día de Argentina", () => {
    expect(loQueSeEncontro([
      { observations: "Medianoche de Argentina", executed_at: "2026-12-18T03:00:00+00:00" },
    ])[0].cuando).toBe("2026-12-18");
  });

  it("no mueve una fecha que ya viene pelada", () => {
    expect(loQueSeEncontro([
      { observations: "Sin hora", executed_at: "2026-12-18" },
    ])[0].cuando).toBe("2026-12-18");
  });

  it("deja en null lo que no es una fecha, en vez de inventar un día", () => {
    expect(loQueSeEncontro([
      { observations: "Vaya a saber", executed_at: "cuando sea" },
    ])[0].cuando).toBe(null);
  });

  /**
   * LA MÁS RECIENTE ARRIBA, Y POR QUÉ IMPORTA
   *
   * La columna W de la planilla lleva **una sola** observación: la que escribió
   * el último registro, porque cada uno la reescribe entera. Así que la primera
   * de esta lista es la que alguien va a comparar contra la planilla. Ponerlas
   * en el orden en que PostgREST las devuelva haría que a veces coincida y a
   * veces no, que es peor que no mostrarlas.
   */
  it("pone la más reciente primero", () => {
    expect(loQueSeEncontro([
      { observations: "Primero se revisó", executed_at: "2026-12-10" },
      { observations: "Después se cambió", executed_at: "2026-12-14" },
    ]).map((o) => o.texto)).toEqual(["Después se cambió", "Primero se revisó"]);
  });

  /**
   * Hoy ninguna ejecución de una OT tiene `executed_at` en null —medido sobre
   * las 171—, pero la columna lo permite y el modal de registrar el trabajo
   * exige la fecha recién desde el 16/11/2026. Una sin fecha no puede
   * ordenarse, así que va al final en vez de desordenar a las que sí la tienen.
   */
  it("manda al final las que no tienen fecha, sin perderlas", () => {
    expect(loQueSeEncontro([
      { observations: "Sin fecha", executed_at: null },
      { observations: "Con fecha", executed_at: "2026-12-14" },
    ]).map((o) => o.texto)).toEqual(["Con fecha", "Sin fecha"]);
  });

  /**
   * Dos registros el mismo día: el orden tiene que ser el mismo en cada carga
   * de la pantalla. Un `sort` sobre un empate no reordena —el de JS es estable
   * desde ES2019— y lo que entra es lo que la consulta ordenó.
   */
  it("conserva el orden de llegada cuando la fecha empata", () => {
    expect(loQueSeEncontro([
      { observations: "La primera", executed_at: "2026-12-14" },
      { observations: "La segunda", executed_at: "2026-12-14" },
    ]).map((o) => o.texto)).toEqual(["La primera", "La segunda"]);
  });

  /**
   * `executed_at` es `timestamptz`, así que llega con hora y zona. Comparar
   * «2026-12-14T03:00:00+00:00» con «2026-12-14» como texto diría que el
   * segundo es menor, y las dos son del mismo día.
   */
  it("ordena bien aunque una traiga la hora y la otra no", () => {
    expect(loQueSeEncontro([
      { observations: "La del 14", executed_at: "2026-12-14" },
      { observations: "La del 18", executed_at: "2026-12-18T03:00:00+00:00" },
    ]).map((o) => o.texto)).toEqual(["La del 18", "La del 14"]);
  });
});
