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
