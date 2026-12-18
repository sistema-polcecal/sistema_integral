import { describe, it, expect, vi, beforeEach } from "vitest";
import { supabaseDeMentira, type ErrorDeLaBase, type Fila } from "@/lib/core/supabaseDeMentira";
import { TAMICES } from "./tamices";
import { repartoDe } from "./reparto";

/**
 * Las rutas de los ensayos de alimentación, con un Supabase de mentira y la
 * planilla de mentira **un nivel más abajo que `redibujarLaPlanilla`**.
 *
 * **Es un test de cableado, que es lo único que justifica un test de ruta en
 * este repo**: lo que se decide —si un ensayo es válido, qué dibuja la planilla,
 * qué promedia— vive en `lib/` y tiene sus tests. Lo que no se puede sacar de
 * acá es la unión entre las piezas: qué se inserta y qué no cuando algo se
 * rechaza, qué se anota cuando la planilla no se deja, y qué se hace con el
 * freno.
 *
 * La planilla se finge en `lib/core/sheets` y no en `redibujarLaPlanilla`
 * justamente por eso: el freno y el orden de las escrituras son del escritor
 * de verdad, y el test del reintento tiene que ver al freno negarse **de
 * verdad**, no a un mock al que se le dijo que se niegue.
 *
 * Lo que NO prueba, y conviene no creerle: que las tablas y columnas existan
 * con esos nombres, las policies, ni que Google acepte lo que se le manda.
 * **Nada de acá escribe en una planilla real.**
 */

/** Lo que cada test puede cambiar de la base. */
const reglas: {
  alInsertar?: (tabla: string, fila: Fila) => ErrorDeLaBase | null;
  alActualizar?: (tabla: string, fila: Fila) => ErrorDeLaBase | null;
  /** Que la lectura de los ensayos para redibujar falle, como si Supabase se cayera. */
  fallarLaLecturaDeEnsayos?: boolean;
  /** El primer `upsert` de retenidos se confirma en la base y contesta con un error. */
  perderLaRespuestaDelPrimerUpsert?: boolean;
  /** Que leer los pesos de antes falle. */
  fallarLaLecturaDeLosPesos?: boolean;
} = {};

// El Supabase de mentira no conoce los índices: la regla `unique (molino, fecha)`
// la dice esta función, igual que el 23505 de la base de verdad.
const base = supabaseDeMentira({
  alInsertar: (tabla, fila, filas) => {
    const aMano = reglas.alInsertar?.(tabla, fila) ?? null;
    if (aMano) return aMano;
    if (
      tabla === "calidad_alimentacion_ensayos" &&
      filas.some((f) => f.molino === fila.molino && f.fecha === fila.fecha)
    ) {
      return {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "calidad_alimentacion_ensayos_molino_fecha_key"',
      };
    }
    return null;
  },
  // Lo mismo para un `update` que mueve un ensayo sobre la fecha de otro.
  alActualizar: (tabla, fila, otras) =>
    reglas.alActualizar?.(tabla, fila) ??
    (tabla === "calidad_alimentacion_ensayos" &&
    otras.some((f) => f.molino === fila.molino && f.fecha === fila.fecha)
      ? {
          code: "23505",
          message:
            'duplicate key value violates unique constraint "calidad_alimentacion_ensayos_molino_fecha_key"',
        }
      : null),
});

/**
 * Una consulta que falla en cualquier eslabón: el `select` de `traerEnsayos` —el
 * único que pide `sheets_pendiente`— cuando el test lo pide.
 */
function consultaQueFalla(): unknown {
  const falla: unknown = new Proxy(() => undefined, {
    get: (_t, nombre) =>
      nombre === "then"
        ? (resolver: (r: unknown) => unknown) => resolver({ data: null, error: { message: "fetch failed" } })
        : () => falla,
  });
  return falla;
}

const contadorDeUpserts = { n: 0 };

/** El cliente que las rutas reciben de `createClient()`. */
const clienteDeLaRuta = () =>
  ({
    from: (tabla: string) => {
      const consulta = base.admin.from(tabla) as { select: (c: string) => unknown };
      if (reglas.fallarLaLecturaDeLosPesos && tabla === "calidad_alimentacion_retenidos") {
        return new Proxy(consulta, {
          get: (blanco, nombre) =>
            nombre === "select"
              ? () => consultaQueFalla()
              : (blanco as unknown as Record<string, (...a: unknown[]) => unknown>)[nombre as string].bind(blanco),
        });
      }
      if (reglas.perderLaRespuestaDelPrimerUpsert && tabla === "calidad_alimentacion_retenidos") {
        // El `upsert` **se confirma** y la respuesta se pierde: la ruta ve un error y los
        // pesos nuevos ya están en la base. Sólo el primero; la devolución pasa normal.
        // El contador vive afuera: la ruta pide un `from()` nuevo para cada operación.
        return new Proxy(consulta, {
          get: (blanco, nombre) => {
            if (nombre !== "upsert") return (blanco as unknown as Record<string, (...a: unknown[]) => unknown>)[nombre as string].bind(blanco);
            return (...a: unknown[]) => {
              contadorDeUpserts.n += 1;
              const real = (blanco as unknown as Record<string, (...x: unknown[]) => unknown>).upsert(...a);
              if (contadorDeUpserts.n > 1) return real;
              return {
                then: (resolver: (r: unknown) => unknown) =>
                  Promise.resolve(real).then(() => resolver({ data: null, error: { message: "connection reset" } })),
              };
            };
          },
        });
      }
      if (!reglas.fallarLaLecturaDeEnsayos || tabla !== "calidad_alimentacion_ensayos") return consulta;
      return new Proxy(consulta, {
        get: (blanco, nombre) =>
          nombre === "select"
            ? (c: string) => (c.includes("sheets_pendiente") ? consultaQueFalla() : blanco.select(c))
            : (blanco as unknown as Record<string, (...a: unknown[]) => unknown>)[nombre as string].bind(blanco),
      });
    },
  }) as never;

/** Quién mira y qué puede. */
const sesion = { usuario: { id: "ana" } as { id: string } | null, puedeEditar: true };

/** La pestaña tal como la leería Google, con formato: todo texto. */
let grilla: string[][] = [];
const leerValores = vi.fn(async (): Promise<string[][]> => grilla);
const escribirBloque = vi.fn(async (..._args: unknown[]): Promise<void> => undefined);
const asegurarColumnas = vi.fn(async (..._args: unknown[]): Promise<void> => undefined);

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => clienteDeLaRuta(),
}));
vi.mock("@/lib/core/sesion", () => ({ usuarioActual: async () => sesion.usuario }));
vi.mock("@/lib/calidad/auth", () => ({
  puedeEditarCalidad: async () => sesion.puedeEditar,
  tieneAccesoCalidad: async () => true,
}));
vi.mock("@/lib/core/google", () => ({ hayCredencialesGoogle: () => true }));
vi.mock("@/lib/core/sheets", () => ({
  leerValores: () => leerValores(),
  asegurarColumnas: (...a: unknown[]) => asegurarColumnas(...a),
  escribirBloque: (...a: unknown[]) => escribirBloque(...a),
}));

import { POST } from "@/app/api/calidad/alimentacion/ensayos/route";
import { PATCH, DELETE } from "@/app/api/calidad/alimentacion/ensayos/[id]/route";
import { POST as reintentar } from "@/app/api/calidad/alimentacion/planilla/route";
import { traerEnsayos } from "./consultas";

/** La planilla de antes de la primera redibujada: dos fechas en Filler 1 y una en Filler 2. */
function planillaConDosMolinos(fechasDeFiller1 = ["8/7/2026", "25/11/2026"]): string[][] {
  const g: string[][] = Array.from({ length: 40 }, () => []);
  g[2] = ["Filler 1"];
  g[3] = ["Fecha:", fechasDeFiller1[0], "", ...(fechasDeFiller1[1] ? [fechasDeFiller1[1], ""] : []), "Promedio"];
  g[4] = ["Muestra inicial (g)", "200,41"];
  g[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Malla (mm)", "Retenido (%)", "Retenido (%)"];
  g[20] = ["Filler 2"];
  g[21] = ["Fecha:", "8/7/2026", "", "Promedio"];
  g[22] = ["Muestra inicial (g)", "205,97"];
  g[23] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Malla (mm)", "Retenido (%)", "Retenido (%)"];
  return g;
}

const retenidosDe = (base0 = 10) =>
  TAMICES.map((t, i) => ({ abertura_mm: t.abertura_mm, retenido_g: base0 + i }));

const cuerpoDeEnsayo = (c: Record<string, unknown> = {}) => ({
  molino: "Filler 1",
  fecha: "2026-07-08",
  muestra_inicial_g: 200.41,
  observaciones: null,
  retenidos: retenidosDe(),
  ...c,
});

const pedir = (cuerpo: unknown, metodo = "POST") =>
  new Request("http://prueba/api", { method: metodo, body: JSON.stringify(cuerpo) });
const post = (cuerpo: unknown) => POST(pedir(cuerpo));
const parametros = (id: string) => ({ params: Promise.resolve({ id }) });
const patch = (id: string, cuerpo: unknown) => PATCH(pedir(cuerpo, "PATCH"), parametros(id));
const borrar = (id: string) => DELETE(pedir({}, "DELETE"), parametros(id));

/** Un ensayo ya cargado, con sus doce retenidos. */
function ensayoCargado(id: string, molino: string, fecha: string): { ensayo: Fila; retenidos: Fila[] } {
  return {
    ensayo: { id, molino, fecha, muestra_inicial_g: 200.41, observaciones: null, sheets_pendiente: false },
    retenidos: retenidosDe().map((r) => ({ ensayo_id: id, ...r })),
  };
}

function cargar(...ensayos: { ensayo: Fila; retenidos: Fila[] }[]) {
  base.estado.tablas.calidad_alimentacion_ensayos.push(...ensayos.map((e) => e.ensayo));
  base.estado.tablas.calidad_alimentacion_retenidos.push(...ensayos.flatMap((e) => e.retenidos));
}

beforeEach(() => {
  sesion.usuario = { id: "ana" };
  sesion.puedeEditar = true;
  grilla = planillaConDosMolinos();
  reglas.alInsertar = undefined;
  reglas.alActualizar = undefined;
  reglas.fallarLaLecturaDeEnsayos = false;
  reglas.perderLaRespuestaDelPrimerUpsert = false;
  reglas.fallarLaLecturaDeLosPesos = false;
  contadorDeUpserts.n = 0;
  leerValores.mockClear();
  escribirBloque.mockClear();
  escribirBloque.mockImplementation(async () => undefined);
  asegurarColumnas.mockClear();
  process.env.GOOGLE_SHEETS_ALIMENTACION_ID = "planilla-de-prueba";
  base.reiniciar({
    calidad_alimentacion_ensayos: [],
    calidad_alimentacion_retenidos: [],
    usuarios: [{ id: "ana", nombre: "Ana", apellido: "Pérez", email: "ana@polcecal.com" }],
    auditoria: [],
  });
});


describe("cargar un ensayo", () => {
  it("sin permiso de edición no inserta nada y contesta 403", async () => {
    sesion.puedeEditar = false;
    const res = await post(cuerpoDeEnsayo());

    expect(res.status).toBe(403);
    expect(base.estado.inserts).toHaveLength(0);
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("sin sesión contesta 401", async () => {
    sesion.usuario = null;
    expect((await post(cuerpoDeEnsayo())).status).toBe(401);
    expect(base.estado.inserts).toHaveLength(0);
  });

  it("un cuerpo que la validación rechaza no inserta, no escribe la planilla y contesta 400", async () => {
    const res = await post(cuerpoDeEnsayo({ molino: "Filler 3", muestra_inicial_g: 0 }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/molino/i);
    expect(base.estado.inserts).toHaveLength(0);
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("guarda el ensayo con sus doce retenidos, quién lo cargó, y escribe la planilla", async () => {
    grilla = planillaConDosMolinos(["8/7/2026"]);
    cargar(ensayoCargado("e3", "Filler 2", "2026-07-08"));
    const res = await post(cuerpoDeEnsayo());

    expect(res.status).toBe(200);
    const cuerpo = await res.json();
    expect(cuerpo.planilla).toEqual({ ok: true });
    expect(base.estado.tablas.calidad_alimentacion_ensayos).toHaveLength(2);
    expect(base.estado.tablas.calidad_alimentacion_ensayos[1]).toMatchObject({
      molino: "Filler 1", fecha: "2026-07-08", cargado_por: "ana",
    });
    expect(base.estado.tablas.calidad_alimentacion_retenidos.filter((r) => r.ensayo_id === cuerpo.id)).toHaveLength(12);
    expect(escribirBloque).toHaveBeenCalled();
  });

  it("si fallan los retenidos borra el ensayo recién creado", async () => {
    // Un ensayo sin retenidos se lee como una granulometría que dio cero.
    reglas.alInsertar = (tabla) =>
      tabla === "calidad_alimentacion_retenidos"
        ? { code: "23514", message: "new row violates check constraint" }
        : null;

    const res = await post(cuerpoDeEnsayo());

    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/new row violates check constraint/);
    expect(base.estado.tablas.calidad_alimentacion_ensayos).toHaveLength(0);
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("dos ensayos del mismo molino y la misma fecha contestan un mensaje en castellano, no el 23505 de Postgres", async () => {
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"));

    const res = await post(cuerpoDeEnsayo());
    const { error } = await res.json();

    expect(res.status).toBe(409);
    expect(error).toContain("Filler 1");
    expect(error).toContain("08/07/2026");
    expect(error).not.toMatch(/duplicate key|23505|violates/i);
    expect(base.estado.tablas.calidad_alimentacion_ensayos).toHaveLength(1);
  });

  it("una planilla que no se deja escribir no voltea lo ya guardado: prende sheets_pendiente y lo dice con el texto de Google", async () => {
    grilla = planillaConDosMolinos(["8/7/2026"]);
    cargar(ensayoCargado("e3", "Filler 2", "2026-07-08"));
    escribirBloque.mockRejectedValue(new Error("Quota exceeded for quota metric 'Write requests'"));

    const res = await post(cuerpoDeEnsayo());
    const cuerpo = await res.json();

    expect(res.status).toBe(200);
    expect(cuerpo.id).toBeTruthy();
    expect(cuerpo.planilla.ok).toBe(false);
    expect(cuerpo.planilla.reintentable).toBe(true);
    expect(cuerpo.planilla.error).toContain("Quota exceeded for quota metric 'Write requests'");
    const nuevo = base.estado.tablas.calidad_alimentacion_ensayos.find((e) => e.id === cuerpo.id);
    expect(nuevo?.sheets_pendiente).toBe(true);
    // Y el otro, que estaba al día, no se marca por esto.
    expect(base.estado.tablas.calidad_alimentacion_ensayos.find((e) => e.id === "e3")?.sheets_pendiente).toBe(false);
  });

  it("una negativa del freno nombra las fechas y no ofrece reintentar", async () => {
    // La planilla tiene el 25/11 y el sistema no.
    cargar(ensayoCargado("e3", "Filler 2", "2026-07-08"));
    const res = await post(cuerpoDeEnsayo());
    const { planilla } = await res.json();

    expect(res.status).toBe(200);
    expect(planilla.ok).toBe(false);
    expect(planilla.reintentable).toBe(false);
    expect(planilla.fechasQueSobran).toEqual([{ molino: "Filler 1", fecha: "2026-11-25" }]);
    // El dato que viaja es ISO —lo consume la pantalla—; el texto, en cambio, lo lee una
    // persona que va a buscar esa columna en la planilla, y ahí las fechas están en d/m.
    expect(planilla.error).toContain("molino Filler 1, 25/11/2026");
    expect(escribirBloque).not.toHaveBeenCalled();
    // Reintentar no la cura, pero el ensayo recién cargado **sí** está en el sistema y
    // no en la planilla, y eso tiene que sobrevivir a recargar la pantalla: se marca.
    // Lo que la marca no promete es que reintentar la apague (lo dice la franja).
    const nuevo = base.estado.tablas.calidad_alimentacion_ensayos.find((e) => e.id !== "e3");
    expect(nuevo?.sheets_pendiente).toBe(true);
    expect(base.estado.tablas.calidad_alimentacion_ensayos.find((e) => e.id === "e3")?.sheets_pendiente).toBe(false);
  });

  it("una escritura que sale bien apaga lo que otras corridas habían dejado pendiente", async () => {
    grilla = planillaConDosMolinos(["8/7/2026"]);
    cargar(ensayoCargado("e0", "Filler 2", "2026-07-08"));
    base.estado.tablas.calidad_alimentacion_ensayos[0].sheets_pendiente = true;

    await post(cuerpoDeEnsayo());

    // El dibujo es completo: lo que se escribió ya llevaba también ese ensayo.
    expect(base.estado.tablas.calidad_alimentacion_ensayos.some((e) => e.sheets_pendiente === true)).toBe(false);
  });
});

describe("corregir un ensayo", () => {
  it("reemplaza los doce retenidos de una sola vez y escribe la planilla", async () => {
    grilla = planillaConDosMolinos(["8/7/2026"]);
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e2", "Filler 2", "2026-07-08"));

    const res = await patch("e1", cuerpoDeEnsayo({ retenidos: retenidosDe(50) }));

    expect(res.status).toBe(200);
    const deE1 = base.estado.tablas.calidad_alimentacion_retenidos.filter((r) => r.ensayo_id === "e1");
    expect(deE1).toHaveLength(12);
    expect(deE1[0].retenido_g).toBe(50);
    expect(base.estado.tablas.calidad_alimentacion_ensayos[0]).toMatchObject({ actualizado_por: "ana" });
    expect((await res.json()).planilla).toEqual({ ok: true });
  });

  it("mover un ensayo de fecha no lo frena el freno por la fecha vieja, que es la que se va a ir", async () => {
    // La planilla tiene el 8/7 y el 25/11; se corrige el 25/11 a 26/11.
    cargar(
      ensayoCargado("e1", "Filler 1", "2026-07-08"),
      ensayoCargado("e2", "Filler 1", "2026-11-25"),
      ensayoCargado("e3", "Filler 2", "2026-07-08"),
    );

    const res = await patch("e2", cuerpoDeEnsayo({ fecha: "2026-11-26" }));

    expect((await res.json()).planilla).toEqual({ ok: true });
    expect(escribirBloque).toHaveBeenCalled();
  });

  it("una fecha que ya tiene otro ensayo del molino contesta el mensaje en castellano", async () => {
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e2", "Filler 1", "2026-11-25"));

    const res = await patch("e2", cuerpoDeEnsayo({ fecha: "2026-07-08" }));

    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("08/07/2026");
  });

  it("si el encabezado se guardó y los retenidos no, **devuelve el encabezado a como estaba**: la base nunca queda con un ensayo mezclado", async () => {
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    // Un timeout es atómico: falla el primer `upsert` y no deja nada; la devolución entra.
    reglas.alActualizar = (tabla) =>
      tabla === "calidad_alimentacion_retenidos" && ++contadorDeUpserts.n === 1
        ? { message: "canceling statement due to statement timeout" }
        : null;

    const res = await patch("e1", cuerpoDeEnsayo({ muestra_inicial_g: 999, observaciones: "nuevo", retenidos: retenidosDe(50) }));
    const cuerpo = await res.json();

    expect(res.status).toBe(400);
    expect(cuerpo.error).toContain("canceling statement due to statement timeout");
    expect(cuerpo.error).toMatch(/no se cambió nada/i);
    // No hay nada que refrescar ni nada pendiente: la base quedó como estaba.
    expect(cuerpo.planilla).toBeUndefined();
    expect(cuerpo.inconsistente).toBeUndefined();
    const e1 = base.estado.tablas.calidad_alimentacion_ensayos[0];
    expect(e1).toMatchObject({ muestra_inicial_g: 200.41, observaciones: null });
    expect(e1.sheets_pendiente).not.toBe(true);
    expect(e1.actualizado_por ?? null).toBeNull();
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("devuelve también quién y cuándo lo había actualizado por última vez", async () => {
    const e = ensayoCargado("e1", "Filler 1", "2026-07-08");
    e.ensayo.actualizado_por = "bea";
    e.ensayo.actualizado_en = "2026-07-01T10:00:00Z";
    cargar(e, ensayoCargado("e3", "Filler 2", "2026-07-08"));
    // Un timeout es atómico: falla el primer `upsert` y no deja nada; la devolución entra.
    reglas.alActualizar = (tabla) =>
      tabla === "calidad_alimentacion_retenidos" && ++contadorDeUpserts.n === 1
        ? { message: "canceling statement due to statement timeout" }
        : null;

    await patch("e1", cuerpoDeEnsayo({ muestra_inicial_g: 999, retenidos: retenidosDe(50) }));

    expect(base.estado.tablas.calidad_alimentacion_ensayos[0]).toMatchObject({
      actualizado_por: "bea",
      actualizado_en: "2026-07-01T10:00:00Z",
    });
  });

  it("si el upsert SE CONFIRMÓ y sólo se perdió la respuesta, devuelve **también los pesos**: «no se cambió nada» sigue siendo verdad", async () => {
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    reglas.perderLaRespuestaDelPrimerUpsert = true;

    const res = await patch("e1", cuerpoDeEnsayo({ muestra_inicial_g: 999, retenidos: retenidosDe(50) }));
    const cuerpo = await res.json();

    expect(res.status).toBe(400);
    expect(cuerpo.error).toMatch(/no se cambió nada/i);
    expect(cuerpo.inconsistente).toBeUndefined();
    expect(base.estado.tablas.calidad_alimentacion_ensayos[0]).toMatchObject({ muestra_inicial_g: 200.41 });
    // Los doce pesos son los de antes (10…21), no los nuevos (50…61).
    const pesos = base.estado.tablas.calidad_alimentacion_retenidos
      .filter((r) => r.ensayo_id === "e1")
      .map((r) => r.retenido_g);
    expect(pesos).toEqual(retenidosDe().map((r) => r.retenido_g));
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("si el upsert se confirmó y no se pueden devolver los pesos, entra por el mismo camino inconsistente y lo dice", async () => {
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    reglas.perderLaRespuestaDelPrimerUpsert = true;
    let upserts = 0;
    reglas.alActualizar = (tabla) => {
      if (tabla !== "calidad_alimentacion_retenidos") return null;
      upserts += 1;
      return upserts > 1 ? { message: "se cayó la devolución" } : null;
    };

    const res = await patch("e1", cuerpoDeEnsayo({ muestra_inicial_g: 999, retenidos: retenidosDe(50) }));
    const cuerpo = await res.json();

    expect(cuerpo.inconsistente).toBe(true);
    expect(cuerpo.error).toContain("se cayó la devolución");
    expect(cuerpo.error).toMatch(/nuevos o los de antes/);
    // El encabezado sí se devolvió, así que no dice que haya quedado cambiado.
    expect(cuerpo.error).not.toMatch(/Quedaron cambiados/);
    expect(base.estado.tablas.calidad_alimentacion_ensayos[0]).toMatchObject({ muestra_inicial_g: 200.41, sheets_pendiente: true });
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("si no se pueden leer los pesos de antes, no cambia nada: no hay con qué devolverlos", async () => {
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"));
    // Sin los pesos de antes no se puede garantizar «no se cambió nada»: ni se empieza.
    reglas.fallarLaLecturaDeLosPesos = true;

    const res = await patch("e1", cuerpoDeEnsayo({ muestra_inicial_g: 999, retenidos: retenidosDe(50) }));

    expect(res.status).toBe(400);
    const cuerpo = await res.json();
    expect(cuerpo.error).toMatch(/no se cambió nada/i);
    expect(cuerpo.error).toContain("fetch failed");
    expect(cuerpo.inconsistente).toBeUndefined();
    expect(base.estado.tablas.calidad_alimentacion_ensayos[0]).toMatchObject({ muestra_inicial_g: 200.41 });
    expect(base.estado.tablas.calidad_alimentacion_retenidos.map((r) => r.retenido_g)).toEqual(
      retenidosDe().map((r) => r.retenido_g)
    );
  });

  it("si ni siquiera se puede devolver el encabezado, lo dice con todas las letras, marca el ensayo y no redibuja", async () => {
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    reglas.alActualizar = (tabla, fila) => {
      if (tabla === "calidad_alimentacion_retenidos") return { message: "canceling statement due to statement timeout" };
      // El primer `update` (muestra 999) entra; el de devolver (muestra 200,41) no.
      if (tabla === "calidad_alimentacion_ensayos" && fila.muestra_inicial_g === 200.41) return { message: "connection reset" };
      return null;
    };

    const res = await patch("e1", cuerpoDeEnsayo({ muestra_inicial_g: 999, retenidos: retenidosDe(50) }));
    const cuerpo = await res.json();

    expect(res.status).toBe(400);
    expect(cuerpo.inconsistente).toBe(true);
    // Qué quedó mal, por qué y qué hacer, con lo que dijo la base sin traducir.
    expect(cuerpo.error).toContain("canceling statement due to statement timeout");
    expect(cuerpo.error).toContain("connection reset");
    expect(cuerpo.error).toMatch(/muestra inicial/i);
    expect(cuerpo.error).toMatch(/volvé a guardarlo|corregilo de nuevo/i);
    // El encabezado nuevo quedó con los pesos viejos: se marca, y no se publica.
    expect(base.estado.tablas.calidad_alimentacion_ensayos[0]).toMatchObject({ muestra_inicial_g: 999, sheets_pendiente: true });
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("si además no se pudo marcar el ensayo, el 400 lo dice: `anotarLaPlanilla` sólo lo informa agregándolo a su copia del texto", async () => {
    // El único registro durable de un ensayo mezclado es `sheets_pendiente`. Si esa marca
    // no entra, tras recargar la pantalla no dice nada de él —la franja sale `null`— y
    // nadie se entera nunca. `anotarLaPlanilla` lo informa pegándolo al texto **que
    // devuelve**, no al que recibió, así que la ruta tiene que devolver el suyo y no el
    // local: con el local, el único aviso de que el vigilante quedó ciego se tiraba.
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    reglas.alActualizar = (tabla, fila) => {
      if (tabla !== "calidad_alimentacion_ensayos") {
        return { message: "canceling statement due to statement timeout" };
      }
      // El de devolver el encabezado (vuelve a 200,41) no entra: el ensayo queda mezclado.
      if (fila.muestra_inicial_g === 200.41) return { message: "connection reset" };
      // Y el que prende la marca tampoco.
      if (fila.sheets_pendiente === true) return { message: "permission denied for table" };
      return null;
    };

    const res = await patch("e1", cuerpoDeEnsayo({ muestra_inicial_g: 999, retenidos: retenidosDe(50) }));
    const cuerpo = await res.json();

    expect(res.status).toBe(400);
    expect(cuerpo.inconsistente).toBe(true);
    expect(cuerpo.error).toMatch(/no se pudo anotar que quedó pendiente/i);
    expect(cuerpo.error).toContain("permission denied for table");
    // Lo que el formulario muestra sale de `cuerpo.error`, así que tiene que ser el mismo
    // texto que `planilla.error` y no una versión recortada.
    expect(cuerpo.error).toBe(cuerpo.planilla.error);
    // Y nada quedó marcado, que es justo lo que el texto tiene que avisar.
    expect(base.estado.tablas.calidad_alimentacion_ensayos.some((e) => e.sheets_pendiente === true)).toBe(false);
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("un ensayo que no existe contesta 404 y no escribe nada", async () => {
    const res = await patch("no-esta", cuerpoDeEnsayo());
    expect(res.status).toBe(404);
    expect(escribirBloque).not.toHaveBeenCalled();
  });
});

describe("borrar un ensayo", () => {
  /** La planilla tiene el 8/7 y el 25/11 de Filler 1 y el 8/7 de Filler 2. */
  const sembrar = () =>
    cargar(
      ensayoCargado("e1", "Filler 1", "2026-07-08"),
      ensayoCargado("e2", "Filler 1", "2026-11-25"),
      ensayoCargado("e3", "Filler 2", "2026-07-08"),
    );

  it("audita antes de borrar: si la auditoría no entra, no se borra nada", async () => {
    sembrar();
    reglas.alInsertar = (tabla) =>
      tabla === "auditoria" ? { message: "permission denied for table auditoria" } : null;

    const res = await borrar("e2");

    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/permission denied for table auditoria/);
    expect(base.estado.tablas.calidad_alimentacion_ensayos.map((e) => e.id)).toContain("e2");
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("audita con el verbo borrar, el módulo calidad y el id del ensayo", async () => {
    sembrar();
    await borrar("e2");

    expect(base.estado.tablas.auditoria).toHaveLength(1);
    expect(base.estado.tablas.auditoria[0]).toMatchObject({
      modulo: "calidad",
      entidad: "calidad_alimentacion_ensayos",
      entidad_id: "e2",
      accion: "borrar",
      usuario_id: "ana",
      usuario_nombre: "Ana Pérez",
      contexto: { molino: "Filler 1", fecha: "2026-11-25", muestra_inicial_g: 200.41 },
    });
    expect(base.estado.tablas.calidad_alimentacion_ensayos.map((e) => e.id)).not.toContain("e2");
  });

  it("redibuja la planilla sacando la fecha borrada, que es la única que se confirma", async () => {
    sembrar();
    const res = await borrar("e2");

    expect((await res.json()).planilla).toEqual({ ok: true });
    expect(escribirBloque).toHaveBeenCalled();
  });

  it("no se lleva por delante una fecha que está sólo en la planilla: la nombra y no escribe", async () => {
    // Además del 25/11, la planilla tiene un 30/12 que el sistema nunca vio.
    grilla = planillaConDosMolinos(["8/7/2026", "25/11/2026"]);
    grilla[3] = ["Fecha:", "8/7/2026", "", "25/11/2026", "", "30/12/2026", "", "Promedio"];
    grilla[5] = ["Tamiz", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Retenido (g)", "Retenido (%)", "Malla (mm)", "Retenido (%)", "Retenido (%)"];
    sembrar();

    const res = await borrar("e2");
    const { planilla } = await res.json();

    expect(planilla.ok).toBe(false);
    expect(planilla.reintentable).toBe(false);
    expect(planilla.fechasQueSobran).toContainEqual({ molino: "Filler 1", fecha: "2026-12-30" });
    expect(escribirBloque).not.toHaveBeenCalled();
    // El ensayo se borró igual, y la auditoría lo dice.
    expect(base.estado.tablas.calidad_alimentacion_ensayos.map((e) => e.id)).not.toContain("e2");
    // La planilla quedó mostrando algo que el sistema ya no tiene, y no hay fila del
    // borrado donde dejar la marca: se marcan los que le quedan al molino (e1), que
    // **no son los que están mal** —la marca dice «no coinciden», no «a éste le falta
    // algo»—, y no se toca el otro molino.
    expect(base.estado.tablas.calidad_alimentacion_ensayos.map((e) => [e.id, e.sheets_pendiente])).toEqual([
      ["e1", true],
      ["e3", false],
    ]);
  });

  it("lee la pestaña una sola vez: el freno se confirma sólo para la fecha que se sacó, sin una segunda lectura", async () => {
    sembrar();
    await borrar("e2");
    expect(leerValores).toHaveBeenCalledTimes(1);
  });

  it("al borrar el último ensayo de un molino la planilla no se puede redibujar y queda anotado en los ensayos del otro molino", async () => {
    // El bloque de Filler 2 de la planilla se tendría que vaciar, y eso el sistema no lo hace.
    sembrar();
    const res = await borrar("e3");
    const { planilla } = await res.json();

    expect(res.status).toBe(200);
    expect(planilla.ok).toBe(false);
    expect(planilla.reintentable).toBe(false);
    expect(planilla.error).toMatch(/Filler 2/);
    expect(escribirBloque).not.toHaveBeenCalled();
    // No queda ninguno de Filler 2 donde marcar: se marca lo que hay.
    const marcados = base.estado.tablas.calidad_alimentacion_ensayos.filter((e) => e.sheets_pendiente === true);
    expect(marcados.map((e) => e.id).sort()).toEqual(["e1", "e2"]);
  });

  it("si no queda ningún ensayo en todo el sistema lo dice, porque no hay dónde anotarlo", async () => {
    cargar(ensayoCargado("e3", "Filler 2", "2026-07-08"));
    grilla = planillaConDosMolinos(["8/7/2026"]);
    grilla[3] = ["Fecha:", "8/7/2026", "", "Promedio"];

    const res = await borrar("e3");
    const { planilla } = await res.json();

    expect(planilla.ok).toBe(false);
    expect(planilla.error).toMatch(/no queda ningún ensayo/i);
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("si leer los ensayos falla después del borrado, no se escribe nada y se marcan todos los que quedan", async () => {
    sembrar();
    reglas.fallarLaLecturaDeEnsayos = true;

    const res = await borrar("e2");
    const { planilla } = await res.json();

    expect(res.status).toBe(200);
    expect(planilla.ok).toBe(false);
    expect(planilla.reintentable).toBe(true);
    expect(planilla.error).toContain("fetch failed");
    expect(escribirBloque).not.toHaveBeenCalled();
    expect(base.estado.tablas.calidad_alimentacion_ensayos.map((e) => [e.id, e.sheets_pendiente])).toEqual([
      ["e1", true],
      ["e3", true],
    ]);
  });

  it("un ensayo que no existe contesta 404 y no audita", async () => {
    const res = await borrar("no-esta");
    expect(res.status).toBe(404);
    expect(base.estado.tablas.auditoria).toHaveLength(0);
  });

  it("sin permiso de edición no audita ni borra", async () => {
    sembrar();
    sesion.puedeEditar = false;
    expect((await borrar("e2")).status).toBe(403);
    expect(base.estado.tablas.auditoria).toHaveLength(0);
    expect(base.estado.tablas.calidad_alimentacion_ensayos).toHaveLength(3);
  });
});

describe("el reintento de la planilla", () => {
  it("vuelve a escribir con todos los ensayos y apaga el pendiente si sale bien", async () => {
    grilla = planillaConDosMolinos(["8/7/2026"]);
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    base.estado.tablas.calidad_alimentacion_ensayos[0].sheets_pendiente = true;

    const res = await reintentar();

    expect(res.status).toBe(200);
    expect(escribirBloque).toHaveBeenCalled();
    expect(base.estado.tablas.calidad_alimentacion_ensayos.every((e) => e.sheets_pendiente === false)).toBe(true);
  });

  it("no levanta el freno: con una fecha de más en la planilla se vuelve a negar y no escribe", async () => {
    // El sistema no tiene el 25/11 que la planilla sí.
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    base.estado.tablas.calidad_alimentacion_ensayos[0].sheets_pendiente = true;

    const res = await reintentar();
    const cuerpo = await res.json();

    expect(res.status).toBe(409);
    expect(cuerpo.planilla.fechasQueSobran).toEqual([{ molino: "Filler 1", fecha: "2026-11-25" }]);
    expect(escribirBloque).not.toHaveBeenCalled();
    // Sigue pendiente: lo que no llegó a la planilla, no llegó.
    expect(base.estado.tablas.calidad_alimentacion_ensayos[0].sheets_pendiente).toBe(true);
  });

  it("una planilla que no se deja escribir contesta 502 con el texto de Google", async () => {
    grilla = planillaConDosMolinos(["8/7/2026"]);
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    escribirBloque.mockRejectedValue(new Error("The caller does not have permission"));

    const res = await reintentar();

    expect(res.status).toBe(502);
    expect((await res.json()).planilla.error).toContain("The caller does not have permission");
  });

  it("un fallo de Google en el reintento sale con el texto de Google y nada más: no inventa que no hay dónde anotar", async () => {
    // El reintento no marca nada porque el pendiente ya existe (por eso hay un
    // botón de reintento). «Nada que marcar» no es «ningún lugar donde marcar», y
    // sólo lo segundo se le dice a alguien. Agregar esa frase acá sería una mentira
    // pegada al diagnóstico que esta ruta existe para mostrar sin traducir.
    grilla = planillaConDosMolinos(["8/7/2026"]);
    cargar(ensayoCargado("e1", "Filler 1", "2026-07-08"), ensayoCargado("e3", "Filler 2", "2026-07-08"));
    base.estado.tablas.calidad_alimentacion_ensayos[0].sheets_pendiente = true;
    escribirBloque.mockRejectedValue(new Error("Google dijo 503"));

    const { planilla } = await (await reintentar()).json();

    expect(planilla.error).toContain("Google dijo 503");
    expect(planilla.error).not.toMatch(/Además|ningún ensayo/);
    // Y el pendiente que había sigue ahí.
    expect(base.estado.tablas.calidad_alimentacion_ensayos[0].sheets_pendiente).toBe(true);
  });

  it("sin permiso de edición no escribe", async () => {
    sesion.puedeEditar = false;
    expect((await reintentar()).status).toBe(403);
    expect(escribirBloque).not.toHaveBeenCalled();
  });
});

describe("leer los ensayos de la base", () => {
  it("una abertura que Postgres devuelve como texto sigue siendo la del tamiz: el reparto no da todo cero", async () => {
    // `numeric` puede viajar como "0.841" o como un float que no es el literal.
    // `repartoDe` empareja por igualdad exacta, y un desencuentro da ceros SIN error.
    base.estado.tablas.calidad_alimentacion_ensayos.push({
      id: "e1", molino: "Filler 1", fecha: "2026-07-08",
      muestra_inicial_g: "200.41", observaciones: null, sheets_pendiente: false,
    });
    base.estado.tablas.calidad_alimentacion_retenidos.push(
      ...TAMICES.map((t, i) => ({
        ensayo_id: "e1",
        // Texto, con ceros de más, y uno con ruido de punto flotante.
        abertura_mm: i === 7 ? "0.8410000000000001" : t.abertura_mm.toFixed(4),
        retenido_g: i === 1 ? "0" : `${10 + i}.5`,
      })),
    );

    const [ensayo] = await traerEnsayos(clienteDeLaRuta());
    const reparto = repartoDe(ensayo);

    expect(ensayo.muestra_inicial_g).toBe(200.41);
    expect(ensayo.retenidos.map((r) => r.abertura_mm)).toEqual(TAMICES.map((t) => t.abertura_mm));
    expect(reparto.problema).toBeUndefined();
    expect(reparto.porTamiz.some((p) => (p.porcentaje ?? 0) > 0)).toBe(true);
    // Un cero de verdad sigue siendo cero y no «sin pesar».
    expect(ensayo.retenidos[1].retenido_g).toBe(0);
  });

  it("un tamiz sin fila queda en null, que es «no se pesó», y no en cero", async () => {
    base.estado.tablas.calidad_alimentacion_ensayos.push({
      id: "e1", molino: "Filler 2", fecha: "2026-07-08",
      muestra_inicial_g: 200, observaciones: null, sheets_pendiente: false,
    });
    base.estado.tablas.calidad_alimentacion_retenidos.push({ ensayo_id: "e1", abertura_mm: 25.4, retenido_g: 5 });

    const [ensayo] = await traerEnsayos(clienteDeLaRuta());

    expect(ensayo.retenidos).toHaveLength(12);
    expect(ensayo.retenidos[0].retenido_g).toBe(5);
    expect(ensayo.retenidos[11].retenido_g).toBeNull();
  });

  it("una abertura que no es de ningún tamiz tira, en vez de dejar pasar un ensayo que da cero", async () => {
    base.estado.tablas.calidad_alimentacion_ensayos.push({
      id: "e1", molino: "Filler 1", fecha: "2026-07-08",
      muestra_inicial_g: 200, observaciones: null, sheets_pendiente: false,
    });
    base.estado.tablas.calidad_alimentacion_retenidos.push({ ensayo_id: "e1", abertura_mm: 3.33, retenido_g: 5 });

    await expect(
      traerEnsayos(clienteDeLaRuta())
    ).rejects.toThrow(/3\.33/);
  });

  it("trae los retenidos de más de doscientos ensayos sin armar un .in() de más", async () => {
    for (let i = 0; i < 250; i++) {
      base.estado.tablas.calidad_alimentacion_ensayos.push({
        id: `e${i}`, molino: "Filler 1", fecha: `2020-01-01`, muestra_inicial_g: 100,
        observaciones: null, sheets_pendiente: false,
      });
      base.estado.tablas.calidad_alimentacion_retenidos.push({ ensayo_id: `e${i}`, abertura_mm: 25.4, retenido_g: 1 });
    }

    const ensayos = await traerEnsayos(clienteDeLaRuta());

    expect(ensayos).toHaveLength(250);
    expect(ensayos.every((e) => e.retenidos[0].retenido_g === 1)).toBe(true);
  });
});
