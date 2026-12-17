/**
 * Lo que las rutas y la pantalla de alimentación leen de la base, y lo que las
 * rutas anotan después de intentar la planilla.
 *
 * **No importa `planilla/escribir.ts` y no escribe ninguna planilla**: eso vive en
 * `redibujar.ts`, que es el que el verificador de exportaciones tiene declarado
 * como puerta de escritura. Acá sólo se lee la base y se anota el resultado.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { traerTodo } from "@/lib/core/paginado";
import { TAMICES } from "./tamices";
import type { Ensayo, Molino, Retenido } from "./tipos";

/** El ensayo tal como sale de la base: lo de `Ensayo` y si quedó sin escribir en la planilla. */
export interface EnsayoDeLaBase extends Ensayo {
  sheets_pendiente: boolean;
}

/** Lo que una fila de `calidad_alimentacion_ensayos` trae del `select`. */
export interface FilaDeEnsayo {
  id: string;
  molino: string;
  fecha: string;
  muestra_inicial_g: unknown;
  observaciones: string | null;
  sheets_pendiente: boolean | null;
}

/** Lo que una fila de `calidad_alimentacion_retenidos` trae del `select`. */
export interface FilaDeRetenido {
  ensayo_id: string;
  abertura_mm: unknown;
  retenido_g: unknown;
}

/**
 * Tolerancia para reconocer una abertura. Las de `TAMICES` difieren entre sí en
 * centésimas como mínimo, así que 1e-6 no puede confundir un tamiz con otro y sí
 * absorbe el ruido de coma flotante que el viaje por `numeric` puede dejar.
 */
const TOLERANCIA_DE_ABERTURA = 1e-6;

/** Un `numeric` de Postgres puede llegar como número o como texto; `null` sigue siendo `null`. */
function numeroDeLaBase(valor: unknown, que: string, ensayo: string): number | null {
  if (valor === null || valor === undefined) return null;
  const n = typeof valor === "number" ? valor : Number(String(valor).trim());
  if (!Number.isFinite(n)) {
    throw new Error(`El ensayo ${ensayo} trae ${que} que no es un número: ${String(valor)}.`);
  }
  return n;
}

/**
 * Arma un `Ensayo` con lo que la base devolvió, **llevando cada abertura a la
 * constante de `TAMICES`**.
 *
 * Esto no es prolijidad. `abertura_mm` es `numeric` y `repartoDe` empareja por
 * igualdad exacta en un `Map`: si PostgREST la devuelve como `"0.841"` o como un
 * float que no es idéntico al literal, el reparto da **ceros sin ningún error**, y
 * ahí el laboratorio ve un ensayo que dice «no quedó nada en ningún tamiz». Acá se
 * normaliza una sola vez y todo lo que viene después recibe la constante.
 *
 * Una abertura que no es de ninguno de los doce tamices **tira** en vez de
 * descartarse: las rutas validan antes de insertar, así que una fila así sólo
 * puede venir de SQL a mano, y callarla dejaría un ensayo con un tamiz de menos
 * dando un reparto que no suma lo que tiene que sumar.
 *
 * Un tamiz sin fila queda en `null` —«no se pesó»— y nunca en cero. Salen siempre
 * los doce, en el orden de `TAMICES`.
 */
export function ensayoDeLaBase(fila: FilaDeEnsayo, retenidos: readonly FilaDeRetenido[]): EnsayoDeLaBase {
  const porAbertura = new Map<number, number | null>();

  for (const r of retenidos) {
    const n = numeroDeLaBase(r.abertura_mm, "una abertura", `${fila.molino} ${fila.fecha}`);
    const tamiz = TAMICES.find((t) => n !== null && Math.abs(t.abertura_mm - n) < TOLERANCIA_DE_ABERTURA);
    if (!tamiz) {
      throw new Error(
        `El ensayo ${fila.molino} ${fila.fecha} tiene un retenido con la abertura ${String(r.abertura_mm)} mm, ` +
          `que no es de ninguno de los doce tamices.`
      );
    }
    porAbertura.set(tamiz.abertura_mm, numeroDeLaBase(r.retenido_g, "un retenido", `${fila.molino} ${fila.fecha}`));
  }

  const completos: Retenido[] = TAMICES.map((t) => ({
    abertura_mm: t.abertura_mm,
    retenido_g: porAbertura.get(t.abertura_mm) ?? null,
  }));

  return {
    id: fila.id,
    molino: fila.molino as Molino,
    fecha: fila.fecha,
    muestra_inicial_g: numeroDeLaBase(fila.muestra_inicial_g, "la muestra inicial", `${fila.molino} ${fila.fecha}`) ?? 0,
    observaciones: fila.observaciones,
    retenidos: completos,
    sheets_pendiente: fila.sheets_pendiente === true,
  };
}

/** De a cuántos ensayos se piden los retenidos: más ids que eso arman una URL que PostgREST rechaza. */
const LOTE_DE_IDS = 200;

/**
 * Todos los ensayos, con sus retenidos, del más viejo al más nuevo dentro de cada
 * molino.
 *
 * **Dos consultas y no 2N**: los ensayos, y los retenidos de a lotes de 200 por
 * `ensayo_id`. Las dos paginan con `traerTodo()`, porque doce retenidos por
 * ensayo pasan las 1.000 filas de PostgREST con noventa ensayos y no avisa.
 * `calidad_alimentacion_retenidos` no tiene otra relación hacia `ensayos`, así
 * que no hay embed ambiguo que resolver.
 */
export async function traerEnsayos(
  supabase: SupabaseClient,
  molino?: Molino
): Promise<EnsayoDeLaBase[]> {
  const filas = await traerTodo<FilaDeEnsayo>((desde, hasta) => {
    const consulta = supabase
      .from("calidad_alimentacion_ensayos")
      .select("id, molino, fecha, muestra_inicial_g, observaciones, sheets_pendiente")
      .order("molino")
      .order("fecha")
      .order("id")
      .range(desde, hasta);
    return molino ? consulta.eq("molino", molino) : consulta;
  });

  const retenidosDe = new Map<string, FilaDeRetenido[]>();
  for (let i = 0; i < filas.length; i += LOTE_DE_IDS) {
    const ids = filas.slice(i, i + LOTE_DE_IDS).map((f) => f.id);
    const deEstaTanda = await traerTodo<FilaDeRetenido>((desde, hasta) =>
      supabase
        .from("calidad_alimentacion_retenidos")
        .select("ensayo_id, abertura_mm, retenido_g")
        .in("ensayo_id", ids)
        .order("ensayo_id")
        .order("abertura_mm")
        .range(desde, hasta)
    );
    for (const r of deEstaTanda) {
      const lista = retenidosDe.get(r.ensayo_id) ?? [];
      lista.push(r);
      retenidosDe.set(r.ensayo_id, lista);
    }
  }

  return filas.map((f) => ensayoDeLaBase(f, retenidosDe.get(f.id) ?? []));
}

/** `2026-07-08` → `08/07/2026`, que es como lo lee quien carga. */
export function fechaLegible(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

/**
 * Lo que una ruta le cuenta a la pantalla sobre la planilla. **El ensayo ya está
 * guardado en los tres casos**: una planilla que no se deja no voltea lo cargado.
 *
 *  - `ok`: la planilla quedó al día.
 *  - `reintentable: true`: no llegó y quedó anotado en `sheets_pendiente`; volver a
 *    intentar puede alcanzar.
 *  - `reintentable: false`: la negativa del freno. La planilla tiene ensayos que el
 *    sistema no, y reintentar no lo arregla nunca; lo destraba una persona.
 */
export type EstadoDeLaPlanilla =
  | { ok: true }
  | { ok: false; reintentable: true; error: string }
  | {
      ok: false;
      reintentable: false;
      error: string;
      fechasQueSobran: { molino: Molino; fecha: string }[];
    };

/** Lo que devuelve `redibujarLaPlanilla`, sin importarlo. */
type ResultadoDelEscritor =
  | { ok: true }
  | {
      ok: false;
      error: string;
      fechasQueSobran?: { molino: Molino; fecha: string }[];
    };

/**
 * A quién se le anota que la planilla quedó atrás.
 *
 * `sheets_pendiente` es una marca **por ensayo**, y la planilla es una sola: no hay
 * una fila «de la planilla» donde dejarla. Por eso cuando lo que la dejó desactualizada
 * es un ensayo que **ya no existe** —el borrado— o una lectura que no se pudo hacer,
 * no hay un ensayo propio al que marcar, y las dos formas de salir del paso son
 * marcar a los que quedan del molino o a todos. `"todos"` es el piso: si nadie
 * quedara del molino, o si ni se pudo leer cuáles son, la planilla sigue
 * desactualizada y tiene que haber una marca que lo diga. Marcar de más es barato —el
 * reintento las apaga todas juntas cuando sale bien—; no marcar nada deja a la
 * pantalla diciendo «al día» sobre una planilla que muestra un ensayo borrado.
 */
export type AMarcar = readonly string[] | "todos";

/**
 * Anota en `calidad_alimentacion_ensayos.sheets_pendiente` lo que pasó con la
 * planilla, y lo traduce a lo que ve la pantalla.
 *
 *  - Salió bien: **se apaga el pendiente de todos**, no sólo de este ensayo. El
 *    dibujo es completo —siempre lleva todos los ensayos— así que lo que otra
 *    corrida había dejado sin escribir también quedó escrito.
 *  - Falló por otra cosa (Google, credenciales, una pestaña calculando): se
 *    prende en `aMarcar`, y el texto sale **sin traducir**.
 *  - Lo negó el freno o un molino vaciado (vuelve con `fechasQueSobran`): **también
 *    se anota**, y contesta `reintentable: false`. `sheets_pendiente` quiere decir
 *    «el sistema y la planilla no coinciden en este ensayo», **sin dirección**: tras
 *    una carga la planilla no muestra algo que el sistema tiene, y tras un borrado
 *    sigue mostrando algo que el sistema ya no tiene —y ahí la marca cae en los
 *    ensayos que *quedan*, que están bien—. Por eso la pantalla no puede afirmar
 *    cuál de los dos fue. Antes no se anotaba —porque reintentar no la cura, y la destraba una
 *    persona—, y la consecuencia era un ensayo invisible para gerencia que tras
 *    recargar no dejaba ninguna huella; además el borrado que dejaba un molino
 *    vacío sí se anotaba, siendo igual de incurable. **La marca no promete que
 *    reintentar la apague**: lo que no se cura reintentando se dice en la pantalla,
 *    no se oculta no anotándolo.
 *
 * Si anotar mismo falla, o se pidió marcar y no hay ningún ensayo donde hacerlo, se
 * dice: un fallo que no se distingue de un éxito no es un registro. `aMarcar` vacío
 * es otra cosa —nada que marcar, porque el pendiente ya existe— y no dice nada.
 */
export async function anotarLaPlanilla(
  supabase: SupabaseClient,
  resultado: ResultadoDelEscritor,
  aMarcar: AMarcar
): Promise<EstadoDeLaPlanilla> {
  if (resultado.ok) {
    // Si esto falla la planilla igual quedó bien: lo único que sobra es una marca
    // de «pendiente» que el próximo reintento apaga.
    await supabase.from("calidad_alimentacion_ensayos").update({ sheets_pendiente: false }).eq("sheets_pendiente", true);
    return { ok: true };
  }

  // La única señal de una negativa es la lista de fechas: `redibujarLaPlanilla` no
  // lleva un flag aparte, y uno que nadie lea sería decoración.
  const frenado = (resultado.fechasQueSobran?.length ?? 0) > 0;
  let error = resultado.error;

  // Se anota **siempre**, también cuando lo negó el freno. La marca quiere decir «el
  // sistema y la planilla no coinciden en estos ensayos», sin dirección: tras una carga
  // es la planilla la que no muestra algo, y tras un borrado es la que sigue mostrando
  // algo que ya no existe —y ahí se marcan los que *quedan*, que están bien—.
  const todos = aMarcar === "todos";
  if (todos || aMarcar.length > 0) {
    const base = supabase.from("calidad_alimentacion_ensayos").update({ sheets_pendiente: true });
    const { data, error: alAnotar } = await (todos ? base.not("id", "is", null) : base.in("id", [...aMarcar])).select("id");
    if (alAnotar) {
      error += ` Además no se pudo anotar que quedó pendiente: ${alAnotar.message}`;
    } else if ((data ?? []).length === 0) {
      error +=
        ` Además no queda ningún ensayo en el sistema donde anotar que la planilla quedó ` +
        `desactualizada: hasta que se cargue uno, ninguna pantalla lo va a decir.`;
    }
  }
  // Con `aMarcar` vacío **no se marca nada y no se dice nada**, y es a propósito.
  // Hay dos hechos que se parecen y no son lo mismo:
  //  - «Nada que marcar»: quien llama pasó `[]` porque el pendiente ya existe. Es el
  //    reintento (`/planilla`): sólo hay botón de reintento si algún ensayo ya está
  //    pendiente, así que no hay marca nueva que escribir. No es un problema.
  //  - «Ningún lugar donde marcar»: el borrado que dejó el sistema sin un solo
  //    ensayo. Ése sí se le dice a alguien, y sale arriba, del `update` que
  //    devuelve cero filas, porque ahí quien llama pidió marcar y no se pudo.
  // Juntarlos pegaba esa frase al error de Google de un reintento común, y la
  // ruta de reintento existe justamente para mostrarlo sin traducir.

  if (frenado) {
    return {
      ok: false,
      reintentable: false,
      error,
      fechasQueSobran: resultado.fechasQueSobran ?? [],
    };
  }
  return { ok: false, reintentable: true, error };
}
