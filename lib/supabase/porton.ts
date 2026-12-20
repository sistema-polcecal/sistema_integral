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
  headers.set(ENCABEZADO_RUTA, rutaNormalizada(ruta) ?? ruta);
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
