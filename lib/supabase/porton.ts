import { combineChunks, stringFromBase64URL } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Porton } from "@/lib/core/access";
import { ENCABEZADO_RUTA } from "@/lib/core/rutaDelPedido";

/**
 * Los encabezados del pedido con `x-sdg-ruta` puesto en la ruta de verdad. Se
 * arma desde `request.headers`, así que conviene llamarlo **después** de que
 * `setAll` escriba las cookies renovadas en `request.cookies`: si no, el pedido
 * sigue con la cookie vieja.
 */
export function encabezadosConRuta(request: NextRequest): Headers {
  const headers = new Headers(request.headers);
  const ruta = request.nextUrl.pathname;
  // Va re-codificada: `Headers.set` tira un TypeError con un carácter de más de
  // U+00FF o de control, así que `/%E2%82%AC` o `/%0A` decodificados tiraban
  // `updateSession` con un 500 para todos, también en las rutas públicas. Las
  // rutas del catálogo son ASCII, así que `encodeURI` no las cambia. Si no se
  // pudo decodificar, la cruda ya es ASCII y se deja tal cual (re-codificarla
  // convertiría cada `%` en `%25`).
  const normalizada = rutaNormalizada(ruta);
  headers.set(ENCABEZADO_RUTA, normalizada === null ? ruta : encodeURI(normalizada));
  return headers;
}

/**
 * La ruta con la que decide el portón: decodificada y con las barras repetidas
 * juntadas. `nextUrl.pathname` conserva el percent-encoding, así que
 * `/%69nventario/movimientos` no se reconocía como Inventario y el portón no
 * corría, mientras Next sí la resolvía a la pantalla. `null` si el encoding está
 * roto: quien llama tiene que cerrar, no dejar pasar.
 */
export function rutaNormalizada(pathname: string): string | null {
  let ruta: string;
  try {
    ruta = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  return ruta.replace(/\/{2,}/g, "/");
}

/**
 * Lo que contesta el proxy según la decisión del portón: nada si pasa, un
 * redirect a la misma origin para una página, un 403 para una API.
 */
export function respuestaDelPorton(request: NextRequest, porton: Porton): NextResponse | null {
  if (porton.tipo === "pasa") return null;
  if (porton.tipo === "redirigir") return NextResponse.redirect(new URL(porton.a, request.url));
  return NextResponse.json({ error: "Sin acceso a esta sección" }, { status: 403 });
}

/**
 * De quién **dice ser** un access token: su `sub`, leído SIN verificar la firma.
 *
 * Sirve para una sola cosa: saber a quién pedirle el permiso **mientras** la
 * sesión se verifica, en vez de después. No es una identidad y no se decide
 * nada con él: lo que se lee con este id se usa sólo si `getUser()` devuelve el
 * mismo (`sirveLoAdelantado`). `null` ante cualquier cosa que no sea un token
 * de tres tramos con un `sub` de texto — ahí simplemente no se adelanta nada.
 *
 * Se lee el token y no `session.user.id` porque en el servidor auth-js envuelve
 * ese objeto en un proxy que avisa por consola cada vez que se lo toca.
 */
export function sujetoSinVerificar(accessToken: string | null | undefined): string | null {
  if (!accessToken) return null;
  const tramos = accessToken.split(".");
  if (tramos.length !== 3) return null;
  try {
    const base64 = tramos[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
    const cuerpo: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const sub = (cuerpo as { sub?: unknown } | null)?.sub;
    return typeof sub === "string" && sub !== "" ? sub : null;
  } catch {
    return null;
  }
}

/**
 * ¿Se puede usar el permiso que se leyó por adelantado?
 *
 * Sólo si la sesión **verificada** es de la misma persona para la que se leyó,
 * y la lectura no falló. Si falla cualquiera de las dos, quien llama vuelve a
 * leer con el id verificado, que es exactamente lo que el portón hacía antes de
 * adelantar nada: el camino viejo queda de respaldo y no se pierde ningún caso.
 */
export function sirveLoAdelantado<T extends { error: unknown }>(
  idPrevisto: string | null,
  idVerificado: string,
  lectura: T | null
): lectura is T {
  return lectura !== null && !lectura.error && idPrevisto !== null && idPrevisto === idVerificado;
}

/**
 * ¿Es la cookie donde Supabase guarda la sesión? `sb-<proyecto>-auth-token`, o
 * uno de sus trozos (`.0`, `.1`…) cuando no entra en una sola. El verificador
 * del canje de código (`…-auth-token-code-verifier`) queda afuera a propósito:
 * es de otro flujo y borrarlo rompe el enlace de un correo a mitad de camino.
 */
export function esCookieDeSesion(nombre: string): boolean {
  return /^sb-[^.]+-auth-token(\.\d+)?$/.test(nombre);
}

/**
 * Los nombres de las cookies de sesión que la librería **no puede leer**.
 *
 * Una cookie de sesión con bytes rotos no devuelve «no hay sesión»: hace que
 * `getSession()` y `getUser()` **tiren**. En el portón eso era un 500 en todas
 * las rutas, `/login` incluida, así que quien la tuviera no podía ni volver a
 * entrar: la única salida era borrar las cookies del navegador a mano. Medido
 * el 30/12/2026 probando el portón con una cookie adulterada.
 *
 * Se decide con las funciones de `@supabase/ssr` —las mismas con que ella junta
 * los trozos y decodifica— y no con una copia: lo que acá se pregunta es si
 * **ella** puede leerla. Una cookie que la librería lee bien no aparece nunca
 * en esta lista, aunque la sesión de adentro esté vencida o sea inválida: eso
 * lo resuelve `getUser()`, y ahí no hay nada que borrar.
 */
export async function cookiesDeSesionIlegibles(
  cookies: { name: string; value: string }[]
): Promise<string[]> {
  const deSesion = cookies.filter((c) => esCookieDeSesion(c.name));
  const valores = new Map(deSesion.map((c) => [c.name, c.value]));
  const raices = [...new Set(deSesion.map((c) => c.name.replace(/\.\d+$/, "")))];

  const ilegibles: string[] = [];
  for (const raiz of raices) {
    const entera = await combineChunks(raiz, (nombre) => valores.get(nombre));
    // Sin el prefijo la librería no decodifica nada, así que no es ésta la que tira.
    if (!entera?.startsWith("base64-")) continue;
    try {
      stringFromBase64URL(entera.slice("base64-".length));
    } catch {
      ilegibles.push(...deSesion.filter((c) => c.name === raiz || c.name.startsWith(raiz + ".")).map((c) => c.name));
    }
  }
  return ilegibles;
}

/**
 * Hace una lectura y, si falla, la hace **una vez más**.
 *
 * Existe por el portón: si no puede leer el permiso tiene que cerrar —una
 * página vuelve al inicio, una API contesta 503—, y eso está bien cuando la
 * base no anda, pero es demasiado para un fallo suelto. Medido en producción
 * del 16/12 al 30/12/2026: de 20.262 lecturas de `usuario_modulos` fallaron
 * **dos**, las dos desde el portón, las dos con un 401 (22/12 y 23/12), y
 * ninguna con un 5xx; `getUser()` no falló ninguna de 33.014. O sea que el caso
 * real no es «la base se cayó» sino «un pedido salió mal», y a esas dos
 * personas se las sacó de la pantalla en la que estaban sin decirles por qué.
 * **Por qué contesta 401 una lectura que sale milisegundos después de que
 * `getUser()` verificó la sesión no se sabe**: no quedó registro. Por eso
 * `alFallar` — para que la próxima vez sí quede.
 *
 * Reintentar no afloja nada: el segundo intento es la misma consulta, con la
 * misma sesión y bajo RLS, y lo que se decide se decide con lo que ella
 * devuelva. Si también falla se devuelve ese error y quien llama cierra, igual
 * que antes. Es uno solo y sin espera: el portón corre delante de cada pantalla,
 * y una base caída de verdad no tiene que costar más que una ida y vuelta extra.
 *
 * «Falla» es que la respuesta traiga `error` o que la lectura tire. Que no haya
 * fila **no** es un fallo y no se reintenta. Si tira en el segundo intento, la
 * excepción sigue de largo, como hubiera seguido sin esta función.
 */
export async function leerConReintento<T extends { error: unknown }>(
  leer: () => PromiseLike<T>,
  alFallar?: (error: unknown, intento: number) => void
): Promise<T> {
  try {
    const primera = await leer();
    if (!primera.error) return primera;
    alFallar?.(primera.error, 1);
  } catch (e) {
    alFallar?.(e, 1);
  }
  const segunda = await leer();
  if (segunda.error) alFallar?.(segunda.error, 2);
  return segunda;
}

/**
 * Un fallo, en un renglón para el registro del servidor: el código y el mensaje.
 *
 * Arma el texto **campo por campo** en vez de volcar el objeto: un error de
 * `fetch` o de la librería puede traer adentro el pedido con sus encabezados, y
 * ahí viaja el token de la sesión. Lo que no es ni `code` ni `message` no sale.
 */
export function resumenDelFallo(error: unknown): string {
  const cortar = (texto: string) => (texto.length > 300 ? texto.slice(0, 299) + "…" : texto);
  if (typeof error === "string") return cortar(error);
  if (typeof error !== "object" || error === null) return "sin detalle";

  const { code, name, message } = error as { code?: unknown; name?: unknown; message?: unknown };
  const mensaje = typeof message === "string" ? message : "";
  // El rótulo es el código de PostgREST si lo hay; si no, la clase de la excepción.
  const rotulo =
    typeof code === "string" && code !== ""
      ? code
      : error instanceof Error && typeof name === "string"
        ? name
        : "";
  const texto = [rotulo, mensaje].filter(Boolean).join(": ");
  return texto ? cortar(texto) : "sin detalle";
}
