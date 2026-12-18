import { estadisticaDe, valorDe, type Estadistica, type MuestraResuelta } from "./indicadores";
import { fueraDeLimite, limiteDe } from "./limites";
import type { Determinacion, Limite } from "./types";

/**
 * Todas las determinaciones de un producto, cada una con su promedio, su
 * dispersión y cuántas veces se fue de límite.
 *
 * Es la tabla que la pantalla de indicadores no tenía: ahí el resumen por
 * producto muestra humedad, peso volumétrico y cal útil, y **la granulometría
 * —que es la mitad del trabajo del laboratorio— no aparecía en ningún
 * promedio**. Medido el 17/12/2026 sobre las 223 muestras del archivo, de los
 * 93 pares (producto, determinación) con algún dato, 76 son de granulometría.
 *
 * Dos cosas que no se deducen leyendo las columnas:
 *
 * **«Fuera de límite» y «sin límite» son respuestas distintas y la tabla las
 * separa.** De esos 93 pares, **8 tienen un límite cargado**. Por eso en todo
 * el archivo hay un solo desvío —el acumulado #200 de la Cal del 09/12/2026— y
 * leerlo como «el proceso está bajo control» sería exactamente al revés: el
 * 91% de lo que se mide no se compara contra nada. Una columna que dijera `0`
 * en los 85 renglones sin límite afirmaría que estuvieron adentro.
 *
 * **El desvío estándar es lo que contesta «¿esto viene parejo?»**, que con un
 * solo evento fuera de límite en todo el archivo es la única señal que la
 * tabla puede dar hoy. Y da señal: el acumulado #50 de Despacho a Kartonsec
 * tiene un desvío del 97% de su promedio, y el #6 de Arena Lourdes del 83%,
 * mientras que la humedad de Filler 1 está en el 29%.
 *
 * **Nada se recalcula acá.** Los valores salen de `valorDe()` —la misma que
 * arma las series del gráfico— y el límite se evalúa con `fueraDeLimite()`, la
 * misma del listado y del formulario. Si esta tabla y el listado dijeran cosas
 * distintas sobre la misma muestra, sería porque alguien escribió el criterio
 * dos veces.
 */

export interface RenglonDeDeterminacion {
  /** Única dentro del producto: `"humedad"`, `"acumulado:200"`. Es la `key` de React. */
  clave: string;
  determinacion: Determinacion;
  /** Null en las tres que no son de granulometría. */
  malla: number | null;
  estadistica: Estadistica;
  /** El límite cargado para esta determinación, o `null` si no hay ninguno. */
  limite: Limite | null;
  /**
   * Cuántas muestras del período se fueron de ese límite.
   *
   * Son **eventos y no muestras**: una muestra que rompe el límite de humedad
   * y el del acumulado #200 suma uno en cada renglón. Hoy el archivo entero
   * tiene un solo evento, así que la distinción no cambia ningún número —pero
   * sí cambia qué significa la columna, y conviene que signifique lo mismo
   * cuando haya más límites cargados.
   *
   * Vale `0` sólo cuando hay límite. Sin límite es `null`: ver el docstring
   * del archivo.
   */
  eventos: number | null;
}

export interface FichaDelProducto {
  producto_id: string;
  /** Cuántas muestras del producto hay en el período, midan lo que midan. */
  muestras: number;
  renglones: RenglonDeDeterminacion[];
  /** Cuántos de esos renglones tienen un límite cargado. */
  conLimite: number;
  /** La suma de los eventos de todos los renglones. */
  eventos: number;
}

/** Las tres que no dependen de la granulometría, en el orden de la pantalla. */
const SUELTAS: Determinacion[] = ["humedad", "peso_volumetrico", "cal_util_vial"];

/**
 * Un renglón por determinación con **al menos un dato** en el período.
 *
 * Las que no se midieron no aparecen. Un renglón con `n = 0` ocupa un lugar
 * para decir que no hay nada que decir, y en esta tabla sobran: la cal útil
 * vial se mide sólo en la Cal, y las otras siete filas de producto la
 * mostrarían vacía.
 */
export function fichaDelProducto(
  muestras: MuestraResuelta[],
  limites: Limite[],
  productoId: string
): FichaDelProducto {
  const suyas = muestras.filter((m) => m.producto_id === productoId);
  const delProducto = limites.filter((l) => l.producto_id === productoId);

  const renglones: RenglonDeDeterminacion[] = [];

  const agregar = (determinacion: Determinacion, malla: number | null) => {
    const valores = suyas.map((m) => valorDe(m, { determinacion, malla }));
    const estadistica = estadisticaDe(valores);
    if (estadistica.n === 0) return;

    const limite = limiteDe(delProducto, determinacion, malla) ?? null;
    renglones.push({
      clave: malla === null ? determinacion : `${determinacion}:${malla}`,
      determinacion,
      malla,
      estadistica,
      limite,
      eventos: limite === null ? null : valores.filter((v) => fueraDeLimite(v, limite)).length,
    });
  };

  for (const d of SUELTAS) agregar(d, null);

  // Las mallas de este producto y no las del período: ofrecer la #6 en Filler 1
  // porque la midió un Calcio llenaría la tabla de renglones vacíos.
  const mallas = [...new Set(suyas.flatMap((m) => m.retenidos.map((r) => r.malla)))].sort(
    (a, b) => a - b
  );
  // Retenido y acumulado de cada malla, juntos: así se lee «de lo que quedó en
  // la #100, el acumulado va en 5,8» sin saltar media tabla.
  for (const malla of mallas) {
    agregar("retenido", malla);
    agregar("acumulado", malla);
  }

  return {
    producto_id: productoId,
    muestras: suyas.length,
    renglones,
    conLimite: renglones.filter((r) => r.limite !== null).length,
    eventos: renglones.reduce((a, r) => a + (r.eventos ?? 0), 0),
  };
}

/**
 * El mismo corte, pero partido por materia prima.
 *
 * Existe porque es lo que el campo de materia prima vino a habilitar: Filler 1
 * sale de chocolata, de caliza o de dolomita, y hasta el 17/12/2026 su promedio
 * los mezclaba. Medido ese día sobre el acumulado #200 de sus 40 muestras, los
 * tres grupos marcados dan 29,55 · 28,08 · 33,20 contra 24,45 de las 31 sin
 * marcar, y **el desvío de los grupos marcados es la mitad** (2,10 y 3,16
 * contra 6,04): la dispersión del producto entero era en parte la diferencia
 * entre materiales, no la variación del proceso.
 *
 * Con cuatro muestras por grupo eso es una señal, no una conclusión, y por eso
 * la pantalla muestra el `n` de cada grupo pegado al número.
 *
 * **«Sin especificar» es un grupo más y va último.** Son 31 de las 40, o sea
 * la mayoría: esconderlo mostraría nueve muestras y dejaría creer que es todo
 * lo que hay.
 */
export interface GrupoDeMateriaPrima {
  /** `null` es «no se dijo de cuál salió». */
  materia: string | null;
  muestras: number;
  estadistica: Estadistica;
}

export function porMateriaPrima(
  muestras: MuestraResuelta[],
  productoId: string,
  determinacion: Determinacion,
  malla: number | null
): GrupoDeMateriaPrima[] {
  const suyas = muestras.filter((m) => m.producto_id === productoId);

  const grupos = new Map<string, MuestraResuelta[]>();
  for (const m of suyas) {
    const clave = m.materia_prima ?? "";
    const suyo = grupos.get(clave) ?? [];
    suyo.push(m);
    grupos.set(clave, suyo);
  }

  return [...grupos]
    .map(([clave, delGrupo]) => ({
      materia: clave === "" ? null : clave,
      muestras: delGrupo.length,
      estadistica: estadisticaDe(delGrupo.map((m) => valorDe(m, { determinacion, malla }))),
    }))
    .sort((a, b) => {
      if (a.materia === null) return 1;
      if (b.materia === null) return -1;
      return a.materia.localeCompare(b.materia, "es");
    });
}
