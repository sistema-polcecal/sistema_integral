import { TAMICES } from "./tamices";
import type { Ensayo, Reparto } from "./tipos";

/**
 * Cómo se reparte la muestra de un ensayo entre piedra, binder y arena.
 *
 * El porcentaje es un número de porcentaje (12,71 quiere decir 12,71 %) y no
 * una fracción. Es sobre la muestra inicial, no sobre la suma de lo retenido:
 * lo que falta para cien es el pasante, que no se pesa y entra a la arena.
 *
 * Tres decisiones que no se deducen leyendo el código:
 * - Un tamiz sin pesar es `null` y no cero: no es lo mismo «no se midió» que
 *   «no quedó nada». Para la suma cuenta como cero, y no mueve ningún balde
 *   porque lo que le falta lo absorbe el pasante, que también es arena.
 * - Un pasante negativo se devuelve negativo. Hay ensayos que pesan más
 *   retenido que muestra, y recortarlo a cero escondería lo que hay que
 *   corregir. Se señala en `problema`.
 * - Con una muestra inicial que no es positiva no hay porcentaje posible: sale
 *   `null` en todos, en vez de un infinito que se propaga.
 */
export function repartoDe(ensayo: Ensayo): Reparto {
  const inicial = ensayo.muestra_inicial_g;

  if (!(inicial > 0)) {
    return {
      porTamiz: TAMICES.map((t) => ({ abertura_mm: t.abertura_mm, porcentaje: null })),
      pasante: 0,
      piedra: 0,
      binder: 0,
      arena: 0,
      problema: "La muestra inicial tiene que ser mayor que cero.",
    };
  }

  const gramosPorAbertura = new Map(ensayo.retenidos.map((r) => [r.abertura_mm, r.retenido_g]));

  const porTamiz = TAMICES.map((t) => {
    const gramos = gramosPorAbertura.get(t.abertura_mm) ?? null;
    return {
      abertura_mm: t.abertura_mm,
      porcentaje: gramos === null ? null : (gramos / inicial) * 100,
    };
  });

  const baldes = { piedra: 0, binder: 0, arena: 0 };
  TAMICES.forEach((t, i) => {
    baldes[t.balde] += porTamiz[i].porcentaje ?? 0;
  });

  const pasante = 100 - (baldes.piedra + baldes.binder + baldes.arena);
  baldes.arena += pasante;

  let problema: string | undefined;
  if (porTamiz.every((p) => p.porcentaje === null)) {
    problema = "No se pesó ningún tamiz: todo lo que se ve como arena es el pasante.";
  } else if (pasante < 0) {
    problema = "Lo retenido pesa más que la muestra inicial.";
  }

  return { porTamiz, pasante, ...baldes, problema };
}
