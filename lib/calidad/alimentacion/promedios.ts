import { TAMICES } from "./tamices";
import { repartoDe } from "./reparto";
import type { Ensayo } from "./tipos";

export interface PromedioPorTamiz {
  abertura_mm: number;
  /**
   * Un número de porcentaje (12,71 quiere decir 12,71 %), no una fracción.
   * `null` es que **ningún ensayo pesó ese tamiz**: no es lo mismo que cero, que
   * afirmaría una medición que nadie tomó.
   */
  porcentaje: number | null;
}

/**
 * El promedio de los porcentajes de cada fecha, tamiz por tamiz. Es el que la
 * planilla muestra en su columna `Promedio` y del que salen los seis números.
 *
 * Un tamiz sin pesar en una fecha (`null`) no entra al promedio de ese tamiz:
 * no es lo mismo «no se midió» que «no quedó nada», y contarlo como cero
 * bajaría el promedio por un dato que nadie tomó.
 */
export function promedioSimple(ensayos: Ensayo[]): PromedioPorTamiz[] {
  const repartos = ensayos.map(repartoDe);
  return TAMICES.map((t, i) => {
    const valores = repartos
      .map((r) => r.porTamiz[i].porcentaje)
      .filter((p): p is number => p !== null);
    return {
      abertura_mm: t.abertura_mm,
      porcentaje: valores.length === 0 ? null : valores.reduce((a, p) => a + p, 0) / valores.length,
    };
  });
}

/**
 * Los gramos de todas las fechas juntos, sobre las muestras iniciales de todas
 * las fechas juntas: una fecha con más muestra pesa más.
 *
 * **No reproduce el promedio ponderado de la planilla, y a propósito.** Su
 * fórmula enumera las fechas a mano y le falta una en cada bloque, que es la
 * misma falla de «una lista que nadie extiende» que dio origen a este trabajo.
 * Acá entran todos los ensayos que se pasen. Los seis números, en cambio, salen
 * del simple —`losSeis`— porque son los que gerencia viene leyendo.
 */
export function promedioPonderado(ensayos: Ensayo[]): PromedioPorTamiz[] {
  const total = ensayos.reduce((a, e) => a + e.muestra_inicial_g, 0);
  return TAMICES.map((t) => {
    const pesados = ensayos
      .map((e) => e.retenidos.find((r) => r.abertura_mm === t.abertura_mm)?.retenido_g ?? null)
      .filter((g): g is number => g !== null);
    if (pesados.length === 0 || !(total > 0)) return { abertura_mm: t.abertura_mm, porcentaje: null };
    return { abertura_mm: t.abertura_mm, porcentaje: (pesados.reduce((a, g) => a + g, 0) / total) * 100 };
  });
}

/**
 * Cuánta piedra, binder y arena se le da de comer al molino: lo único que
 * gerencia lee de toda la planilla.
 *
 * Reproduce la cuenta de la planilla: promedio simple por tamiz, sumado por
 * balde, y lo que falta para cien —el pasante— a la arena. Reproducirla es
 * deliberado: son los números que se vienen leyendo, y el test los ata a las
 * celdas de la planilla leídas el mismo día.
 */
export function losSeis(ensayos: Ensayo[]): { piedra: number; binder: number; arena: number; cuantos: number } {
  if (ensayos.length === 0) return { piedra: 0, binder: 0, arena: 0, cuantos: 0 };

  const baldes = { piedra: 0, binder: 0, arena: 0 };
  promedioSimple(ensayos).forEach((p, i) => {
    // Un tamiz que nadie pesó aporta cero a la suma, como siempre hizo la planilla.
    baldes[TAMICES[i].balde] += p.porcentaje ?? 0;
  });
  baldes.arena += 100 - (baldes.piedra + baldes.binder + baldes.arena);

  return { ...baldes, cuantos: ensayos.length };
}
