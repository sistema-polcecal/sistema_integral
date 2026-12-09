/**
 * La puerta de las rutas a la planilla de alimentación: lee lo que hay en la base
 * y decide **cuándo se levanta el freno**.
 *
 * Existe para que esa decisión viva en un solo lugar. `redibujarLaPlanilla` se
 * niega a borrar fechas que la planilla tiene y el sistema no, y lo que lo
 * destraba —lo único que lo destraba hoy— es **`puedenSacarse`**, la lista
 * angosta de las fechas que esta misma operación acaba de sacar del sistema.
 * `confirmarEncogimiento` también lo levantaría, pero **no lo pasa nadie en
 * producción**: lo dice su propio docstring en `escribir.ts`, y este archivo lo
 * nombraba como si fuera el camino, que es lo que haría buscarlo a quien venga a
 * destrabar algo. Tres rutas necesitan hablarle —cargar, corregir y borrar— y una
 * cuarta, el reintento, **nunca** puede levantarlo; si cada una decidiera por su
 * cuenta, una de las cuatro tarde o temprano pasaría la fecha de más.
 *
 * Quien llama anota el resultado en `sheets_pendiente` (`anotarLaPlanilla`): acá
 * no se anota nada, que es lo que hace de esto un `delega` y no un `cola`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
// Con el alias `@/` y no con `./planilla/escribir`, **a propósito**: el verificador
// de exportaciones sólo resuelve imports absolutos, y con la ruta relativa esta
// puerta de escritura le quedaba invisible —corrió limpio sobre un archivo que
// escribe una planilla de producción sin estar declarado—.
import { redibujarLaPlanilla, type ResultadoDeLaRedibujada } from "@/lib/calidad/alimentacion/planilla/escribir";
import { traerEnsayos, type EnsayoDeLaBase } from "@/lib/calidad/alimentacion/consultas";
import type { Molino } from "@/lib/calidad/alimentacion/tipos";

export interface FechaDeUnMolino {
  molino: Molino;
  fecha: string;
}

/**
 * Redibuja la planilla con los ensayos que tiene el sistema.
 *
 * `sacadas` son las fechas que **esta operación** hizo desaparecer del sistema —el
 * ensayo que se borró, o la fecha vieja de uno que se corrigió—. Sólo esas se le
 * dejan borrar al freno (`puedenSacarse`): es lo que la persona acaba de pedir. Si
 * además hay una fecha que **nadie cargó en el sistema**, el freno se respeta y no
 * se escribe nada: confirmar a ciegas borraría un ensayo que existe sólo en la
 * planilla, que es exactamente lo que el freno cuida.
 *
 * Sin `sacadas` —cargar un ensayo, el reintento— **nunca se confirma nada**.
 *
 * **Lo que `sacadas` no mueve: el diagnóstico de si un bloque quedaría sin fechas.**
 * Ése se calcula sin mirar esta lista, justamente para que **el consejo** no dependa
 * de qué ruta llamó: el borrado pasa la fecha que acaba de sacar y el reintento no
 * pasa nada, y mientras eso decidía qué se recomendaba, la misma planilla contestaba
 * el aviso bueno al borrar y el consejo contrario al reintentar.
 *
 * **Lo que `sacadas` sí mueve, y es la otra mitad: si se escribe o no.** Son dos
 * preguntas distintas y confundirlas costó una operación entera —corregir la fecha
 * del único ensayo de un molino se negaba con una negativa sin reintento, dejando
 * los dos bloques congelados—. Lo que frena de verdad es que a un molino no le quede
 * **ningún** ensayo en el sistema, y eso no depende de esta lista.
 *
 * Devuelve también los ensayos leídos, para que la ruta sepa a cuáles marcar si la
 * planilla no se deja. `null` si no se pudieron leer, y entonces no se escribió
 * nada.
 */
export async function redibujarConLoQueHay(
  supabase: SupabaseClient,
  sacadas: readonly FechaDeUnMolino[] = []
): Promise<{ resultado: ResultadoDeLaRedibujada; ensayos: EnsayoDeLaBase[] | null }> {
  let ensayos: EnsayoDeLaBase[];
  try {
    ensayos = await traerEnsayos(supabase);
  } catch (e) {
    return {
      ensayos: null,
      resultado: {
        ok: false,
        error: `No se pudieron leer los ensayos para redibujar la planilla, así que no se escribió nada. ${
          e instanceof Error ? e.message : String(e)
        }`,
      },
    };
  }

  // Una sola lectura de la planilla: lo que se puede sacar viaja adentro del mismo
  // pedido, así que no hay una segunda pasada donde una fecha tipeada a mano en el
  // medio se confirme por arrastre.
  return { resultado: await redibujarLaPlanilla(ensayos, { puedenSacarse: sacadas }), ensayos };
}
