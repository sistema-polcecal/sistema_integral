import { beforeEach, describe, expect, it, vi } from "vitest";
import { TAMICES } from "../tamices";
import type { Ensayo, Molino } from "../tipos";

/**
 * El orden en que `redibujarLaPlanilla` manda los rectángulos, y lo que dice
 * cuando algo falla. Es un test de **cableado**, que es lo único que justifica
 * un test de este tipo: lo que decide qué rectángulos hay vive en `dibujar.ts` y
 * tiene los suyos; lo que no se puede sacar de acá es el ordenamiento de
 * `escribir.ts`, que se rompió tres rondas seguidas sin que ningún test lo
 * notara —volver al orden de dos grupos pasaba la suite entera—.
 *
 * La planilla se finge en `lib/core/sheets`. **Nada de acá escribe en una
 * planilla real.**
 */

let grilla: string[][] = [];
const escrituras: { columna: number; fila: number; filas: (string | number)[][] }[] = [];
let fallaEnLaEscritura: number | null = null;

const escribirBloque = vi.fn(
  async (_planilla: string, _pestana: string, columna: number, fila: number, filas: (string | number)[][]) => {
    if (fallaEnLaEscritura === escrituras.length) {
      throw new Error("Google dijo: 503");
    }
    escrituras.push({ columna, fila, filas });
  }
);

vi.mock("@/lib/core/google", () => ({ hayCredencialesGoogle: () => true }));
vi.mock("@/lib/core/sheets", () => ({
  leerValores: async () => grilla,
  asegurarColumnas: async () => undefined,
  escribirBloque: (...args: Parameters<typeof escribirBloque>) => escribirBloque(...args),
}));

import { redibujarLaPlanilla } from "./escribir";

/** Una planilla como la de antes de la primera redibujada: el resumen pegado a la última fecha. */
function planillaConOchoFechas(): string[][] {
  const g: string[][] = Array.from({ length: 60 }, () => []);
  const bloque = (indiceDelNombre: number, nombre: string, n: number) => {
    g[indiceDelNombre] = [nombre];
    const fechas = ["Fecha:"];
    for (let i = 0; i < n; i++) fechas.push(`${1 + i}/7/2026`, "");
    fechas.push("Promedio");
    g[indiceDelNombre + 1] = fechas;
    g[indiceDelNombre + 2] = ["Muestra inicial (g)", ...Array.from({ length: n }, () => "200")];
    const encabezados = ["Tamiz"];
    for (let i = 0; i < n; i++) encabezados.push("Retenido (g)", "Retenido (%)");
    encabezados.push("Malla (mm)", "Retenido (%)", "Retenido (%)");
    g[indiceDelNombre + 3] = encabezados;
  };
  bloque(2, "Filler 1", 8); // filaFecha 4, el `Malla` viejo en la columna 17
  bloque(20, "Filler 2", 8); // filaFecha 22
  // La tablita, ocho columnas después del resumen, como en la planilla real.
  const c = 25;
  g[3][c] = "Tamaño aproximado";
  g[3][c + 1] = "Filler 1";
  g[3][c + 2] = "Filler 2";
  ["Arena (0 a 6mm)", "Binder (6 a 10mm)", "Piedra (mayor a 12)"].forEach((rotulo, i) => {
    g[4 + i][c] = rotulo;
    g[4 + i][c + 1] = "30,00%";
    g[4 + i][c + 2] = "30,00%";
  });
  return g;
}

/** La misma forma que la de arriba, con las fechas que se le pidan en cada bloque. */
function planillaCon(deFiller1: string[], deFiller2: string[]): string[][] {
  const g: string[][] = Array.from({ length: 60 }, () => []);
  const bloque = (indiceDelNombre: number, nombre: string, fechas: string[]) => {
    g[indiceDelNombre] = [nombre];
    g[indiceDelNombre + 1] = ["Fecha:", ...fechas.flatMap((f) => [f, ""]), "Promedio"];
    g[indiceDelNombre + 2] = ["Muestra inicial (g)", ...fechas.map(() => "200")];
    g[indiceDelNombre + 3] = [
      "Tamiz",
      ...fechas.flatMap(() => ["Retenido (g)", "Retenido (%)"]),
      "Malla (mm)",
      "Retenido (%)",
      "Retenido (%)",
    ];
  };
  bloque(2, "Filler 1", deFiller1);
  bloque(20, "Filler 2", deFiller2);
  const c = 3 + 2 * Math.max(deFiller1.length, deFiller2.length) + 8;
  g[3][c] = "Tamaño aproximado";
  g[3][c + 1] = "Filler 1";
  g[3][c + 2] = "Filler 2";
  ["Arena (0 a 6mm)", "Binder (6 a 10mm)", "Piedra (mayor a 12)"].forEach((rotulo, i) => {
    g[4 + i][c] = rotulo;
    g[4 + i][c + 1] = "30,00%";
    g[4 + i][c + 2] = "30,00%";
  });
  return g;
}

function ensayo(molino: Molino, dia: number): Ensayo {
  return {
    id: `${molino}-${dia}`,
    molino,
    fecha: `2026-07-${String(dia).padStart(2, "0")}`,
    muestra_inicial_g: 200,
    observaciones: null,
    retenidos: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, retenido_g: 10 })),
  };
}

/** Dos ensayos por molino: las dos fechas son de las ocho que la planilla ya tenía. */
const DOS_POR_MOLINO = [ensayo("Filler 1", 1), ensayo("Filler 1", 2), ensayo("Filler 2", 1), ensayo("Filler 2", 2)];

type Escritura = (typeof escrituras)[number];
const enOrden = (): Escritura[] => [...escrituras];

const tocaLaCelda = (e: Escritura, fila: number, columna: number) =>
  fila >= e.fila && fila < e.fila + e.filas.length && columna >= e.columna && columna < e.columna + e.filas[0].length;
const soloVacios = (e: Escritura) => e.filas.every((f) => f.every((v) => v === ""));

beforeEach(() => {
  process.env.GOOGLE_SHEETS_ALIMENTACION_ID = "planilla-de-mentira";
  grilla = planillaConOchoFechas();
  escrituras.length = 0;
  fallaEnLaEscritura = null;
  escribirBloque.mockClear();
});

describe("el orden de las escrituras", () => {
  it("lo que saca el `Malla` viejo se escribe después de lo que pone el nuevo, y lo demás antes", async () => {
    // Ocho fechas en la planilla y dos en el sistema: el resumen nuevo cae en la 7
    // (su `Malla` en la fila 6, columna 7) y el viejo sigue en la 17. El relleno
    // que tapa el viejo se parte en la tablita nueva, y la mitad de la derecha
    // —de puros vacíos— es la que, escrita antes que el `Malla` nuevo, deja la
    // planilla sin ningún ancla. Con el orden de dos grupos (sólo-borra primero)
    // ese pedazo salía antes que el contenido, que es exactamente lo que se rompió
    // tres rondas seguidas.
    const resultado = await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    expect(resultado).toEqual({ ok: true });
    const e = enOrden();

    const quePoneElNuevo = e.findIndex((x) => tocaLaCelda(x, 6, 7) && x.filas[6 - x.fila][7 - x.columna] === "Malla (mm)");
    const queSacaElViejo = e.findIndex((x) => tocaLaCelda(x, 6, 17));
    expect(quePoneElNuevo, "algo pone el Malla nuevo").toBeGreaterThanOrEqual(0);
    expect(queSacaElViejo, "algo tapa el Malla viejo").toBeGreaterThanOrEqual(0);
    expect(soloVacios(e[queSacaElViejo])).toBe(true);

    expect(queSacaElViejo).toBeGreaterThan(quePoneElNuevo);
  });

  it("las filas del mismo pedazo que no son del ancla —las fechas viejas— salen temprano, antes del contenido", async () => {
    await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    const e = enOrden();

    const quePoneElNuevo = e.findIndex((x) => tocaLaCelda(x, 6, 7) && x.filas[6 - x.fila][7 - x.columna] === "Malla (mm)");
    // La fila 4, columna 17, tenía una fecha vieja: hay que sacarla temprano.
    const lasFechasViejas = e.findIndex((x) => tocaLaCelda(x, 4, 17));
    const elTamizDeAbajo = e.findIndex((x) => tocaLaCelda(x, 7, 17));
    expect(soloVacios(e[lasFechasViejas])).toBe(true);
    expect(soloVacios(e[elTamizDeAbajo])).toBe(true);
    expect(lasFechasViejas).toBeLessThan(quePoneElNuevo);
    expect(elTamizDeAbajo).toBeLessThan(quePoneElNuevo);
  });

  it("el único que va último es el que tapa el ancla: ninguna escritura de lo demás viene después", async () => {
    await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    const e = enOrden();
    const queSacaElViejo = e.findIndex((x) => tocaLaCelda(x, 6, 17));
    // Es la última de todas, no sólo posterior al `Malla` nuevo.
    expect(queSacaElViejo).toBe(e.length - 1);
    expect(e[queSacaElViejo].filas).toHaveLength(1);
  });

  it("lo que sólo borra va antes que lo que escribe, y cada grupo de derecha a izquierda", async () => {
    await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    const e = enOrden();

    // Todo lo que sólo borra (menos el marcado, que va último) va antes del primer contenido.
    const primerContenido = e.findIndex((x) => !soloVacios(x));
    const ultimoQueSoloBorra = e.map((x, i) => (soloVacios(x) ? i : -1)).filter((i) => i >= 0 && i < e.length - 1);
    for (const i of ultimoQueSoloBorra) expect(i).toBeLessThan(primerContenido);

    // Entre los de contenido, columnas decrecientes.
    const columnas = e.filter((x) => !soloVacios(x)).map((x) => x.columna);
    expect(columnas).toEqual([...columnas].sort((a, b) => b - a));
  });
});

describe("lo que dice el resultado cuando algo no sale", () => {
  it("la negativa del freno no se reintenta y trae las fechas que se perderían", async () => {
    const resultado = await redibujarLaPlanilla(DOS_POR_MOLINO); // sin confirmar: sobran seis fechas por molino
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.fechasQueSobran!.length).toBeGreaterThan(0);
    expect(resultado.fechasQueSobran).toContainEqual({ molino: "Filler 1", fecha: "2026-07-08" });
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("cuando sí manda a sacar las fechas de la planilla, dice que comprobó que ningún bloque queda sin ninguna", async () => {
    // El consejo es correcto acá —a cada bloque le quedan las fechas que el sistema sí
    // tiene—, y decir que se comprobó es lo que lo separa del otro freno, donde la misma
    // acción deja la planilla imposible de leer. Antes la frase era la misma en los dos
    // y lo único que cambiaba era cuál de los dos se había activado.
    const resultado = await redibujarLaPlanilla(DOS_POR_MOLINO);
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.error).toMatch(/sacarlos de la planilla/);
    expect(resultado.error).toMatch(/se comprobó antes de decirlo/);
    expect(resultado.error).toMatch(/le quedan fechas que el sistema sí tiene/);
  });

  it("un bloque del que el sistema no tiene ni una de sus fechas frena, aunque el molino sí tenga ensayos", async () => {
    // La planilla muestra el 1/7 de Filler 2 y el sistema tiene el 2/7: una corrección de
    // fecha cuya redibujada no llegó. El molino **tiene** ensayos, así que el freno del
    // molino vaciado no lo veía y contestaba el genérico, que manda a sacar esa fecha de
    // la planilla —y es la única que ese bloque tiene—.
    grilla = planillaCon(["1/7/2026"], ["1/7/2026"]);
    const resultado = await redibujarLaPlanilla([ensayo("Filler 1", 1), ensayo("Filler 2", 2)]);
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.error).toMatch(/No conviene borrar esas columnas a mano/);
    expect(resultado.error).not.toMatch(/sacarlos de la planilla|sacarlas de la planilla/);
    // Y no afirma que el molino no tenga ningún ensayo, porque tiene uno.
    expect(resultado.error).not.toMatch(/no tiene ningún ensayo de ese molino/);
    expect(resultado.fechasQueSobran).toEqual([{ molino: "Filler 2", fecha: "2026-07-01" }]);
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("el diagnóstico no depende de quién llamó: con y sin `puedenSacarse` dice lo mismo", async () => {
    // El borrado pasa la fecha que acaba de sacar y el reintento no pasa nada. Mientras
    // el aviso de no borrar a mano se decidiera después del freno genérico, la misma
    // planilla contestaba una cosa al borrar y la contraria al reintentar.
    grilla = planillaCon(["1/7/2026"], ["1/7/2026"]);
    const quedan = [ensayo("Filler 1", 1)];
    const alBorrar = await redibujarLaPlanilla(quedan, {
      puedenSacarse: [{ molino: "Filler 2", fecha: "2026-07-01" }],
    });
    const alReintentar = await redibujarLaPlanilla(quedan);
    expect(alBorrar).toEqual(alReintentar);
    expect(alBorrar.ok === false && alBorrar.error).toMatch(/No conviene borrar esas columnas a mano/);
  });

  it("vaciar un molino ni confirmando se puede: no se reintenta y dice qué fechas tiene esa columna", async () => {
    const soloFiller2 = DOS_POR_MOLINO.filter((x) => x.molino === "Filler 2");
    const resultado = await redibujarLaPlanilla(soloFiller2, { confirmarEncogimiento: true });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.error).toMatch(/Filler 1 \(8 en la planilla\)/);
    // No manda a borrar las columnas a mano —dejaría un bloque sin fechas, que el
    // lector se niega a leer— y dice por qué.
    expect(resultado.error).not.toMatch(/se borran a mano/);
    expect(resultado.error).toMatch(/No conviene borrar esas columnas a mano/);
    expect(resultado.error).toMatch(/por sus fechas/);
    /*
     * Y no promete que esto se arregle solo, que es lo que decía antes y era
     * falso: cargar un ensayo nuevo de ese molino vuelve a chocar con el freno,
     * porque las fechas viejas siguen sobrando y nadie pasa
     * `confirmarEncogimiento`. O sea que «se actualiza solo cuando se cargue
     * otro» mandaba a alguien a repetir para siempre una acción que no destraba
     * nada.
     *
     * La regla de la casa es que un diagnóstico que promete de más es peor que
     * el silencio: cuesta una tarde. Así que el mensaje dice las dos salidas
     * que existen de verdad, y las dos las hace una persona.
     */
    expect(resultado.error).toMatch(/tampoco lo va a destrabar solo/);
    expect(resultado.error).toMatch(/volver a cargar en el sistema/);
    expect(resultado.error).toMatch(/escribir la fecha\s+nueva encima de la vieja/);
    // Las ocho fechas del bloque que se vaciaría, y de ningún otro.
    expect(resultado.fechasQueSobran).toHaveLength(8);
    expect(resultado.fechasQueSobran!.every((f) => f.molino === "Filler 1")).toBe(true);
    expect(escribirBloque).not.toHaveBeenCalled();
  });

  it("un fallo de Google a mitad de camino no declara que no se pueda reintentar", async () => {
    fallaEnLaEscritura = 0;
    const resultado = await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.fechasQueSobran).toBeUndefined();
    expect(resultado.error).toContain("Google dijo: 503");
  });

  it("un corte antes del último grupo avisa que quedan celdas viejas que hay que borrar a mano", async () => {
    // Cuántas escrituras hay en total: se cuentan en una corrida entera.
    await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    const total = escrituras.length;
    escrituras.length = 0;

    fallaEnLaEscritura = total - 1; // la última, que es la que saca el `Malla` viejo
    const resultado = await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.error).toMatch(/sin borrar celdas del resumen viejo/);
    expect(resultado.error).toMatch(/a mano/);
    // No promete que la redibujada siguiente lo deje completo.
    expect(resultado.error).not.toMatch(/la deja completa/);
  });

  it("un corte al principio no dice que quedó un resumen viejo suelto, porque el nuevo todavía no está", async () => {
    fallaEnLaEscritura = 0;
    const resultado = await redibujarLaPlanilla(DOS_POR_MOLINO, { confirmarEncogimiento: true });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;
    expect(resultado.error).toMatch(/repone lo que falte/);
    expect(resultado.error).not.toMatch(/sin borrar celdas del resumen viejo/);
  });
});
