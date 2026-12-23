import { headers } from "next/headers";

/**
 * El encabezado donde el proxy deja la ruta del pedido (`request.nextUrl.pathname`,
 * sin query). Lo pisa siempre, así que un valor que mande el cliente no llega.
 */
export const ENCABEZADO_RUTA = "x-sdg-ruta";

/**
 * La ruta del pedido en curso, tal como la dejó el proxy. `undefined` si no hay
 * encabezado o si se llama fuera de un pedido (`headers()` tira, p. ej. en un
 * script o en un test).
 */
export async function rutaDelPedido(): Promise<string | undefined> {
  try {
    const h = await headers();
    return h.get(ENCABEZADO_RUTA) ?? undefined;
  } catch {
    return undefined;
  }
}
