import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./escribirEnGoogle", async (original) => ({
  ...(await original<typeof import("./escribirEnGoogle")>()),
  escribirEnGoogle: vi.fn(),
}));

// Para los tres tests que no se conforman con mirar lo que la cola le pasa a
// `escribirEnGoogle`, sino que lo dejan correr de verdad hasta Google: ver el
// último describe.
vi.mock("@/lib/core/calendar", () => ({
  crearEvento: vi.fn(),
  actualizarEvento: vi.fn(),
  restaurarEvento: vi.fn(),
  borrarEvento: vi.fn(),
  leerEvento: vi.fn(),
}));

import { crearEvento, actualizarEvento } from "@/lib/core/calendar";
import { escribirEnGoogle } from "./escribirEnGoogle";
import { quePendientesReintentar, reintentarLosPendientes } from "./reintentarPendientes";
import { baseEnMemoria, type Fila } from "./baseEnMemoria.testhelper";

const AHORA = new Date("2026-11-03T05:00:00.000Z");
const ANTES = "2026-11-02T14:00:00+00:00";
const LA_OT = "11111111-1111-4111-8111-111111111111";

function pendiente(id: string, extra: Fila = {}): Fila {
  return {
    id,
    // Los dos campos que deciden qué le llega a Google: de quién es el evento
    // (si avisa a los invitados) y hasta cuándo se repite. Van en el fixture
    // porque la base en memoria **no proyecta** el `select`: devuelve la fila
    // entera, así que lo que fija que el `select` los pida es el tipo
    // `FilaParaGoogle`, no este test.
    ot_id: null,
    repite_hasta: null,
    titulo: `Evento ${id}`,
    descripcion: null,
    lugar: null,
    inicio: "2026-11-04T11:00:00+00:00",
    fin: "2026-11-04T12:30:00+00:00",
    casilla: "mantenimiento@polcecal.com",
    google_event_id: null,
    divergencia: null,
    divergencia_el: null,
    google_pendiente: "Google dijo: 500",
    google_pendiente_el: ANTES,
    ...extra,
  };
}

const invitados = (...emails: string[]) => emails.map((email) => ({ evento_id: "1", email }));

beforeEach(() => vi.resetAllMocks());

describe("quePendientesReintentar", () => {
  it("un evento divergido no se reintenta, y dice por qué", () => {
    const r = quePendientesReintentar([
      { id: "1", divergencia: null },
      { id: "2", divergencia: "movido" },
      { id: "3", divergencia: "borrado" },
    ]);
    expect(r.reintentar.map((f) => f.id)).toEqual(["1"]);
    expect(r.saltados.map((s) => s.id)).toEqual(["2", "3"]);
    expect(r.saltados[0].motivo).toMatch(/destrabar/);
  });
});

describe("reintentarLosPendientes", () => {
  it("lo que vuelve a entrar se limpia, y los tres pares quedan enteros", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1")],
      agenda_invitados: invitados("ana@polcecal.com"),
    });
    vi.mocked(escribirEnGoogle).mockResolvedValue({
      google_event_id: "gx", inicio_escrito: "2026-11-04T08:00:00-03:00", fin_escrito: "2026-11-04T09:30:00-03:00",
    });

    const r = await reintentarLosPendientes(base.cliente, AHORA);

    expect(r).toMatchObject({ limpiados: 1, siguen: 0, divergidos: 0, saltados: 0, fallos: [] });
    expect(base.tablas.agenda_eventos[0]).toMatchObject({
      google_event_id: "gx",
      google_pendiente: null,
      google_pendiente_el: null,
      inicio_escrito: "2026-11-04T08:00:00-03:00",
      fin_escrito: "2026-11-04T09:30:00-03:00",
    });
  });

  it("lo que falla de nuevo se queda con el mensaje nuevo de Google, no con el viejo", async () => {
    const base = baseEnMemoria({ agenda_eventos: [pendiente("1")], agenda_invitados: [] });
    vi.mocked(escribirEnGoogle).mockResolvedValue({ pendiente: "Google dijo: 403 forbiddenForNonOrganizer" });

    const r = await reintentarLosPendientes(base.cliente, AHORA);

    expect(r.siguen).toBe(1);
    expect(base.tablas.agenda_eventos[0]).toMatchObject({
      google_pendiente: "Google dijo: 403 forbiddenForNonOrganizer",
      google_pendiente_el: AHORA.toISOString(),
    });
    expect(r.fallos[0]).toContain("forbiddenForNonOrganizer");
    expect(r.fallos[0]).toContain("Evento 1");
  });

  it("un evento divergido ni se toca: no se escribe en Google ni en la fila", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1", { divergencia: "movido", divergencia_el: ANTES })],
      agenda_invitados: invitados("ana@polcecal.com"),
    });

    const r = await reintentarLosPendientes(base.cliente, AHORA);

    expect(escribirEnGoogle).not.toHaveBeenCalled();
    expect(base.escrituras).toEqual([]);
    expect(r.saltados).toBe(1);
    expect(base.tablas.agenda_eventos[0].google_pendiente).toBe("Google dijo: 500");
  });

  it("sin id en Google crea (idempotente, con el id de la fila); con id actualiza y no resucita", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [
        pendiente("00000000-0000-0000-0000-000000000001"),
        pendiente("00000000-0000-0000-0000-000000000002", { google_event_id: "g2" }),
      ],
      agenda_invitados: [],
    });
    vi.mocked(escribirEnGoogle).mockResolvedValue({
      inicio_escrito: "2026-11-04T08:00:00-03:00", fin_escrito: "2026-11-04T09:30:00-03:00",
    });

    await reintentarLosPendientes(base.cliente, AHORA);

    const acciones = vi.mocked(escribirEnGoogle).mock.calls.map((c) => c[0]);
    expect(acciones).toEqual(["crear", "actualizar"]);
    expect(vi.mocked(escribirEnGoogle).mock.calls[0][2]?.id).toBe("00000000000000000000000000000001");
  });

  it("si Google dice que el evento estaba borrado, pasa a divergido en vez de resucitarlo", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1", { google_event_id: "g1" })],
      agenda_invitados: [],
    });
    vi.mocked(escribirEnGoogle).mockResolvedValue({ google_event_id: "g1", divergencia: "borrado" });

    const r = await reintentarLosPendientes(base.cliente, AHORA);

    expect(r.divergidos).toBe(1);
    expect(base.tablas.agenda_eventos[0]).toMatchObject({
      divergencia: "borrado",
      divergencia_el: AHORA.toISOString(),
      google_pendiente: null,
      google_pendiente_el: null,
    });
  });

  it("manda los invitados de la fila, en minúscula y sin el dueño", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1")],
      agenda_invitados: invitados("Ana@Polcecal.com", "mantenimiento@polcecal.com"),
    });
    vi.mocked(escribirEnGoogle).mockResolvedValue({ pendiente: "x" });

    await reintentarLosPendientes(base.cliente, AHORA);

    expect(vi.mocked(escribirEnGoogle).mock.calls[0][2]?.invitados).toEqual(["ana@polcecal.com"]);
  });

  it("cero filas de invitados no es «no hay invitados»: no se manda [] que los borraría de Google", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1", { google_event_id: "g1" })],
      agenda_invitados: [],
    });
    vi.mocked(escribirEnGoogle).mockResolvedValue({ pendiente: "x" });

    await reintentarLosPendientes(base.cliente, AHORA);

    expect(vi.mocked(escribirEnGoogle).mock.calls[0][2]?.invitados).toBeUndefined();
  });

  it("si el único invitado de la fila es la propia casilla, tampoco se manda [] que borraría a todos", async () => {
    // `invitadosLimpios` saca al dueño: `correos` tiene uno y lo que se manda queda vacío.
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1", { google_event_id: "g1" })],
      agenda_invitados: invitados("mantenimiento@polcecal.com"),
    });
    vi.mocked(escribirEnGoogle).mockResolvedValue({ pendiente: "x" });

    await reintentarLosPendientes(base.cliente, AHORA);

    expect(vi.mocked(escribirEnGoogle).mock.calls[0][2]?.invitados).toBeUndefined();
  });

  it("un fallo con un evento no corta a los demás", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1"), pendiente("2")],
      agenda_invitados: [],
    });
    vi.mocked(escribirEnGoogle)
      .mockResolvedValueOnce({ pendiente: "Google dijo: 500" })
      .mockResolvedValueOnce({ inicio_escrito: "2026-11-04T08:00:00-03:00", fin_escrito: "2026-11-04T09:30:00-03:00" });

    const r = await reintentarLosPendientes(base.cliente, AHORA);

    expect(r).toMatchObject({ siguen: 1, limpiados: 1 });
  });

  it("si Google recibió el evento y la fila no se pudo anotar, no cuenta como limpiado", async () => {
    const base = baseEnMemoria(
      { agenda_eventos: [pendiente("1")], agenda_invitados: [] },
      { falla: { agenda_eventos: { update: "se cayó la base" } } }
    );
    vi.mocked(escribirEnGoogle).mockResolvedValue({
      inicio_escrito: "2026-11-04T08:00:00-03:00", fin_escrito: "2026-11-04T09:30:00-03:00",
    });

    const r = await reintentarLosPendientes(base.cliente, AHORA);

    expect(r.limpiados).toBe(0);
    expect(r.fallos[0]).toContain("se cayó la base");
  });

  it("no toca los avisos: un borrado de espejo rechazado no está en la cola y no se levanta", async () => {
    const base = baseEnMemoria({
      agenda_eventos: [pendiente("1", { google_pendiente: null, google_pendiente_el: null, aviso: "No se pudo borrar" })],
      agenda_invitados: [],
    });

    await reintentarLosPendientes(base.cliente, AHORA);

    expect(escribirEnGoogle).not.toHaveBeenCalled();
    expect(base.tablas.agenda_eventos[0].aviso).toBe("No se pudo borrar");
  });

  it("si se acaba el tiempo, lo que queda sigue en la cola y se dice", async () => {
    const base = baseEnMemoria({ agenda_eventos: [pendiente("1"), pendiente("2")], agenda_invitados: [] });
    vi.mocked(escribirEnGoogle).mockResolvedValue({ pendiente: "x" });

    const r = await reintentarLosPendientes(base.cliente, AHORA, 0);

    expect(escribirEnGoogle).not.toHaveBeenCalled();
    expect(r.fallos[0]).toMatch(/2 pendientes sin reintentar/);
  });

  it("tira si no puede leer la cola", async () => {
    const base = baseEnMemoria({ agenda_eventos: [] }, { falla: { agenda_eventos: { select: "sin base" } } });
    await expect(reintentarLosPendientes(base.cliente, AHORA)).rejects.toThrow(/sin base/);
  });
});

/**
 * Acá el doble se corre y la cola habla con Google de verdad (sólo
 * `@/lib/core/calendar` queda simulado). **Es a propósito**: los dos lados
 * estaban bien por separado —la cola armaba su fila y `conLaVentana` traducía
 * la ventana en RRULE— y lo roto era el empalme, que ninguno de los dos tests
 * de a uno podía ver. Es la misma lección que el payload del push.
 *
 * Qué pasaba sin esto: el `crear` salía sin `recurrence` y la OT de varios días
 * nacía de uno solo en los cinco calendarios; el `actualizar` dejaba la regla
 * vieja, que después de un recorte es Google prometiendo trabajo ya hecho. Sin
 * error, sin pendiente, sin divergencia y sin que la sincronización lo repare.
 */
describe("un pendiente de OT con ventana manda su recurrence", () => {
  const EN_GOOGLE = {
    id: "gx",
    inicio: "2026-11-04T08:00:00-03:00",
    fin: "2026-11-04T09:30:00-03:00",
    cancelado: false,
    titulo: "Evento",
    invitados: [],
  };
  // El evento arranca el miércoles 04/11 y la ventana llega al sábado 07/11:
  // cuatro apariciones, sin ningún domingo en medio.
  const REGLA = ["RRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR,SA;COUNT=4"];

  async function conLaColaDeVerdad() {
    const real = await vi.importActual<typeof import("./escribirEnGoogle")>("./escribirEnGoogle");
    vi.mocked(escribirEnGoogle).mockImplementation(real.escribirEnGoogle);
  }

  const deUnaOTConVentana = (extra: Fila = {}) =>
    pendiente("00000000-0000-0000-0000-000000000001", { ot_id: LA_OT, repite_hasta: "2026-11-07", ...extra });

  it("sin id en Google, el POST lleva la regla y apaga el recordatorio del día", async () => {
    await conLaColaDeVerdad();
    const base = baseEnMemoria({ agenda_eventos: [deUnaOTConVentana()], agenda_invitados: [] });
    vi.mocked(crearEvento).mockResolvedValue(EN_GOOGLE);

    const r = await reintentarLosPendientes(base.cliente, AHORA);

    expect(r.limpiados).toBe(1);
    const enviado = vi.mocked(crearEvento).mock.calls[0][1];
    expect(enviado.repeticion).toEqual(REGLA);
    expect(enviado.recordatorioPropio).toBe(false);
  });

  it("con id, el PATCH también la lleva: omitirla ahí es «no la toques» y deja la regla vieja", async () => {
    await conLaColaDeVerdad();
    const base = baseEnMemoria({
      agenda_eventos: [deUnaOTConVentana({ google_event_id: "gx" })],
      agenda_invitados: [],
    });
    vi.mocked(actualizarEvento).mockResolvedValue(EN_GOOGLE);

    await reintentarLosPendientes(base.cliente, AHORA);

    expect(vi.mocked(actualizarEvento).mock.calls[0][2].repeticion).toEqual(REGLA);
  });

  it("una OT que ya no se repite manda la regla vacía, que es como Google la borra", async () => {
    // El otro lado del recorte: `null` no es «no sé», es «dejó de repetirse».
    await conLaColaDeVerdad();
    const base = baseEnMemoria({
      agenda_eventos: [deUnaOTConVentana({ google_event_id: "gx", repite_hasta: null })],
      agenda_invitados: [],
    });
    vi.mocked(actualizarEvento).mockResolvedValue(EN_GOOGLE);

    await reintentarLosPendientes(base.cliente, AHORA);

    const enviado = vi.mocked(actualizarEvento).mock.calls[0][2];
    expect(enviado.repeticion).toBeNull();
    expect(enviado.recordatorioPropio).toBe(true);
  });
});
