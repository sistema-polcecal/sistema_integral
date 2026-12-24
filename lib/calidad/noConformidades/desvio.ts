import { limiteDe } from "@/lib/calidad/ensayos/limites";
import type { MuestraEvaluada } from "@/lib/calidad/ensayos/limites";
import type { Determinacion, LadoDelDesvio, Limite, ValorEvaluado } from "@/lib/calidad/ensayos/types";

/** Una determinación que se fue, ya con su límite en texto para mostrar. */
export interface DeterminacionFuera {
  /** "Humedad", "Acumulado #200". */
  etiqueta: string;
  valor: number;
  /** "máx 37", "mín 0,5" — **el lado que se violó**, no los dos. */
  limite: string;
  lado: LadoDelDesvio;
}

const NOMBRES: Record<Determinacion, string> = {
  humedad: "Humedad",
  peso_volumetrico: "Peso volumétrico",
  cal_util_vial: "Cal útil vial",
  retenido: "Retenido",
  acumulado: "Acumulado",
};

/** Coma decimal, como el resto del módulo. `38.2` → `"38,2"`, `5` → `"5"`. */
function comoSeEscribe(n: number): string {
  return n.toLocaleString("es-AR");
}

/**
 * Un valor evaluado se convierte en `DeterminacionFuera` sólo si se fue **y**
 * tiene número **y** su límite sigue cargado.
 *
 * Las tres condiciones son la misma idea por tres lados: no se afirma un
 * desvío que no se puede mostrar. Un `valor` en null no es un desvío sino un
 * dato que falta —lo fija `fueraDeLimite` y esto no lo deshace—, y sin el
 * `Limite` no hay contra qué compararlo, así que inventar el texto sería
 * afirmar un límite que nadie cargó.
 */
function siSeFue(
  evaluado: ValorEvaluado,
  limites: Limite[],
  determinacion: Determinacion,
  malla: number | null
): DeterminacionFuera | null {
  if (!evaluado.fuera || evaluado.valor === null) return null;

  const limite = limiteDe(limites, determinacion, malla);
  if (!limite) return null;

  const borde = evaluado.fuera === "alto" ? limite.maximo : limite.minimo;
  if (borde === null) return null;

  return {
    etiqueta: malla === null ? NOMBRES[determinacion] : `${NOMBRES[determinacion]} #${malla}`,
    valor: evaluado.valor,
    limite: `${evaluado.fuera === "alto" ? "máx" : "mín"} ${comoSeEscribe(borde)}`,
    lado: evaluado.fuera,
  };
}

/**
 * Qué se fue de límite en una muestra ya evaluada, y de cuánto.
 *
 * **Nada se recalcula**: sale de `evaluarMuestra`, que es la misma función que
 * pinta de rojo el listado y el formulario. Si esto hiciera su propia cuenta
 * habría dos criterios de "fuera de límite" y el registro podría contradecir a
 * la pantalla donde se cargó.
 *
 * Recibe **los límites del producto ya filtrados**, igual que el resto del
 * módulo recibe todos y filtra adentro: acá el filtro ya lo hizo quien evaluó.
 */
export function determinacionesFuera(
  evaluada: MuestraEvaluada,
  limitesDelProducto: Limite[]
): DeterminacionFuera[] {
  const fuera: DeterminacionFuera[] = [];

  const sueltas: [ValorEvaluado, Determinacion][] = [
    [evaluada.humedad, "humedad"],
    [evaluada.pesoVolumetrico, "peso_volumetrico"],
    [evaluada.calUtilVial, "cal_util_vial"],
  ];
  for (const [evaluado, determinacion] of sueltas) {
    const d = siSeFue(evaluado, limitesDelProducto, determinacion, null);
    if (d) fuera.push(d);
  }

  // Las dos columnas de cada malla, en el orden en que se leen en la tabla.
  for (const fila of evaluada.granulometria.filas) {
    const r = siSeFue(fila.retenido, limitesDelProducto, "retenido", fila.malla);
    if (r) fuera.push(r);
    const a = siSeFue(fila.acumulado, limitesDelProducto, "acumulado", fila.malla);
    if (a) fuera.push(a);
  }

  return fuera;
}

/**
 * El texto que va a la `descripcion` de la no conformidad.
 *
 * **Una línea sola aunque se hayan ido tres tamices**, porque la muestra es
 * una no conformidad y no tres. Separador ` · `, el mismo que usa el resto de
 * las pantallas para enumerar en una línea.
 */
export function resumenDelDesvio(fuera: DeterminacionFuera[]): string {
  return fuera
    .map((f) => `${f.etiqueta}: ${comoSeEscribe(f.valor)} (${f.limite})`)
    .join(" · ");
}
