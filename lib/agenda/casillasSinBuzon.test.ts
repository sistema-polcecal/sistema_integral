import { describe, it, expect } from "vitest";

import {
  laTablaQueQueda,
  reconciliarCasillasSinBuzon,
  loQueVieronLasTresFases,
  leerLasCasillasSinBuzon,
} from "./casillasSinBuzon";
import { baseEnMemoria } from "./baseEnMemoria.testhelper";

const MALA = "prueba.compras@polcecal.com";
const DETALLE = 'Google OAuth: {"error":"invalid_grant","error_description":"Invalid email or User ID"}';

const sanos = Array.from({ length: 17 }, (_, i) => ({ id: `u${i}`, email: `sano${i}@polcecal.com` }));
const padron = [...sanos, { id: "umalo", email: MALA }];

const entrada = (parcial: Partial<Parameters<typeof laTablaQueQueda>[0]> = {}) => ({
  activas: padron,
  sinBuzon: [] as string[],
  conBuzon: [] as string[],
  guardadas: [] as { usuario_id: string; casilla: string }[],
  ...parcial,
});

describe("laTablaQueQueda", () => {
  it("inserta la casilla mala y no toca a las sanas", () => {
    const r = laTablaQueQueda(entrada({ sinBuzon: [MALA] }));
    expect(r.upsert).toEqual([{ usuario_id: "umalo", casilla: MALA }]);
    expect(r.borrar).toEqual([]);
  });

  it("borra la fila del usuario que dejo de estar activo, aunque ninguna fase lo haya mirado", () => {
    const r = laTablaQueQueda(
      entrada({ activas: sanos, guardadas: [{ usuario_id: "umalo", casilla: MALA }] })
    );
    expect(r.borrar).toEqual(["umalo"]);
    expect(r.upsert).toEqual([]);
  });

  it("borra la fila de la casilla que volvio a andar", () => {
    const r = laTablaQueQueda(
      entrada({ conBuzon: [MALA], guardadas: [{ usuario_id: "umalo", casilla: MALA }] })
    );
    expect(r.borrar).toEqual(["umalo"]);
  });

  it("NO borra la fila que ninguna fase alcanzo estando el usuario activo", () => {
    // El corte por tiempo: no está ni en `sinBuzon` ni en `conBuzon`. Olvidar
    // un problema conocido porque no alcanzó el tiempo es la falla cara.
    const r = laTablaQueQueda(entrada({ guardadas: [{ usuario_id: "umalo", casilla: MALA }] }));
    expect(r.borrar).toEqual([]);
    expect(r.upsert).toEqual([]);
  });

  it("normaliza el email igual que los canales", () => {
    const r = laTablaQueQueda(
      entrada({
        activas: [{ id: "umalo", email: "  Prueba.Compras@Polcecal.com " }],
        sinBuzon: [MALA],
      })
    );
    expect(r.upsert).toEqual([{ usuario_id: "umalo", casilla: MALA }]);
  });

  it("y tambien para borrar: la casilla que volvio a andar llega en otro case", () => {
    const r = laTablaQueQueda(
      entrada({
        activas: [{ id: "umalo", email: "Prueba.Compras@Polcecal.com" }],
        conBuzon: ["prueba.compras@polcecal.com"],
        guardadas: [{ usuario_id: "umalo", casilla: MALA }],
      })
    );
    expect(r.borrar).toEqual(["umalo"]);
  });

  it("dos usuarios activos con la misma casilla dan dos filas", () => {
    const r = laTablaQueQueda(
      entrada({
        activas: [
          { id: "uno", email: MALA },
          { id: "dos", email: MALA },
        ],
        sinBuzon: [MALA],
      })
    );
    expect(r.upsert).toHaveLength(2);
    expect(r.upsert.map((f) => f.usuario_id).sort()).toEqual(["dos", "uno"]);
  });

  it("una casilla que no esta en el padron no se inserta", () => {
    const r = laTablaQueQueda(entrada({ sinBuzon: ["fantasma@polcecal.com"] }));
    expect(r.upsert).toEqual([]);
  });

  it("si una fase la dio por mala y otra por buena, gana la mala", () => {
    // Pasa de verdad: `canales` abre el canal bien y, segundos después, el
    // barrido se come un 403 de otra cosa. Ante la duda, la fila queda.
    const r = laTablaQueQueda(entrada({ sinBuzon: [MALA], conBuzon: [MALA] }));
    expect(r.upsert).toEqual([{ usuario_id: "umalo", casilla: MALA }]);
    expect(r.borrar).toEqual([]);
  });
});

describe("reconciliarCasillasSinBuzon", () => {
  it("escribe la fila nueva con el detalle crudo de Google", async () => {
    const base = baseEnMemoria({
      usuarios: padron.map((u) => ({ ...u, activo: true })),
      agenda_casillas_sin_buzon: [],
    });

    const r = await reconciliarCasillasSinBuzon(
      base.cliente,
      { sinBuzon: [MALA], conBuzon: [] },
      DETALLE
    );

    expect(r.error).toBeNull();
    expect(r.sinBuzon).toBe(1);
    expect(base.tablas.agenda_casillas_sin_buzon).toHaveLength(1);
    expect(base.tablas.agenda_casillas_sin_buzon[0]).toMatchObject({
      usuario_id: "umalo",
      casilla: MALA,
      detalle: DETALLE,
    });
  });

  it("no pisa detectado_el al reconfirmar, y si mueve visto_el", async () => {
    const VIEJO = "2026-11-24T08:00:00+00:00";
    const base = baseEnMemoria({
      usuarios: padron.map((u) => ({ ...u, activo: true })),
      agenda_casillas_sin_buzon: [
        { usuario_id: "umalo", casilla: MALA, detectado_el: VIEJO, visto_el: VIEJO, detalle: "viejo" },
      ],
    });

    await reconciliarCasillasSinBuzon(base.cliente, { sinBuzon: [MALA], conBuzon: [] }, DETALLE);

    const fila = base.tablas.agenda_casillas_sin_buzon[0];
    expect(fila.detectado_el).toBe(VIEJO);
    expect(fila.visto_el).not.toBe(VIEJO);
  });

  it("borra la fila del usuario desactivado sin que ninguna fase lo haya mirado", async () => {
    const base = baseEnMemoria({
      usuarios: [...sanos.map((u) => ({ ...u, activo: true })), { id: "umalo", email: MALA, activo: false }],
      agenda_casillas_sin_buzon: [
        { usuario_id: "umalo", casilla: MALA, detectado_el: "x", visto_el: "x", detalle: "y" },
      ],
    });

    const r = await reconciliarCasillasSinBuzon(base.cliente, { sinBuzon: [], conBuzon: [] }, DETALLE);

    expect(base.tablas.agenda_casillas_sin_buzon).toEqual([]);
    expect(r.sinBuzon).toBe(0);
  });

  it("un error de lectura se devuelve crudo y no se escribe nada", async () => {
    const base = baseEnMemoria(
      { usuarios: padron.map((u) => ({ ...u, activo: true })), agenda_casillas_sin_buzon: [] },
      { falla: { agenda_casillas_sin_buzon: { select: 'relation "agenda_casillas_sin_buzon" does not exist' } } }
    );

    const r = await reconciliarCasillasSinBuzon(base.cliente, { sinBuzon: [MALA], conBuzon: [] }, DETALLE);

    expect(r.error).toContain("does not exist");
    expect(base.tablas.agenda_casillas_sin_buzon).toEqual([]);
  });
});

/**
 * La unión de las tres fases. El caso que la obliga es el del que se va: su
 * canal vence recién en seis días, así que `canales` ni le pregunta a Google,
 * pero sus eventos futuros siguen ahí y el barrido sí los mira.
 */
describe("loQueVieronLasTresFases", () => {
  const vacia = { sinBuzon: [] as string[], conBuzon: [] as string[] };

  it("alcanza a la casilla que solo vio el barrido, la que conserva su canal vivo", () => {
    const r = loQueVieronLasTresFases(vacia, { sinBuzon: [MALA], conBuzon: [] }, vacia);
    expect(r.sinBuzon).toEqual([MALA]);
  });

  it("alcanza a la que solo vieron los pendientes", () => {
    const r = loQueVieronLasTresFases(vacia, vacia, { sinBuzon: [MALA], conBuzon: [] });
    expect(r.sinBuzon).toEqual([MALA]);
  });

  it("no repite la casilla que vieron las tres", () => {
    const tres = { sinBuzon: [MALA], conBuzon: [] };
    expect(loQueVieronLasTresFases(tres, tres, tres).sinBuzon).toEqual([MALA]);
  });

  it("una fase que tiro no borra nada: sus baldes vienen vacios", () => {
    const r = loQueVieronLasTresFases({ sinBuzon: [], conBuzon: ["sano0@polcecal.com"] }, vacia, vacia);
    expect(r.conBuzon).toEqual(["sano0@polcecal.com"]);
    expect(r.sinBuzon).toEqual([]);
  });
});

/**
 * La lectura para la pantalla. Lo que importa es la ventana entre el push y
 * la migracion: la tabla todavia no existe y `/administracion/usuarios` tiene
 * que seguir andando y DECIR que no pudo comprobarlo, no callar ni romperse.
 */
describe("leerLasCasillasSinBuzon", () => {
  const clienteQue = (r: { data: unknown; error: unknown }) =>
    ({ from: () => ({ select: () => Promise.resolve(r) }) }) as never;

  it("si la tabla todavia no existe, dice que no se pudo comprobar", async () => {
    const r = await leerLasCasillasSinBuzon(
      clienteQue({ data: null, error: { message: 'relation "public.agenda_casillas_sin_buzon" does not exist' } })
    );
    expect(r.comprobado).toBe(false);
    expect(r.porUsuario).toEqual({});
  });

  it("una tabla vacia SI esta comprobada: cero no es lo mismo que no saber", async () => {
    const r = await leerLasCasillasSinBuzon(clienteQue({ data: [], error: null }));
    expect(r.comprobado).toBe(true);
    expect(r.porUsuario).toEqual({});
  });

  it("devuelve la casilla por usuario", async () => {
    const r = await leerLasCasillasSinBuzon(
      clienteQue({ data: [{ usuario_id: "umalo", casilla: MALA }], error: null })
    );
    expect(r).toEqual({ comprobado: true, porUsuario: { umalo: MALA } });
  });
});
