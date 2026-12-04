import type { SupabaseClient } from "@supabase/supabase-js";
import { traerTodo } from "@/lib/core/paginado";
import { casillasActivas } from "./canales";

/**
 * La tabla de usuarios activos cuya casilla no es un buzón del Workspace, y el
 * cuarto paso del cron de la Agenda que la mantiene al día.
 *
 * POR QUÉ ESTO VIVE AFUERA DE LAS TRES FASES
 *
 * Por tres motivos, y el primero es el que lo obliga:
 *
 * 1. **El camino de arreglo que indica el cartel no pasa por ninguna fase.**
 *    Apenas se desactiva al usuario malo, su casilla sale de
 *    `casillasActivas()`, los otros diecisiete tienen canal vivo y
 *    `ponerAlDiaLosCanales` se va por su `if (hoy.length === 0) return r;` sin
 *    tocar nada. Adentro de la fase, **la fila no se borraría nunca** y el
 *    aviso seguiría nombrando a alguien ya arreglado hasta que a algún canal
 *    ajeno le tocara renovarse, días después. Acá el borrado por «ya no está
 *    activo» sólo necesita `casillasActivas`.
 * 2. **Son tres fases y una sola tabla.** Con la reconciliación adentro de cada
 *    una, `canales` borraría lo que `barrido` acaba de escribir.
 * 3. Y así el `return` temprano no se toca: sigue siendo la optimización
 *    correcta de esa función.
 *
 * LO QUE NINGUNA FASE ALCANZÓ NO SE BORRA
 *
 * Si las tres se cortan por presupuesto de tiempo antes de llegar a esa
 * casilla, no está ni en `sinBuzon` ni en `conBuzon`, así que su fila queda con
 * el `visto_el` viejo en vez de desaparecer. Olvidar un problema conocido
 * porque no alcanzó el tiempo es la falla cara, y es la misma razón por la que
 * el borrado mira `conBuzon` y no «no apareció en `sinBuzon`».
 */

/** Una casilla se compara en minúscula y sin espacios, igual que en `canales.ts`. */
const comoCasilla = (texto: string) => texto.trim().toLowerCase();

export interface LoQueVieronLasFases {
  /** La unión de los tres `sinBuzon`. */
  sinBuzon: string[];
  /** La unión de los tres `conBuzon`. */
  conBuzon: string[];
}

export interface EntradaDeLaTabla extends LoQueVieronLasFases {
  /** El padrón: `casillasActivas()`. Las fases hablan de casillas y la tabla de usuarios. */
  activas: { id: string; email: string }[];
  /** Lo que la tabla tiene hoy. */
  guardadas: { usuario_id: string; casilla: string }[];
}

/**
 * Qué filas quedan. Pura: la escritura es su consecuencia y no al revés, que
 * es lo que deja probar las reglas de arriba sin una base.
 *
 * Una casilla que **alguna** fase dio por mala queda marcada aunque otra la
 * haya dado por buena: pasa de verdad —`canales` abre el canal bien y segundos
 * después el barrido se come un error de otra cosa— y ante la duda la fila se
 * conserva, que es la dirección segura.
 */
export function laTablaQueQueda(entrada: EntradaDeLaTabla): {
  upsert: { usuario_id: string; casilla: string }[];
  borrar: string[];
} {
  const malas = new Set(entrada.sinBuzon.map(comoCasilla));
  const buenas = new Set(entrada.conBuzon.map(comoCasilla));
  const activaDe = new Map(entrada.activas.map((u) => [u.id, comoCasilla(u.email)]));

  const upsert = entrada.activas
    .filter((u) => malas.has(comoCasilla(u.email)))
    .map((u) => ({ usuario_id: u.id, casilla: comoCasilla(u.email) }));

  const borrar = entrada.guardadas
    .filter((g) => {
      const suya = activaDe.get(g.usuario_id);
      // Ya no está activo (o lo borraron del padrón): la fila no tiene de qué hablar.
      if (suya === undefined) return true;
      // Volvió a andar, y nadie la dio por mala en esta misma corrida.
      return buenas.has(suya) && !malas.has(suya);
    })
    .map((g) => g.usuario_id);

  return { upsert, borrar };
}

/**
 * La unión de lo que vieron las tres fases.
 *
 * Las tres hacen falta, y el caso que lo obliga es el del que se va: su canal
 * vence recién en seis días, así que `ponerAlDiaLosCanales` ni le pregunta a
 * Google, pero sus eventos futuros siguen ahí y el barrido sí los mira.
 *
 * **Una fase que tiró entera aporta baldes vacíos**, que es lo mismo que «no
 * alcanzó a mirar»: no agrega ni borra nada.
 */
export function loQueVieronLasTresFases(
  canales: LoQueVieronLasFases,
  barrido: LoQueVieronLasFases,
  pendientes: LoQueVieronLasFases
): LoQueVieronLasFases {
  const unir = (cual: keyof LoQueVieronLasFases) => [
    ...new Set([...canales[cual], ...barrido[cual], ...pendientes[cual]].map(comoCasilla)),
  ];
  return { sinBuzon: unir("sinBuzon"), conBuzon: unir("conBuzon") };
}

/**
 * Las casillas sin buzón, por usuario, para la pantalla del padrón.
 *
 * **`comprobado: false` no es lo mismo que cero**, y ésa es toda la función.
 * Entre el push y la migración `20261204090526` —que la corre una persona— la
 * tabla no existe, la lectura falla y `/administracion/usuarios` tiene que
 * seguir andando **diciendo que no pudo comprobarlo**. Devolver un `{}` mudo
 * ahí sería afirmar que no hay ninguna, que es justo la clase de silencio que
 * este trabajo entero viene a sacar.
 *
 * Es una consulta aparte y **no un embed**: `usuarios` ya tiene más de un
 * camino a varias tablas, y un embed ambiguo contesta 300 PGRST201 que ningún
 * test local ve —lo resuelve PostgREST del otro lado del cable—.
 */
export async function leerLasCasillasSinBuzon(
  supabase: SupabaseClient
): Promise<{ porUsuario: Record<string, string>; comprobado: boolean }> {
  const { data, error } = await supabase
    .from("agenda_casillas_sin_buzon")
    .select("usuario_id, casilla");
  if (error || !data) return { porUsuario: {}, comprobado: false };

  const porUsuario: Record<string, string> = {};
  for (const f of data as { usuario_id: string; casilla: string }[]) {
    porUsuario[f.usuario_id] = f.casilla;
  }
  return { porUsuario, comprobado: true };
}

/** Los ids que entran en un `.in()` de PostgREST sin que la URL explote. */
const POR_LOTE = 200;

/**
 * Lee el padrón y la tabla, decide con `laTablaQueQueda` y escribe. Devuelve
 * cuántas filas quedaron y, si algo falló, **lo que dijo Postgres sin
 * traducir**: ese texto va a `sincronizaciones` y es lo único que distingue
 * «la migración todavía no corrió» (`42P01`) de cualquier otra cosa.
 *
 * `detalle` es un solo texto para todas las filas y no uno por casilla, y eso
 * es correcto por construcción: una casilla llega acá **porque**
 * `esCasillaQueNoExiste` reconoció su error, o sea porque Google contestó esa
 * firma exacta. Guardar la frase de cada fase agregaría de qué paso vino, no
 * qué dijo Google.
 */
export async function reconciliarCasillasSinBuzon(
  supabase: SupabaseClient,
  vieron: LoQueVieronLasFases,
  detalle: string
): Promise<{ sinBuzon: number; error: string | null }> {
  let activas: { id: string; email: string }[];
  let guardadas: { usuario_id: string; casilla: string }[];
  try {
    activas = await casillasActivas(supabase);
    guardadas = await traerTodo<{ usuario_id: string; casilla: string }>((desde, hasta) =>
      supabase
        .from("agenda_casillas_sin_buzon")
        .select("usuario_id, casilla")
        .order("usuario_id")
        .range(desde, hasta)
    );
  } catch (e) {
    return { sinBuzon: 0, error: e instanceof Error ? e.message : String(e) };
  }

  const { upsert, borrar } = laTablaQueQueda({ ...vieron, activas, guardadas });
  const ahora = new Date().toISOString();
  const problemas: string[] = [];

  // De a una y no en lote: el doble de upsert de PostgREST con `onConflict`
  // acepta un arreglo, pero acá nunca son muchas —el portón sistémico garantiza
  // que sean menos que el padrón— y una que falle no se lleva a las otras.
  for (const fila of upsert) {
    // `detectado_el` NO se escribe: en el insert lo pone el default y en el
    // update quedarse afuera es lo que lo conserva. Es lo que dice hace cuánto
    // que esto viene pasando.
    const { error } = await supabase
      .from("agenda_casillas_sin_buzon")
      .upsert({ usuario_id: fila.usuario_id, casilla: fila.casilla, visto_el: ahora, detalle }, { onConflict: "usuario_id" });
    if (error) problemas.push(`no se pudo anotar ${fila.casilla}: ${error.message}`);
  }

  for (let i = 0; i < borrar.length; i += POR_LOTE) {
    const { error } = await supabase
      .from("agenda_casillas_sin_buzon")
      .delete()
      .in("usuario_id", borrar.slice(i, i + POR_LOTE));
    if (error) problemas.push(`no se pudieron borrar ${borrar.length} filas resueltas: ${error.message}`);
  }

  // Cuántas filas quedan: las que había, menos las borradas, más las que el
  // upsert agregó de nuevas. Es el número que va a `filas` de
  // `sincronizaciones` y el que cuenta el aviso.
  const quedan = new Set(guardadas.map((g) => g.usuario_id));
  for (const u of upsert) quedan.add(u.usuario_id);
  for (const id of borrar) quedan.delete(id);

  return { sinBuzon: quedan.size, error: problemas.length > 0 ? problemas.join(" · ") : null };
}
