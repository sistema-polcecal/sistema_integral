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
