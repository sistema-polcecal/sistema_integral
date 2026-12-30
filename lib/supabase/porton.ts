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
