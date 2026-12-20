import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { normalizarUrlSupabase, claveAnonima } from "./url";
import { encabezadosConRuta, respuestaDelPorton, rutaNormalizada } from "./porton";
import { decidirPorton, moduloDeRuta } from "@/lib/core/access";
import type { Rol, UsuarioModulo } from "@/lib/core/types";

export async function updateSession(request: NextRequest) {
  // Los encabezados que siguen hacia la app llevan `x-sdg-ruta` (la leen las
  // guardas con `rutaDelPedido()`), pisado siempre con la ruta de verdad.
  let supabaseResponse = NextResponse.next({ request: { headers: encabezadosConRuta(request) } });

  const supabase = createServerClient(
    normalizarUrlSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL),
    claveAnonima(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          // Se rearman después de escribir las cookies: así viaja la renovada.
          supabaseResponse = NextResponse.next({ request: { headers: encabezadosConRuta(request) } });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // Endpoints que llama una máquina, no una persona: no hay cookie de sesión,
  // y cada uno valida su propio secreto (CRON_SECRET / SHEETS_WEBHOOK_SECRET /
  // FACTURACION_CORREO_SECRET / el token del canal de Google). Sin esta excepción, el middleware les devuelve
  // un 307 al login y el cron de Vercel y los Apps Script nunca llegan a
  // ejecutarse.
  //
  // **Agregar el endpoint acá es parte de escribir el webhook, no un detalle
  // posterior.** El del correo se olvidó y no lo atrapó ni `tsc` ni los tests:
  // apareció recién al mandarle un POST de verdad, que contestó con el HTML
  // del login. Del lado de Gmail eso habría sido un 307 silencioso y la
  // bandeja vacía para siempre.
  //
  // Se listan uno por uno a propósito. Dejar pasar todo /api abriría las ~54
  // rutas que no validan sesión por su cuenta y confían en este redirect: hoy
  // ninguna usa el cliente admin, así que RLS las cubriría, pero es una red de
  // seguridad que no conviene sacar de un plumazo.
  const esEndpointDeMaquina =
    path.startsWith("/api/cron/") ||
    path === "/api/compras/sheets/webhook" ||
    path === "/api/mantenimiento/sheets/webhook" ||
    path === "/api/facturacion/correo/webhook" ||
    // Google Calendar avisa acá cuando alguien toca un evento. Valida su propio
    // secreto: el X-Goog-Channel-Token de `agenda_canales`.
    path === "/api/agenda/google";

  const isPublicPath =
    path === "/login" ||
    path === "/forgot-password" ||
    path.startsWith("/reset-password") ||
    path.startsWith("/auth") ||
    esEndpointDeMaquina;

  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // El portón de las secciones: un permiso limitado a algunas secciones de un
  // módulo no sale de ellas. Es la única defensa de las pantallas que no tienen
  // guarda propia, así que un error de la base al leer el permiso **no abre**:
  // una página vuelve al inicio y una API contesta 503. Que no haya grant (sin
  // error) sí pasa: ahí deciden las otras guardas.
  //
  // Se decide sobre la ruta normalizada (decodificada, sin barras repetidas) y
  // no sobre `path`: `/%69nventario/movimientos` no se reconocía como módulo y
  // salteaba el portón. Una ruta que no se puede decodificar también cierra.
  // `x-sdg-ruta` lleva `encodeURI(normalizada)`: igual a la ruta decidida para
  // las rutas ASCII y re-codificada para las demás, así que `rutaDelPedido()`
  // devuelve esa forma y no la decodificada.
  const ruta = rutaNormalizada(path);
  const fallo = () =>
    conCookies(
      path.startsWith("/api/") || ruta?.startsWith("/api/")
        ? NextResponse.json({ error: "No se pudo comprobar el permiso" }, { status: 503 })
        : NextResponse.redirect(new URL("/", request.url)),
      supabaseResponse
    );
  if (user && !isPublicPath && ruta === null) return fallo();

  const modulo = ruta === null ? null : moduloDeRuta(ruta);
  if (user && ruta !== null && modulo && !isPublicPath) {

    const { data: grant, error } = await supabase
      .from("usuario_modulos")
      .select("modulo, nivel, secciones")
      .eq("usuario_id", user.id)
      .eq("modulo", modulo)
      .maybeSingle();
    if (error) return fallo();

    let rol: Rol | null = null;
    if (grant?.secciones?.length) {
      const { data: u, error: errorRol } = await supabase
        .from("usuarios")
        .select("rol")
        .eq("id", user.id)
        .maybeSingle();
      if (errorRol) return fallo();
      rol = (u?.rol as Rol | undefined) ?? null;
    }

    const respuesta = respuestaDelPorton(
      request,
      decidirPorton(rol, (grant as UsuarioModulo | null) ?? null, ruta)
    );
    if (respuesta) return conCookies(respuesta, supabaseResponse);
  }

  return supabaseResponse;
}

/**
 * Copia a `destino` las cookies que `setAll` dejó en la respuesta de Supabase:
 * si el portón contesta otra cosa y no las lleva, la sesión renovada se pierde.
 */
function conCookies(destino: NextResponse, origen: NextResponse): NextResponse {
  origen.cookies.getAll().forEach((c) => destino.cookies.set(c));
  return destino;
}
