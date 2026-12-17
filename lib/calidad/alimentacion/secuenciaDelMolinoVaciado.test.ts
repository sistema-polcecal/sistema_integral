import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseDeMentira, type Fila } from "@/lib/core/supabaseDeMentira";
import { TAMICES } from "./tamices";
import type { EnsayoDeLaBase } from "./consultas";
import type { Molino } from "./tipos";

/**
 * **La secuencia**, no una pantalla: qué consejo da el sistema en cada uno de los
 * estados que una persona recorre después de borrar el último ensayo de un molino.
 *
 * Existe porque la ronda anterior probó **un** render —que el aviso de no borrar a
 * mano llegara al HTML— y eso era cierto de esa pantalla y falso de la sucesión: la
 * misma situación, recargada o reintentada, volvía a recomendar justo la acción que
 * ese aviso existe para impedir. Un test que mira una foto no puede ver eso, y es la
 * misma clase de defecto que la ronda venía a cerrar.
 *
 * El peligro, en una línea: si el bloque de un molino se queda **sin ninguna fecha**,
 * `leerElLayout` no lo distingue de una planilla recalculando, se niega a leerla, y
 * desde entonces no se puede redibujar nada ni cargar un ensayo de **ningún** molino.
 * Sacar a mano «las fechas que el sistema no tiene» es exactamente lo que deja un
 * bloque así cuando el sistema no tiene ninguna de las que ese bloque muestra.
 *
 * Los tres estados se recorren con las piezas de verdad —el escritor con la planilla
 * fingida, `anotarLaPlanilla` sobre un Supabase de mentira, `laFranja` y el
 * componente—, porque el defecto vivía justo en las junturas. **Nada de acá escribe
 * en una planilla real ni toca la base.**
 */

let grilla: string[][] = [];

vi.mock("@/lib/core/google", () => ({ hayCredencialesGoogle: () => true }));
vi.mock("@/lib/core/sheets", () => ({
  leerValores: async () => grilla,
  asegurarColumnas: async () => undefined,
  escribirBloque: async () => undefined,
}));

import { redibujarLaPlanilla } from "./planilla/escribir";
import { anotarLaPlanilla } from "./consultas";
import { laFranja, type LoQueSeHizo } from "./pantalla";
import FranjaDeLaPlanilla from "@/app/(app)/calidad/ensayos/alimentacion/FranjaDeLaPlanilla";

/** La misma forma de planilla que usan los otros tests del módulo. */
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

function ensayo(molino: Molino, fecha: string, pendiente = false): EnsayoDeLaBase {
  return {
    id: `${molino}-${fecha}`,
    molino,
    fecha,
    muestra_inicial_g: 200,
    observaciones: null,
    retenidos: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, retenido_g: 10 })),
    sheets_pendiente: pendiente,
  };
}

const base = supabaseDeMentira();
const admin = () => base.admin as unknown as SupabaseClient;

function dibujar(
  ensayos: EnsayoDeLaBase[],
  ultimo: Parameters<typeof laFranja>[1],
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

/**
 * El consejo peligroso, tal como lo escriben hoy los tres lugares que lo dan: el
 * freno del escritor, la línea genérica de la franja y el texto de «sólo queda la
 * marca». Se busca por la acción —sacar de la planilla— y no por una frase exacta,
 * para que reescribirla con otras palabras no lo deje pasar.
 */
const SACAR_DE_LA_PLANILLA = /sacar(?:los|las|lo|la|)\s+(?:esas columnas\s+)?de la planilla/i;

/**
 * Lo que la persona recorre tras borrar el último ensayo de Filler 2. Devuelve los
 * tres estados dibujados, en orden.
 *
 * `fechasDeFiller2` son las que la planilla muestra de ese molino: una sola es el
 * caso de todos los días, y dos —la planilla adelantada un ensayo— es el que nunca
 * llegaba al aviso bueno.
 */
async function losTresEstados(fechasDeFiller2: string[], laQueSeBorra: string) {
  grilla = planilla(["8/7/2026"], fechasDeFiller2);
  const quedan = [ensayo("Filler 1", "2026-07-08")];
  base.reiniciar({
    calidad_alimentacion_ensayos: quedan.map((e): Fila => ({
      id: e.id,
      molino: e.molino,
      fecha: e.fecha,
      sheets_pendiente: false,
    })),
  });

  // 1. La respuesta del DELETE: la fecha borrada viaja como `puedenSacarse` y, como
  //    al molino no le queda ningún ensayo donde anotar, se marcan todos.
  const resultado = await redibujarLaPlanilla(quedan, {
    puedenSacarse: [{ molino: "Filler 2", fecha: laQueSeBorra }],
  });
  const planillaDelDelete = await anotarLaPlanilla(admin(), resultado, "todos");
  const alBorrar = dibujar(quedan, planillaDelDelete, {
    tipo: "borrado",
    molino: "Filler 2",
    fecha: laQueSeBorra,
  });

  // 2. Se recarga la página: lo único que sobrevive es la marca.
  const marcados = quedan.map((e) => ({ ...e, sheets_pendiente: true }));
  const alRecargar = dibujar(marcados, null);

  // 3. Se aprieta «Probar de nuevo»: el reintento nunca pasa `puedenSacarse`.
  const delReintento = await redibujarLaPlanilla(quedan);
  const planillaDelReintento = await anotarLaPlanilla(admin(), delReintento, []);
  const alReintentar = dibujar(marcados, planillaDelReintento);

  return { alBorrar, alRecargar, alReintentar, resultado, delReintento };
}

beforeEach(() => {
  process.env.GOOGLE_SHEETS_ALIMENTACION_ID = "planilla-de-mentira";
  grilla = planilla(["8/7/2026"], ["8/7/2026"]);
});

describe("borrar el último ensayo de un molino: los tres estados que siguen", () => {
  it("ninguno de los tres manda a sacar esas fechas de la planilla", async () => {
    const { alBorrar, alRecargar, alReintentar } = await losTresEstados(["8/7/2026"], "2026-07-08");

    expect(alBorrar, "la respuesta del borrado").not.toMatch(SACAR_DE_LA_PLANILLA);
    expect(alRecargar, "tras recargar").not.toMatch(SACAR_DE_LA_PLANILLA);
    expect(alReintentar, "tras «Probar de nuevo»").not.toMatch(SACAR_DE_LA_PLANILLA);
  });

  it("los tres son franjas de verdad y no una pantalla vacía que pasa el test por no decir nada", async () => {
    const { alBorrar, alRecargar, alReintentar } = await losTresEstados(["8/7/2026"], "2026-07-08");

    for (const html of [alBorrar, alRecargar, alReintentar]) {
      expect(html).toContain("role=\"alert\"");
      expect(html.length).toBeGreaterThan(200);
    }
  });

  it("el aviso de no borrar a mano no se pierde al recargar ni al reintentar: el reintento vuelve a darlo", async () => {
    const { alBorrar, alReintentar } = await losTresEstados(["8/7/2026"], "2026-07-08");

    expect(alBorrar).toContain("No conviene borrar esas columnas a mano");
    // Y el reintento, que es el que hoy contesta con el freno equivocado, tiene que
    // llegar al mismo diagnóstico: es la misma planilla y el mismo sistema.
    expect(alReintentar).toContain("No conviene borrar esas columnas a mano");
  });

  it("con la planilla adelantada un ensayo pasa lo mismo: el borrado llega al aviso bueno y no al genérico", async () => {
    // La planilla muestra dos fechas de Filler 2 y el sistema tenía una sola. Al
    // borrarla, lo que sobra ya no es sólo la que se sacó, así que el freno de
    // siempre se adelantaba y recomendaba vaciar el bloque.
    const { alBorrar, alRecargar, alReintentar } = await losTresEstados(
      ["8/7/2026", "9/7/2026"],
      "2026-07-09"
    );

    expect(alBorrar, "la respuesta del borrado").not.toMatch(SACAR_DE_LA_PLANILLA);
    expect(alRecargar, "tras recargar").not.toMatch(SACAR_DE_LA_PLANILLA);
    expect(alReintentar, "tras «Probar de nuevo»").not.toMatch(SACAR_DE_LA_PLANILLA);
    expect(alBorrar).toContain("No conviene borrar esas columnas a mano");
  });
});

describe("el control positivo: donde sacarlas es seguro, se sigue diciendo", () => {
  it("un bloque al que le quedan fechas del sistema sí manda a sacar las que sobran", async () => {
    // Sin esto, el test de arriba pasaría igual si el consejo desapareciera de todo el
    // sistema —o si el regex no encontrara nunca nada—.
    grilla = planilla(["8/7/2026", "25/11/2026"], ["8/7/2026"]);
    const ensayos = [ensayo("Filler 1", "2026-07-08"), ensayo("Filler 2", "2026-07-08")];
    const resultado = await redibujarLaPlanilla(ensayos);
    base.reiniciar({
      calidad_alimentacion_ensayos: ensayos.map((e): Fila => ({ id: e.id, sheets_pendiente: false })),
    });
    const estado = await anotarLaPlanilla(admin(), resultado, ensayos.map((e) => e.id));

    expect(dibujar(ensayos, estado)).toMatch(SACAR_DE_LA_PLANILLA);
  });
});
