import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/core/calendar", () => ({
  crearEvento: vi.fn(),
  actualizarEvento: vi.fn(),
  restaurarEvento: vi.fn(),
  borrarEvento: vi.fn(),
  leerEvento: vi.fn(),
}));

import {
  crearEvento, actualizarEvento, restaurarEvento, borrarEvento, leerEvento,
} from "@/lib/core/calendar";
import {
  escribirEnGoogle, columnasDespuesDeEscribir, advertenciaDeLaEscritura, destrabar, parPendiente, parDivergencia, parEscrito, avisoDeUnBorradoFallido, columnasDeUnBorradoFallido, type FilaDivergida, type FilaParaGoogle,
} from "./escribirEnGoogle";

const EVENTO = {
  id: "0123456789abcdef0123456789abcdef",
  titulo: "Reunión de mantenimiento",
  inicio: "2026-11-03T08:00:00",
  fin: "2026-11-03T09:30:00",
  invitados: ["ana@polcecal.com"],
};

const FILA = {
  casilla: "mantenimiento@polcecal.com",
  google_event_id: null as string | null,
  inicio: "2026-11-03T11:00:00+00:00",
  fin: "2026-11-03T12:30:00+00:00",
  // Sin OT: es el alta a mano de la Agenda, donde Google SÍ avisa.
  ot_id: null as string | null,
  // Lo que trae toda fila desde que la columna es obligatoria. En una de
  // persona es siempre `null` y no decide nada: `conLaVentana` corta antes por
  // `ot_id`.
  repite_hasta: null as string | null,
};

/** La misma fila, pero nacida de una OT: ahí Google no tiene que avisar. */
const FILA_DE_OT = { ...FILA, ot_id: "11111111-1111-4111-8111-111111111111" };

/** Lo que Google devuelve: con offset, que es lo que hay que guardar. */
const ENGOOGLE = {
  id: EVENTO.id,
  inicio: "2026-11-03T08:00:00-03:00",
  fin: "2026-11-03T09:30:00-03:00",
  cancelado: false,
  titulo: EVENTO.titulo,
  invitados: [{ email: "ana@polcecal.com" }],
};

beforeEach(() => {
  vi.mocked(crearEvento).mockReset();
  vi.mocked(actualizarEvento).mockReset();
  vi.mocked(restaurarEvento).mockReset();
  vi.mocked(borrarEvento).mockReset();
  vi.mocked(leerEvento).mockReset();
});

describe("a quién avisa Google", () => {
  // Lo que se fija acá es el pedido del 12/11/2026: una OT que entra sola al
  // calendario no le manda correo ni hace sonar el celular a cuatro casillas.
  // Lo que NO cambia: el evento se crea igual y los invitados siguen estando.
  // Por eso los tests miran el cuarto argumento y no la lista de invitados.

  it("el evento de una OT se escribe sin avisarle a los invitados", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", FILA_DE_OT, EVENTO);
    expect(crearEvento).toHaveBeenCalledWith(FILA_DE_OT.casilla, expect.anything(), "none");
  });

  it("el evento que creó una persona sí les avisa: invitar sin avisar no sirve", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", FILA, EVENTO);
    expect(crearEvento).toHaveBeenCalledWith(FILA.casilla, expect.anything(), "all");
  });

  it("mover el evento de una OT tampoco avisa", async () => {
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("actualizar", { ...FILA_DE_OT, google_event_id: "abc12" }, EVENTO);
    expect(actualizarEvento).toHaveBeenCalledWith(
      FILA_DE_OT.casilla, "abc12", expect.anything(), "none"
    );
  });

  it("borrar el evento de una OT no manda la cancelación", async () => {
    await escribirEnGoogle("borrar", { ...FILA_DE_OT, google_event_id: "abc12" });
    expect(borrarEvento).toHaveBeenCalledWith(FILA_DE_OT.casilla, "abc12", "none");
  });

  it("resucitar el evento de una OT no reenvía la invitación", async () => {
    // `restaurar` es el único camino que revive un evento que alguien borró en
    // Google, y pasa por la ruta de destrabar: sin esto, destrabar una OT le
    // volvía a tocar el timbre a las cuatro casillas.
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("restaurar", { ...FILA_DE_OT, google_event_id: "abc12" }, EVENTO);
    expect(restaurarEvento).toHaveBeenCalledWith(
      FILA_DE_OT.casilla, "abc12", expect.anything(), "none"
    );
  });

  it("borrar un evento de una persona sí manda la cancelación", async () => {
    await escribirEnGoogle("borrar", { ...FILA, google_event_id: "abc12" });
    expect(borrarEvento).toHaveBeenCalledWith(FILA.casilla, "abc12", "all");
  });
});

describe("la ventana de una OT: Google repite el evento y calla el recordatorio", () => {
  // 4 apariciones: martes 03/11 a viernes 06/11 (ningún domingo en medio).
  const VENTANA = { ...FILA_DE_OT, repite_hasta: "2026-11-06" };
  const REGLA = ["RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=4"];
  const conId = { ...VENTANA, google_event_id: EVENTO.id };

  /** Lo que `escribirEnGoogle` le entregó a la función de Google, que es lo que viaja en el cuerpo. */
  const enviado = (llamada: { mock: { calls: unknown[][] } }, n: number) =>
    llamada.mock.calls[0][n] as { repeticion?: string[] | null; recordatorioPropio?: boolean };

  it("una ventana manda su RRULE a Google", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", VENTANA, EVENTO);
    expect(enviado(vi.mocked(crearEvento), 1).repeticion).toEqual(REGLA);
  });

  it("un evento repetido va sin el recordatorio del día", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", VENTANA, EVENTO);
    expect(enviado(vi.mocked(crearEvento), 1).recordatorioPropio).toBe(false);
  });

  it("un evento de OT que no se repite pide su recordatorio, explícito", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", { ...FILA_DE_OT, repite_hasta: null }, EVENTO);
    const e = enviado(vi.mocked(crearEvento), 1);
    expect(e.repeticion).toBeNull();
    expect(e.recordatorioPropio).toBe(true);
  });

  it("una OT que DEJÓ de repetir vuelve a tener recordatorio en el mismo PATCH que borra la regla", async () => {
    // Una postergación que colapsa la ventana: sin el `true`, el `false` anterior
    // quedaría pegado y nada en el evento lo revelaría.
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("actualizar", { ...conId, repite_hasta: null }, EVENTO);
    const e = enviado(vi.mocked(actualizarEvento), 2);
    expect(e.repeticion).toBeNull();
    expect(e.recordatorioPropio).toBe(true);
  });

  it("una ventana de un solo día no es una repetición", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", { ...FILA_DE_OT, repite_hasta: "2026-11-03" }, EVENTO);
    const e = enviado(vi.mocked(crearEvento), 1);
    expect(e.repeticion).toBeNull();
    expect(e.recordatorioPropio).toBe(true);
  });

  it("el evento que creó una persona nunca pierde su recordatorio", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", { ...FILA, repite_hasta: "2026-11-06" }, EVENTO);
    expect(enviado(vi.mocked(crearEvento), 1).recordatorioPropio).toBeUndefined();
    expect(enviado(vi.mocked(crearEvento), 1).repeticion).toBeUndefined();
    vi.mocked(crearEvento).mockClear();
    // `repite_hasta: null` es lo que traerá toda fila de persona cuando el select lo pida: ni
    // la regla ni el recordatorio viajan, porque `recurrence: []` borraría la repetición que
    // alguien le puso a su propio evento desde Google.
    await escribirEnGoogle("crear", { ...FILA, repite_hasta: null }, EVENTO);
    expect(enviado(vi.mocked(crearEvento), 1).recordatorioPropio).toBeUndefined();
    expect(enviado(vi.mocked(crearEvento), 1).repeticion).toBeUndefined();
  });

  it("una fila sin la columna no se lee como «no se repite»: la guarda de runtime la deja quieta", async () => {
    // **El tipo ya no permite esto** (`repite_hasta` es obligatorio desde que tres
    // caminos la omitieron sin que `tsc` lo viera), así que se fuerza: lo que se
    // ejercita es la guarda que queda si una fila llega de un `select` que no pidió
    // la columna. `recurrence: []` en un PATCH le sacaría la repetición a un evento
    // que la tiene, y no poder saberlo no es «no se repite».
    const sinLaColumna = { ...FILA_DE_OT, google_event_id: EVENTO.id, repite_hasta: undefined };
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("actualizar", sinLaColumna as unknown as FilaParaGoogle, EVENTO);
    expect(enviado(vi.mocked(actualizarEvento), 2).repeticion).toBeUndefined();
  });

  it("el PUT de restaurar lleva la repetición: un reintento no se la puede comer", async () => {
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("restaurar", conId, EVENTO);
    const e = enviado(vi.mocked(restaurarEvento), 2);
    expect(e.repeticion).toEqual(REGLA);
    expect(e.recordatorioPropio).toBe(false);
  });

  it("crear que se encuentra con el id ya tomado (409) pisa con el PUT y también la lleva", async () => {
    vi.mocked(crearEvento).mockResolvedValue({ ...ENGOOGLE, yaEstaba: true });
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", VENTANA, EVENTO);
    const e = enviado(vi.mocked(restaurarEvento), 2);
    expect(e.repeticion).toEqual(REGLA);
    expect(e.recordatorioPropio).toBe(false);
  });

  it("un inicio ilegible no se lee como «dura un día»: la repetición no se toca", async () => {
    // `recurrence: []` borraría la repetición; no poder leer el inicio no es «no se repite».
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("actualizar", conId, { ...EVENTO, inicio: "no es una fecha" });
    const e = enviado(vi.mocked(actualizarEvento), 2);
    expect(e.repeticion).toBeUndefined();
    expect(e.recordatorioPropio).toBeUndefined();
  });

  it("mover el día de arranque recalcula la cuenta sobre el inicio nuevo", async () => {
    // El evento arranca el sábado 07/11 y la ventana llega al martes 10/11: sábado, lunes y
    // martes = 3 apariciones (el domingo 08/11 no cuenta).
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle(
      "actualizar",
      { ...conId, repite_hasta: "2026-11-10" },
      { ...EVENTO, inicio: "2026-11-07T08:00:00", fin: "2026-11-07T09:30:00" }
    );
    expect(enviado(vi.mocked(actualizarEvento), 2).repeticion).toEqual([
      "RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=3",
    ]);
  });
});

describe("escribirEnGoogle — crear", () => {
  it("al crear devuelve el id de Google y lo que se escribió", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    const r = await escribirEnGoogle("crear", FILA, EVENTO);
    expect(r).toEqual({
      google_event_id: EVENTO.id,
      inicio_escrito: "2026-11-03T08:00:00-03:00",
      fin_escrito: "2026-11-03T09:30:00-03:00",
    });
  });

  it("lo escrito es lo que Google devolvió y no lo que se mandó", async () => {
    // Se manda sin offset y vuelve con offset: guardar lo mandado haría que el
    // eco de la propia escritura saliera como un cambio de otra persona.
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    const r = await escribirEnGoogle("crear", FILA, EVENTO);
    expect(r.inicio_escrito).not.toBe(EVENTO.inicio);
    expect(r.inicio_escrito).toBe(ENGOOGLE.inicio);
  });

  it("crea con el id propio, que es lo que lo hace reintentable", async () => {
    vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", FILA, EVENTO);
    expect(vi.mocked(crearEvento).mock.calls[0][1].id).toBe(EVENTO.id);
  });

  it("un fallo de Google vuelve como pendiente con el texto de Google sin traducir", async () => {
    vi.mocked(crearEvento).mockRejectedValue(
      new Error("Google no dio acceso al calendario. Google dijo: Forbidden For Non Organizer")
    );
    const r = await escribirEnGoogle("crear", FILA, EVENTO);
    expect(r.pendiente).toContain("Google dijo: Forbidden For Non Organizer");
    expect(r.pendiente).not.toMatch(/no se pudo guardar/i);
  });

  it("un fallo no deja inicio_escrito a medias", async () => {
    vi.mocked(crearEvento).mockRejectedValue(new Error("Google OAuth: unauthorized_client"));
    const r = await escribirEnGoogle("crear", FILA, EVENTO);
    expect(r).not.toHaveProperty("inicio_escrito");
    expect(r).not.toHaveProperty("fin_escrito");
    expect(r).not.toHaveProperty("google_event_id");
  });

  it("un fallo no tira: lo que no es un Error también vuelve como pendiente", async () => {
    vi.mocked(crearEvento).mockRejectedValue("se cayó la red");
    await expect(escribirEnGoogle("crear", FILA, EVENTO)).resolves.toEqual({ pendiente: "se cayó la red" });
  });

  describe("crear cuando el id ya existía vivo (`yaEstaba`)", () => {
    // `crearEvento` ante un 409 devuelve el evento que había SIN aplicarle el
    // cuerpo nuevo y lo marca `yaEstaba`. Darlo por bueno dejaba la fila y
    // Google distintos para siempre: `inicio_escrito` con lo viejo de Google,
    // sin divergencia y sin pendiente.
    const yaEstaba = {
      ...ENGOOGLE,
      inicio: "2026-11-03T07:00:00-03:00",
      fin: "2026-11-03T08:30:00-03:00",
      yaEstaba: true as const,
    };

    it("pisa con el PUT y anota lo que devolvió el PUT, no lo viejo", async () => {
      vi.mocked(crearEvento).mockResolvedValue(yaEstaba);
      vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
      const r = await escribirEnGoogle("crear", FILA, EVENTO);
      expect(restaurarEvento).toHaveBeenCalledOnce();
      expect(r.inicio_escrito).toBe(ENGOOGLE.inicio);
      expect(r.inicio_escrito).not.toBe("2026-11-03T07:00:00-03:00");
    });

    it("pisa aunque se vea idéntico: lo que no se ve (descripción, lugar) puede haber cambiado", async () => {
      // El caso que una comparación incompleta daba por bueno: horario, título e
      // invitados iguales, y sólo cambió la descripción.
      vi.mocked(crearEvento).mockResolvedValue({ ...ENGOOGLE, yaEstaba: true });
      vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
      await escribirEnGoogle("crear", FILA, { ...EVENTO, descripcion: "La nueva" });
      expect(restaurarEvento).toHaveBeenCalledOnce();
      expect(vi.mocked(restaurarEvento).mock.calls[0][2].descripcion).toBe("La nueva");
    });

    it("un alta nueva no paga el PUT ni manda un segundo aviso", async () => {
      vi.mocked(crearEvento).mockResolvedValue(ENGOOGLE);
      await escribirEnGoogle("crear", FILA, EVENTO);
      expect(restaurarEvento).not.toHaveBeenCalled();
    });

    it("si el PUT falla por excepción vuelve el pendiente con lo que dijo Google y con el id de Google", async () => {
      vi.mocked(crearEvento).mockResolvedValue(yaEstaba);
      vi.mocked(restaurarEvento).mockRejectedValue(new Error("Google dijo: 500"));
      const r = await escribirEnGoogle("crear", FILA, EVENTO);
      expect(r.pendiente).toContain("Google dijo: 500");
      expect(r.google_event_id).toBe(EVENTO.id);
      expect(r).not.toHaveProperty("inicio_escrito");
    });

    it("el otro fallo del PUT, el del cancelado, también devuelve el id de Google", async () => {
      vi.mocked(crearEvento).mockResolvedValue(yaEstaba);
      vi.mocked(restaurarEvento).mockResolvedValue({ ...ENGOOGLE, cancelado: true });
      const r = await escribirEnGoogle("crear", FILA, EVENTO);
      expect(r.pendiente).toMatch(/cancelado/);
      expect(r.google_event_id).toBe(EVENTO.id);
    });

    it("si el crear falla no sigue con el PUT", async () => {
      vi.mocked(crearEvento).mockRejectedValue(new Error("Google dijo: 403"));
      const r = await escribirEnGoogle("crear", FILA, EVENTO);
      expect(r.pendiente).toContain("403");
      expect(restaurarEvento).not.toHaveBeenCalled();
    });
  });

  it("si el id ya estaba y Google lo tiene borrado, lo restaura", async () => {
    // Google reserva el id también de un evento borrado: el 409 de un reintento
    // trae uno cancelado, y lo que se pidió es un evento vivo.
    vi.mocked(crearEvento).mockResolvedValue({ ...ENGOOGLE, cancelado: true });
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    const r = await escribirEnGoogle("crear", FILA, EVENTO);
    expect(restaurarEvento).toHaveBeenCalledOnce();
    expect(r.inicio_escrito).toBe(ENGOOGLE.inicio);
  });

  it("una respuesta sin horario no anota la mitad: es un pendiente", async () => {
    vi.mocked(crearEvento).mockResolvedValue({ ...ENGOOGLE, inicio: "" });
    const r = await escribirEnGoogle("crear", FILA, EVENTO);
    expect(r.pendiente).toMatch(/sin horario/);
    expect(r).not.toHaveProperty("inicio_escrito");
    expect(r).not.toHaveProperty("fin_escrito");
  });
});

describe("escribirEnGoogle — actualizar, restaurar y borrar", () => {
  const conId = { ...FILA, google_event_id: EVENTO.id };

  it("actualizar anota lo que Google devolvió", async () => {
    vi.mocked(actualizarEvento).mockResolvedValue({ ...ENGOOGLE, inicio: "2026-11-03T09:00:00-03:00" });
    const r = await escribirEnGoogle("actualizar", conId, EVENTO);
    expect(r.inicio_escrito).toBe("2026-11-03T09:00:00-03:00");
  });

  it("actualizar sobre un evento borrado no es una escritura: es una divergencia", async () => {
    // El PATCH sobre un borrado contesta 200 y lo deja cancelado (medido).
    vi.mocked(actualizarEvento).mockResolvedValue({ ...ENGOOGLE, cancelado: true });
    const r = await escribirEnGoogle("actualizar", conId, EVENTO);
    expect(r.divergencia).toBe("borrado");
    expect(r).not.toHaveProperty("inicio_escrito");
    expect(r.pendiente).toBeUndefined();
  });

  it("actualizar sin id en Google no llama a Google", async () => {
    const r = await escribirEnGoogle("actualizar", FILA, EVENTO);
    expect(r.pendiente).toBeTruthy();
    expect(actualizarEvento).not.toHaveBeenCalled();
  });

  it("restaurar usa el PUT y anota lo escrito", async () => {
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    const r = await escribirEnGoogle("restaurar", conId, EVENTO);
    expect(restaurarEvento).toHaveBeenCalledOnce();
    expect(actualizarEvento).not.toHaveBeenCalled();
    expect(r.inicio_escrito).toBe(ENGOOGLE.inicio);
  });

  it("restaurar que Google devuelve cancelado es un fallo, no un éxito", async () => {
    vi.mocked(restaurarEvento).mockResolvedValue({ ...ENGOOGLE, cancelado: true });
    const r = await escribirEnGoogle("restaurar", conId, EVENTO);
    expect(r.pendiente).toMatch(/cancelado/);
    expect(r).not.toHaveProperty("inicio_escrito");
  });

  it("borrar no devuelve nada que anotar y un fallo vuelve como pendiente", async () => {
    vi.mocked(borrarEvento).mockResolvedValueOnce(undefined);
    await expect(escribirEnGoogle("borrar", conId)).resolves.toEqual({});

    vi.mocked(borrarEvento).mockRejectedValueOnce(new Error("Google dijo: 500 backendError"));
    const r = await escribirEnGoogle("borrar", conId);
    expect(r.pendiente).toContain("backendError");
  });
});

describe("columnasDespuesDeEscribir", () => {
  const ahora = "2026-11-02T15:00:00.000Z";

  it("una escritura buena anota lo escrito y limpia el pendiente, los dos del par", () => {
    const c = columnasDespuesDeEscribir(
      { google_event_id: "abc", inicio_escrito: ENGOOGLE.inicio, fin_escrito: ENGOOGLE.fin },
      ahora
    );
    expect(c).toMatchObject({
      google_event_id: "abc",
      inicio_escrito: ENGOOGLE.inicio,
      fin_escrito: ENGOOGLE.fin,
      google_pendiente: null,
      google_pendiente_el: null,
    });
  });

  it("un fallo anota el pendiente con su fecha y no toca lo escrito", () => {
    const c = columnasDespuesDeEscribir({ pendiente: "Google dijo: 403" }, ahora);
    expect(c).toEqual({ google_pendiente: "Google dijo: 403", google_pendiente_el: ahora });
  });

  it("una divergencia anota los dos del par y limpia el pendiente", () => {
    const c = columnasDespuesDeEscribir({ google_event_id: "abc", divergencia: "borrado" }, ahora);
    expect(c.divergencia).toBe("borrado");
    expect(c.divergencia_el).toBe(ahora);
    expect(c.google_pendiente).toBeNull();
    expect(c.google_pendiente_el).toBeNull();
    expect(c).not.toHaveProperty("inicio_escrito");
  });

  it("nunca deja un par a medias", () => {
    const casos = [
      { pendiente: "x" },
      { divergencia: "movido" as const },
      { inicio_escrito: ENGOOGLE.inicio, fin_escrito: ENGOOGLE.fin },
      {},
    ];
    for (const r of casos) {
      const c = columnasDespuesDeEscribir(r, ahora);
      for (const [a, b] of [["google_pendiente", "google_pendiente_el"], ["divergencia", "divergencia_el"]]) {
        if (a in c || b in c) expect(c[a] === null).toBe(c[b] === null);
      }
    }
  });
});

describe("los tres pares atados por un check", () => {
  const ahora = "2026-11-02T15:00:00.000Z";
  const PARES = [
    ["google_pendiente", "google_pendiente_el"],
    ["divergencia", "divergencia_el"],
    ["inicio_escrito", "fin_escrito"],
  ];
  /** Lo que la base exige: de cada par, las dos columnas en null o las dos con valor. */
  function paresEnOrden(c: Record<string, unknown>) {
    for (const [a, b] of PARES) {
      if (!(a in c) && !(b in c)) continue;
      expect(a in c && b in c, `${a}/${b} no van juntas`).toBe(true);
      expect(c[a] === null, `${a}/${b} no están las dos en null o las dos con valor`).toBe(c[b] === null);
    }
  }

  it("parPendiente, parDivergencia y parEscrito escriben el par entero", () => {
    paresEnOrden(parPendiente("Google dijo: 403", ahora));
    paresEnOrden(parPendiente(null, ahora));
    paresEnOrden(parDivergencia("movido", ahora));
    paresEnOrden(parDivergencia(null, ahora));
    paresEnOrden(parEscrito("a", "b"));
  });

  it("un pendiente vacío no se pierde: se anota con un texto", () => {
    expect(parPendiente("", ahora)).toEqual({
      google_pendiente: "Google falló sin dar un mensaje",
      google_pendiente_el: ahora,
    });
  });

  it("anotar sólo un lado de lo escrito no escribe ninguno", () => {
    expect(parEscrito("a", undefined)).toEqual({});
    expect(parEscrito(undefined, "b")).toEqual({});
    expect(parEscrito("", "b")).toEqual({});
  });

  it("un error de Google sin mensaje igual vuelve como pendiente", async () => {
    vi.mocked(crearEvento).mockRejectedValue(new Error(""));
    const r = await escribirEnGoogle("crear", FILA, EVENTO);
    expect(r.pendiente).toBeTruthy();
    expect(columnasDespuesDeEscribir(r, ahora).google_pendiente_el).toBe(ahora);
  });

  it("ninguna combinación de resultado deja un par a medias", () => {
    const resultados = [
      {},
      { pendiente: "x" },
      { pendiente: "" },
      { divergencia: "borrado" as const },
      { inicio_escrito: "a", fin_escrito: "b" },
      { inicio_escrito: "a" },
      { fin_escrito: "b" },
      { google_event_id: "g", inicio_escrito: "a", fin_escrito: "b" },
    ];
    for (const r of resultados) paresEnOrden(columnasDespuesDeEscribir(r, ahora));
  });

  it("destrabar deja los tres pares enteros, en los dos caminos", async () => {
    const fila: FilaDivergida = { ...FILA, google_event_id: EVENTO.id, divergencia: "movido" };
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    const a = await destrabar("reescribir", fila, EVENTO);
    vi.mocked(leerEvento).mockResolvedValue(ENGOOGLE);
    const b = await destrabar("aceptar", fila, EVENTO);
    vi.mocked(actualizarEvento).mockRejectedValue(new Error("Google dijo: 500"));
    const c = await destrabar("reescribir", fila, EVENTO);
    for (const r of [a, b, c]) {
      const columnas = r.ok ? r.columnas : r.columnas;
      expect(columnas).toBeDefined();
      paresEnOrden(columnas!);
    }
  });
});

describe("advertenciaDeLaEscritura", () => {
  it("si quedó pendiente lo dice, con lo que dijo Google", () => {
    const a = advertenciaDeLaEscritura({ pendiente: "Google dijo: 503 backendError" }, "El evento");
    expect(a).toMatch(/no llegó a Google/);
    expect(a).toContain("503 backendError");
  });
  it("si el evento estaba borrado dice que sigue invisible", () => {
    expect(advertenciaDeLaEscritura({ divergencia: "borrado" }, "El cambio")).toMatch(/invisible/);
  });
  it("si salió bien no dice nada", () => {
    expect(advertenciaDeLaEscritura({ inicio_escrito: "a", fin_escrito: "b" }, "El evento")).toBeNull();
  });
});

describe("destrabar", () => {
  const movida: FilaDivergida = { ...FILA, google_event_id: EVENTO.id, divergencia: "movido" };
  const borrada: FilaDivergida = { ...movida, divergencia: "borrado" };

  it("destrabar reescribiendo deja lo del SdG y limpia la divergencia", async () => {
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    const r = await destrabar("reescribir", movida, EVENTO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.columnas).toMatchObject({
      divergencia: null,
      divergencia_el: null,
      google_pendiente: null,
      google_pendiente_el: null,
      inicio_escrito: ENGOOGLE.inicio,
      fin_escrito: ENGOOGLE.fin,
    });
    // `inicio`/`fin` son lo del SdG y no se tocan.
    expect(r.columnas).not.toHaveProperty("inicio");
    expect(r.columnas).not.toHaveProperty("fin");
  });

  it("reescribir sobre un borrado usa restaurarEvento y nunca actualizarEvento", async () => {
    // El PATCH sobre un borrado dice que funcionó y deja el evento invisible.
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    const r = await destrabar("reescribir", borrada, EVENTO);
    expect(r.ok).toBe(true);
    expect(restaurarEvento).toHaveBeenCalledOnce();
    expect(actualizarEvento).not.toHaveBeenCalled();
  });

  it("reescribir un movido que mientras tanto lo borraron lo restaura", async () => {
    vi.mocked(actualizarEvento).mockResolvedValue({ ...ENGOOGLE, cancelado: true });
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    const r = await destrabar("reescribir", movida, EVENTO);
    expect(r.ok).toBe(true);
    expect(restaurarEvento).toHaveBeenCalledOnce();
  });

  it("si la reescritura falla no destraba y guarda lo que dijo Google", async () => {
    vi.mocked(restaurarEvento).mockRejectedValue(new Error("Google dijo: 403 forbiddenForNonOrganizer"));
    const r = await destrabar("reescribir", borrada, EVENTO);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.estado).toBe(502);
    expect(r.error).toContain("forbiddenForNonOrganizer");
    expect(r.columnas?.google_pendiente).toContain("forbiddenForNonOrganizer");
    expect(r.columnas).not.toHaveProperty("divergencia");
  });

  it("destrabar aceptando trae lo de Google a la fila", async () => {
    vi.mocked(leerEvento).mockResolvedValue({
      ...ENGOOGLE,
      inicio: "2026-11-03T10:00:00-03:00",
      fin: "2026-11-03T11:30:00-03:00",
    });
    const r = await destrabar("aceptar", movida, EVENTO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.columnas).toMatchObject({
      inicio: "2026-11-03T10:00:00-03:00",
      fin: "2026-11-03T11:30:00-03:00",
      inicio_escrito: "2026-11-03T10:00:00-03:00",
      fin_escrito: "2026-11-03T11:30:00-03:00",
      divergencia: null,
      divergencia_el: null,
    });
  });

  it("aceptar un borrado no se puede: no hay horario que traer", async () => {
    const r = await destrabar("aceptar", borrada, EVENTO);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.estado).toBe(409);
    expect(leerEvento).not.toHaveBeenCalled();
  });

  it("aceptar no escribe en Google", async () => {
    vi.mocked(leerEvento).mockResolvedValue(ENGOOGLE);
    await destrabar("aceptar", movida, EVENTO);
    expect(actualizarEvento).not.toHaveBeenCalled();
    expect(restaurarEvento).not.toHaveBeenCalled();
    expect(crearEvento).not.toHaveBeenCalled();
  });

  it("aceptar un evento que Google convirtió en día completo se rechaza", async () => {
    vi.mocked(leerEvento).mockResolvedValue({ ...ENGOOGLE, inicio: "2026-11-03", fin: "2026-11-04" });
    const r = await destrabar("aceptar", movida, EVENTO);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/sin hora precisa/);
  });

  it("aceptar si Google lo borró mientras tanto se rechaza", async () => {
    vi.mocked(leerEvento).mockResolvedValue({ ...ENGOOGLE, cancelado: true });
    const r = await destrabar("aceptar", movida, EVENTO);
    expect(r.ok).toBe(false);
  });

  it("un fallo al leer de Google es un 502 con lo que dijo Google", async () => {
    vi.mocked(leerEvento).mockRejectedValue(new Error("Google dijo: 503"));
    const r = await destrabar("aceptar", movida, EVENTO);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.estado).toBe(502);
    expect(r.error).toContain("Google dijo: 503");
  });
});

describe("avisoDeUnBorradoFallido", () => {
  it("lleva lo que dijo Google sin traducir y dice que el evento sigue vivo", () => {
    const a = avisoDeUnBorradoFallido("Google respondió 503");
    expect(a).toContain("Google respondió 503");
    expect(a).toMatch(/sigue vivo/);
  });

  it("nunca queda vacío", () => {
    expect(avisoDeUnBorradoFallido("")).toMatch(/Google falló sin dar un mensaje/);
  });
});

describe("escribirEnGoogle — un PUT sin invitados conocidos los lee de Google antes de escribir", () => {
  const conId = { ...FILA, google_event_id: EVENTO.id };
  const sinInvitados = { ...EVENTO, invitados: undefined };
  const enGoogleConCinco = {
    ...ENGOOGLE,
    invitados: ["Ana@polcecal.com", "b@polcecal.com", "c@polcecal.com", "d@polcecal.com", "e@polcecal.com"].map((email) => ({ email })),
  };

  it("restaurar con invitados undefined reusa los de Google: un PUT sin attendees los cancelaría", async () => {
    vi.mocked(leerEvento).mockResolvedValue(enGoogleConCinco);
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);

    const r = await escribirEnGoogle("restaurar", conId, sinInvitados);

    expect(r.pendiente).toBeUndefined();
    expect(vi.mocked(restaurarEvento).mock.calls[0][2].invitados).toEqual([
      "ana@polcecal.com", "b@polcecal.com", "c@polcecal.com", "d@polcecal.com", "e@polcecal.com",
    ]);
  });

  it("los que lee de Google pasan por invitadosLimpios: el organizador no se invita a su propio evento", async () => {
    // Google devuelve al organizador entre los attendees; la casilla de FILA es la que organiza.
    vi.mocked(leerEvento).mockResolvedValue({
      ...ENGOOGLE,
      invitados: [
        { email: "Mantenimiento@Polcecal.com" },
        { email: " ana@polcecal.com " },
        { email: "ANA@polcecal.com" },
        { email: "b@polcecal.com" },
      ],
    });
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);

    await escribirEnGoogle("restaurar", conId, sinInvitados);

    expect(vi.mocked(restaurarEvento).mock.calls[0][2].invitados).toEqual(["ana@polcecal.com", "b@polcecal.com"]);
  });

  it("crear sobre un id que ya estaba (termina en PUT) también los reusa", async () => {
    vi.mocked(crearEvento).mockResolvedValue({ ...ENGOOGLE, yaEstaba: true });
    vi.mocked(leerEvento).mockResolvedValue(enGoogleConCinco);
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);

    await escribirEnGoogle("crear", FILA, sinInvitados);

    expect(vi.mocked(restaurarEvento).mock.calls[0][2].invitados).toHaveLength(5);
  });

  it("el reescribir de destrabar sobre un borrado también pasa por la misma guarda", async () => {
    vi.mocked(leerEvento).mockResolvedValue({ ...enGoogleConCinco, cancelado: true });
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    const divergida: FilaDivergida = { ...conId, divergencia: "borrado" };

    const r = await destrabar("reescribir", divergida, sinInvitados);

    expect(r.ok).toBe(true);
    expect(vi.mocked(restaurarEvento).mock.calls[0][2].invitados).toHaveLength(5);
  });

  it("si Google no conoce el evento no hay nada que perder y se sigue de largo", async () => {
    vi.mocked(leerEvento).mockResolvedValue(null);
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);

    const r = await escribirEnGoogle("restaurar", conId, sinInvitados);

    expect(r.pendiente).toBeUndefined();
    expect(restaurarEvento).toHaveBeenCalledOnce();
    expect(vi.mocked(restaurarEvento).mock.calls[0][2].invitados).toBeUndefined();
  });

  it("si la lectura falla no se escribe a ciegas: queda pendiente con lo que dijo Google", async () => {
    vi.mocked(leerEvento).mockRejectedValue(new Error("Google dijo: 503"));

    const r = await escribirEnGoogle("restaurar", conId, sinInvitados);

    expect(restaurarEvento).not.toHaveBeenCalled();
    expect(r.google_event_id).toBe(EVENTO.id);
    expect(r.pendiente).toContain("Google dijo: 503");
    expect(r.pendiente).toMatch(/borraría/);
  });

  it("con invitados y repetición conocidos, aun una lista vacía, no lee nada: ya se sabe todo", async () => {
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);

    await escribirEnGoogle("restaurar", conId, { ...EVENTO, repeticion: null });
    await escribirEnGoogle("restaurar", conId, { ...EVENTO, invitados: [], repeticion: null });

    expect(leerEvento).not.toHaveBeenCalled();
  });

  it("sin saber los invitados pero sabiendo que ya no se repite, el PUT borra la regla igual", async () => {
    // El par que un `??` se comía: `invitados` en `undefined` hace entrar al bloque
    // que relee de Google, y ahí `repeticion ?? laDeGoogle` cambiaba un `null` que
    // es una decisión —la OT dejó de repetirse, que es lo que `conLaVentana`
    // produce para `repite_hasta: null`— por la regla vieja que Google todavía
    // tiene. El PUT conservaba la repetición que el SdG acababa de borrar.
    vi.mocked(leerEvento).mockResolvedValue({
      ...enGoogleConCinco,
      repeticion: ["RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=9"],
    });
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);

    await escribirEnGoogle(
      "restaurar",
      { ...FILA_DE_OT, google_event_id: EVENTO.id, repite_hasta: null },
      sinInvitados
    );

    const enviado = vi.mocked(restaurarEvento).mock.calls[0][2];
    expect(enviado.repeticion).toBeNull();
    // Y los invitados sí se reusan: son dos estados distintos y una sola lectura.
    expect(enviado.invitados).toHaveLength(5);
  });

  it("un PATCH con invitados undefined no lee nada: ahí omitirlos es «no los toques»", async () => {
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);

    await escribirEnGoogle("actualizar", conId, sinInvitados);

    expect(leerEvento).not.toHaveBeenCalled();
    expect(actualizarEvento).toHaveBeenCalledOnce();
  });
});

describe("columnasDeUnBorradoFallido", () => {
  it("anota el aviso Y limpia el pendiente viejo, en el mismo update: el cron no puede reescribir lo que se quería borrar", () => {
    const c = columnasDeUnBorradoFallido("Google respondió 503", "2026-11-03T05:00:00.000Z");
    expect(c.aviso).toContain("Google respondió 503");
    expect(c.google_pendiente).toBeNull();
    expect(c.google_pendiente_el).toBeNull();
  });

  it("el par del pendiente va entero: las dos columnas en null, nunca una sola", () => {
    const c = columnasDeUnBorradoFallido("x", "2026-11-03T05:00:00.000Z");
    expect(Object.keys(c).sort()).toEqual(["aviso", "google_pendiente", "google_pendiente_el"]);
  });
});

describe("escribirEnGoogle — un PUT sin ventana en la fila conserva la repetición que Google ya tiene", () => {
  // En un PATCH omitir `recurrence` es «no la toques»; en un PUT es «no hay», y la
  // saca. Por eso, como con los invitados, el PUT la lee de Google antes de escribir.
  //
  // **Desde que `repite_hasta` es obligatorio, al PUT se llega sin regla por dos
  // caminos y no por «la fila no la trae»**: el evento de una persona, que nunca
  // recibe ventana, y el de una OT cuyo inicio no se puede leer. Los dos están acá.
  const REGLA_DE_GOOGLE = ["RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=9"];
  const enGoogleQueRepite = { ...ENGOOGLE, repeticion: REGLA_DE_GOOGLE };
  const dePersona = { ...FILA, google_event_id: EVENTO.id };

  it("restaurar el evento de una persona, que nunca trae ventana, reusa la de Google", async () => {
    vi.mocked(leerEvento).mockResolvedValue(enGoogleQueRepite);
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("restaurar", dePersona, EVENTO);
    expect(vi.mocked(restaurarEvento).mock.calls[0][2].repeticion).toEqual(REGLA_DE_GOOGLE);
  });

  it("crear sobre un id que ya estaba (termina en PUT) también la reusa", async () => {
    vi.mocked(crearEvento).mockResolvedValue({ ...ENGOOGLE, yaEstaba: true });
    vi.mocked(leerEvento).mockResolvedValue(enGoogleQueRepite);
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("crear", FILA, EVENTO);
    expect(vi.mocked(restaurarEvento).mock.calls[0][2].repeticion).toEqual(REGLA_DE_GOOGLE);
  });

  it("una OT con ventana y el inicio ilegible tampoco escribe a ciegas: relee la de Google", async () => {
    // `conLaVentana` se niega a traducir una ventana sobre un inicio que no puede
    // leer, así que el evento llega al PUT sin regla: ahí omitirla la borraría.
    vi.mocked(leerEvento).mockResolvedValue(enGoogleQueRepite);
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle(
      "restaurar",
      { ...FILA_DE_OT, google_event_id: EVENTO.id, repite_hasta: "2026-11-06" },
      { ...EVENTO, inicio: "no es una fecha" }
    );
    expect(vi.mocked(restaurarEvento).mock.calls[0][2].repeticion).toEqual(REGLA_DE_GOOGLE);
  });

  it("si la fila trae ventana, la de la fila le gana a la de Google y no hace falta leer", async () => {
    vi.mocked(restaurarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle(
      "restaurar",
      { ...FILA_DE_OT, google_event_id: EVENTO.id, repite_hasta: "2026-11-06" },
      EVENTO
    );
    expect(vi.mocked(restaurarEvento).mock.calls[0][2].repeticion).toEqual([
      "RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=4",
    ]);
    expect(leerEvento).not.toHaveBeenCalled();
  });

  it("un PATCH sobre el evento de una persona no lee: ahí omitirla es «no la toques»", async () => {
    vi.mocked(actualizarEvento).mockResolvedValue(ENGOOGLE);
    await escribirEnGoogle("actualizar", dePersona, EVENTO);
    expect(leerEvento).not.toHaveBeenCalled();
  });
});
