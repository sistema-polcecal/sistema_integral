import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { normalizarUrlSupabase, claveAnonima } from "./url";
import {
  cookiesDeSesionIlegibles,
  encabezadosConRuta,
  leerConReintento,
  respuestaDelPorton,
  resumenDelFallo,
  rutaNormalizada,
  sirveLoAdelantado,
  sujetoSinVerificar,
} from "./porton";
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

  // La ruta se resuelve antes de mirar la sesión: depende sólo del pedido, y
  // hace falta saber el módulo para poder adelantar la lectura del permiso.
  //
  // Se decide sobre la ruta normalizada (decodificada, sin barras repetidas) y
  // no sobre `path`: `/%69nventario/movimientos` no se reconocía como módulo y
  // salteaba el portón. Una ruta que no se puede decodificar también cierra.
  // `x-sdg-ruta` lleva `encodeURI(normalizada)`: igual a la ruta decidida para
  // las rutas ASCII y re-codificada para las demás, así que `rutaDelPedido()`
  // devuelve esa forma y no la decodificada.
  const ruta = rutaNormalizada(path);
  const modulo = ruta === null ? null : moduloDeRuta(ruta);

  // LA SESIÓN Y EL PERMISO SE PIDEN A LA VEZ. Eran dos idas y vueltas en fila
  // —primero `getUser()`, y recién con su id el permiso del módulo— y este
  // código corre lejos de la base: medido en producción del 23/12 al
  // 30/12/2026, 175 ms de mediana la primera y 171 la segunda (457 y 448 en el
  // p90), antes de que la pantalla o la API empezaran a trabajar. La segunda no
  // necesita esperar a la primera: sólo necesita saber de quién es el permiso,
  // y eso lo dice el token de la cookie.
  //
  // Lo que hace que esto no sea un agujero: ese id sale de un token **sin
  // verificar**, así que lo leído por adelantado se usa únicamente si
  // `getUser()` —que sí verifica contra el servidor de auth— devuelve el mismo
  // id. Si no coincide, o si la lectura adelantada falló, se lee de nuevo con el
  // id verificado, que es el camino de siempre. La consulta adelantada viaja
  // con el token de quien la pide y bajo RLS, igual que la de antes: adelantarla
  // no le muestra a nadie nada que no pudiera pedir por su cuenta.
  //
  // `getSession()` no sale a la red salvo que el token esté vencido, y en ese
  // caso lo renueva — que es lo mismo que `getUser()` hacía por dentro.
  let idPrevisto: string | null = null;
  let adelantado: Promise<LecturaDelPermiso> | null = null;
  let user: User | null = null;
  try {
    if (ruta !== null && modulo && !isPublicPath) {
      const { data } = await supabase.auth.getSession();
      idPrevisto = sujetoSinVerificar(data.session?.access_token);
      if (idPrevisto) {
        // Llamarla ya dispara el pedido; no se la espera acá, sino después de
        // `getUser()`. El `.then()` está para que nunca rechace: si tira queda
        // como una lectura con error —que es lo que es, y así se puede decir
        // cuál—, y una promesa que nadie llega a esperar no deja un rechazo suelto.
        adelantado = leerElPermiso(supabase, idPrevisto, modulo).then(
          (r) => r,
          (e: unknown) => ({ data: null, error: e ?? "la lectura tiró sin decir por qué" })
        );
      }
    }
    user = (await supabase.auth.getUser()).data.user;
  } catch (e) {
    // Una cookie de sesión con bytes rotos no da «sin sesión»: hace tirar a la
    // librería, y eso era un 500 en todas las rutas —`/login` incluida—, sin
    // salida para quien la tuviera. Si la que tira es la cookie, se la saca del
    // pedido (para que lo que sigue no tropiece con ella) y del navegador, y se
    // sigue como lo que es: alguien sin sesión. Si no es la cookie, el error
    // sigue de largo: no se le borra la sesión a nadie por un fallo de otra cosa.
    const ilegibles = await cookiesDeSesionIlegibles(request.cookies.getAll());
    if (ilegibles.length === 0) throw e;
    ilegibles.forEach((nombre) => request.cookies.delete(nombre));
    supabaseResponse = NextResponse.next({ request: { headers: encabezadosConRuta(request) } });
    ilegibles.forEach((nombre) => supabaseResponse.cookies.set(nombre, "", { maxAge: 0, path: "/" }));
    user = null;
    adelantado = null;
  }
  // Sin sesión verificada lo adelantado no se usa, así que tampoco se lo espera.
  const loAdelantado = user && adelantado ? await adelantado : null;

  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // Con las cookies: si se acaba de sacar una sesión ilegible, el borrado
    // tiene que llegar al navegador, o el próximo pedido la trae de nuevo.
    return conCookies(NextResponse.redirect(url), supabaseResponse);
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
  // Pero cerrar es para cuando la base no anda, no para un pedido que salió
  // mal: las dos lecturas de abajo se reintentan una vez antes de llegar acá
  // (`leerConReintento`, que tiene lo medido).
  const fallo = () =>
    conCookies(
      path.startsWith("/api/") || ruta?.startsWith("/api/")
        ? NextResponse.json({ error: "No se pudo comprobar el permiso" }, { status: 503 })
        : NextResponse.redirect(new URL("/", request.url)),
      supabaseResponse
    );
  if (user && !isPublicPath && ruta === null) return fallo();

  if (user && ruta !== null && modulo && !isPublicPath) {
    const usuarioId = user.id;
    // Cada fallo queda en el registro con lo que dijo la base: los dos 401 de
    // diciembre no dejaron nada, y por eso no se sabe qué eran. Va el módulo y
    // no la persona — alcanza para buscarlo y no hace falta más.
    const anotar = (lectura: string) => (e: unknown, intento: number) =>
      console.warn(`[porton] ${modulo}: falló ${lectura} (intento ${intento} de 2): ${resumenDelFallo(e)}`);

    // La lectura adelantada es un intento más, no el único: si falló, la de
    // respaldo —con el id ya verificado— arranca de cero y tiene su reintento.
    // (El fallo se mira antes de preguntar si sirve: después TypeScript ya dio
    // por descartada la lectura y no deja leerle el error.)
    const falloLoAdelantado = idPrevisto === usuarioId ? loAdelantado?.error : null;
    if (falloLoAdelantado) {
      console.warn(`[porton] ${modulo}: falló la lectura adelantada del permiso: ${resumenDelFallo(falloLoAdelantado)}`);
    }
    const sirve = sirveLoAdelantado(idPrevisto, usuarioId, loAdelantado);
    const { data: grant, error } = sirve
      ? loAdelantado
      : await leerConReintento(
          () => leerElPermiso(supabase, usuarioId, modulo),
          anotar("la lectura del permiso")
        );
    if (error) return fallo();

    let rol: Rol | null = null;
    if (grant?.secciones?.length) {
      const { data: u, error: errorRol } = await leerConReintento(
        () => supabase.from("usuarios").select("rol").eq("id", usuarioId).maybeSingle(),
        anotar("la lectura del rol")
      );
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

/** Lo que devuelve la lectura del permiso: la fila —o null si no hay— y el error. */
type LecturaDelPermiso = {
  data: { modulo: string; nivel: string; secciones: string[] | null } | null;
  error: unknown;
};

/**
 * El permiso de una persona en un módulo. Es una función y no una consulta
 * suelta porque el portón la puede llamar dos veces: una por adelantado, con el
 * id que dice el token, y otra de respaldo con el id verificado. Las dos tienen
 * que ser la misma consulta, letra por letra.
 */
async function leerElPermiso(
  supabase: ReturnType<typeof createServerClient>,
  usuarioId: User["id"],
  modulo: string
): Promise<LecturaDelPermiso> {
  const { data, error } = await supabase
    .from("usuario_modulos")
    .select("modulo, nivel, secciones")
    .eq("usuario_id", usuarioId)
    .eq("modulo", modulo)
    .maybeSingle();
  return { data, error };
}

/**
 * Copia a `destino` las cookies que `setAll` dejó en la respuesta de Supabase:
 * si el portón contesta otra cosa y no las lleva, la sesión renovada se pierde.
 */
function conCookies(destino: NextResponse, origen: NextResponse): NextResponse {
  origen.cookies.getAll().forEach((c) => destino.cookies.set(c));
  return destino;
}
