/**
 * Leer la respuesta de una ruta sin que el botón quede colgado.
 *
 * **El problema, que se encontró en el navegador y no en un test.** Los
 * handlers de este módulo —y, medido el 24/12/2026, los de otros 157 archivos
 * de `app/`— hacían `const datos = await r.json()` suelto y recién después
 * miraban `r.ok`. Eso funciona siempre que la ruta conteste JSON. No lo hace
 * en el caso más común de todos: **con la sesión vencida el proxy redirige al
 * login, `fetch` sigue el redirect, y la respuesta llega `ok`, 200 y HTML**.
 * Ahí `r.json()` tira `SyntaxError: Unexpected token '<'`, la promesa queda
 * rechazada sin que nadie la agarre, y como el `setGuardando(false)` estaba
 * después del `await` **no corre nunca**: el botón se queda en «Guardando…»,
 * deshabilitado, sin mensaje. Para quien lo usa, el sistema se colgó.
 *
 * Es la misma familia que los dos hallazgos de la revisión —un fallo que no se
 * distingue de que no pasara nada—, por el tercer lado.
 *
 * **Por qué el mensaje separa los dos casos.** «Se cerró la sesión» se
 * arregla recargando y «el servidor contestó 502» no, así que decir lo mismo
 * en los dos haría que la mitad de las veces la persona haga lo que no sirve.
 * Un cuerpo que no es JSON **con la respuesta en ok** es la página de login:
 * ninguna ruta de este sistema contesta 200 con algo que no sea JSON.
 *
 * Esto vive en el módulo de no conformidades a propósito y no en `lib/core/`:
 * arreglar los 157 llamadores es un trabajo aparte, y meter el ayudante en el
 * núcleo antes de que alguien lo adopte sería dejar en el núcleo una función
 * que usa un solo archivo. Es el candidato a promover cuando ese trabajo se
 * haga.
 */

/** Lo poco que la función necesita de un `Response`, para poder probarla. */
type RespuestaLeible = {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
};

/**
 * El caso de error lleva `datos` cuando el cuerpo sí era JSON, porque hay
 * rutas que mandan más que un `error`: las que validan con `validar()`
 * devuelven `problemas`, la lista entera de lo que está mal, y quedarse sólo
 * con el primero sería tirar justamente lo que esa decisión del repo compró.
 * Es `undefined` cuando el cuerpo no se pudo leer.
 */
export type Leida =
  | { ok: true; datos: Record<string, unknown> }
  | { ok: false; error: string; datos?: Record<string, unknown> };

export async function leerLaRespuesta(
  r: RespuestaLeible,
  deReserva = "No se pudo completar la acción"
): Promise<Leida> {
  let cuerpo: unknown;
  try {
    cuerpo = await r.json();
  } catch {
    return {
      ok: false,
      error: r.ok
        ? "Se cerró la sesión. Recargá la página y volvé a entrar."
        : `El servidor contestó ${r.status} y no se pudo leer la respuesta.`,
    };
  }

  const datos = (cuerpo ?? {}) as Record<string, unknown>;
  if (!r.ok) {
    const suyo = datos.error;
    return { ok: false, error: typeof suyo === "string" && suyo ? suyo : deReserva, datos };
  }
  return { ok: true, datos };
}
