import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { usuarioActual } from "@/lib/core/sesion";
import { traerTodo } from "@/lib/core/paginado";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { nivelSyhDe } from "@/lib/seguridadHigiene/auth";
import type { FilaDeCondicion } from "@/lib/seguridadHigiene/gestion";
import { leerFiltrosDeGestion, leerOrdenDeGestion } from "@/lib/seguridadHigiene/filtrosUrl";
import CondicionesClient from "./CondicionesClient";

/**
 * La gestión de condiciones inseguras: la tabla, desde la computadora.
 *
 * Trae **todas** las condiciones, con `traerTodo` y no con un límite:
 * PostgREST corta en 1000 filas sin avisar y esta tabla sólo crece. El orden
 * (lo que falta primero) y los filtros se resuelven en el navegador, sobre las
 * funciones puras de `lib/seguridadHigiene/gestion.ts`, así al guardar una
 * ficha la fila se reubica sin volver a pedir nada.
 *
 * Los filtros arrancan de la URL —es adonde apuntan los avisos del resumen
 * diario— y se validan contra los catálogos, que ya están cargados abajo.
 *
 * **`?condicion=<id>` abre esa ficha al cargar**, y es adonde lleva el correo de
 * una mención (`ENTIDADES.condicion_insegura.ruta`). Sin él, el enlace caía en
 * la lista entera —44 y subiendo, ordenadas por número descendente— y el correo
 * prometía un buscador que esta pantalla no tiene. No se valida acá contra la
 * base: las condiciones ya vienen todas, así que quien decide si el id existe es
 * el cliente, mirando la lista que ya tiene.
 *
 * Los catálogos —sectores, equipos, peligros, usuarios— se piden enteros porque
 * son chicos y porque la ficha tiene que poder mostrar el valor actual de una
 * condición aunque ese sector o ese usuario ya no esté activo.
 *
 * **Y el padrón va con el cliente admin, no con la sesión.** Esa frase de
 * arriba decía la intención y el código no podía cumplirla:
 * `usuarios_select_self` sólo le deja ver su propia fila a quien no es
 * `admin_sistema`, así que `traerTodo` devolvía **una** persona, sin un solo
 * error. Eso rompe las tres puntas que comen esta lista: el desplegable de
 * responsable de la ficha, el nombre del responsable en la tabla y el
 * `nombreDe` de `FichaDeCondicion`, que cae en «alguien».
 *
 * Medido el 30/11/2026, y no es hipotético: las 44 condiciones tienen
 * responsable, repartidas entre Maximiliano Lenzetti y Francisco Varela, y
 * **quien administra el módulo es Pedro Arias**, que no es `admin_sistema` y no
 * es ninguno de los dos. O sea que la persona cuyo trabajo es asignar veía un
 * desplegable con una sola opción —ella misma— y las 44 filas diciendo
 * «alguien». Asignar es de `admin`; el defecto le pegaba justo al admin.
 *
 * El permiso lo pone esta página, que ya redirigió a quien no tenga el módulo.
 * Se traen `id, nombre, apellido, activo` y nada más: el `email` del padrón no
 * tiene por qué viajar al navegador, y TypeScript no lo nota si se cuela.
 */
export default async function CondicionesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const crudos = await searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(crudos)) {
    if (typeof v === "string") params.set(k, v);
    else if (Array.isArray(v) && v[0] !== undefined) params.set(k, v[0]);
  }

  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // Un fallo de la lectura de permisos no es «no tenés acceso»: ver el tablero.
  const permiso = await nivelSyhDe(supabase, user.id);
  if (!permiso.ok) {
    throw new Error(`No se pudieron comprobar tus permisos de Seguridad e Higiene: ${permiso.error}`);
  }
  const nivel = permiso.nivel;
  if (!nivel) redirect("/");

  // Ver el porqué en el encabezado: con la sesión, este padrón es una persona.
  const admin = createAdminClient();

  const [condiciones, sectores, equipos, peligros, usuarios] = await Promise.all([
    traerTodo<FilaDeCondicion>((desde, hasta) =>
      supabase
        .from("syh_condiciones")
        .select("*, sectores(nombre), equipos(name, code), syh_peligros(nombre)")
        .order("numero", { ascending: false })
        .range(desde, hasta)
    ),
    traerTodo((desde, hasta) =>
      supabase.from("sectores").select("id, nombre, activo").order("nombre").range(desde, hasta)
    ),
    traerTodo((desde, hasta) =>
      supabase
        .from("equipos")
        .select("id, name, code, sector_id, is_active")
        .order("code")
        .range(desde, hasta)
    ),
    traerTodo((desde, hasta) =>
      supabase.from("syh_peligros").select("id, nombre, activo").order("nombre").range(desde, hasta)
    ),
    traerTodo((desde, hasta) =>
      admin
        .from("usuarios")
        .select("id, nombre, apellido, activo")
        .order("apellido")
        .range(desde, hasta)
    ),
  ]);

  const filtrosIniciales = leerFiltrosDeGestion(params, {
    sectores: sectores.map((s) => s.id as string),
    equipos: equipos.map((e) => e.id as string),
  });

  // El orden también sale de la URL, así que un enlace a la tabla ordenada por
  // fecha máxima abre ordenado. Sin `orden`, vale el de la pantalla: el que
  // sube lo vencido y lo incompleto.
  const ordenInicial = leerOrdenDeGestion(params);

  return (
    // `key` CON LOS PARÁMETROS DE LA URL, Y NO ES COSMÉTICO. El link de la
    // campana («vencidas», «sin completar») es una navegación suave: React no
    // remonta el cliente, el servidor re-renderiza con filtros nuevos y el
    // `useState(filtrosIniciales)` de adentro los ignora. O sea que tocar un
    // aviso **estando en esta pantalla** no filtraba nada, y tocar el menú con
    // la tabla filtrada dejaba la tabla filtrada con la URL limpia: la barra de
    // direcciones diciendo una cosa y la pantalla otra. Con la `key`, cambiar
    // los parámetros es una pantalla nueva. Y alcanza para los dos estados
    // sembrados —`condicionesIniciales` tiene el mismo problema—, que es la
    // razón de ponerla acá y no de pasar los filtros como prop controlada.
    <CondicionesClient
      key={params.toString()}
      condicionInicial={params.get("condicion") || null}
      filtrosIniciales={filtrosIniciales}
      ordenInicial={ordenInicial}
      condicionesIniciales={condiciones}
      sectores={sectores.map((s) => ({ id: s.id as string, nombre: s.nombre as string, activo: s.activo as boolean }))}
      equipos={equipos.map((e) => ({
        id: e.id as string,
        nombre: `${e.code ? `${e.code} · ` : ""}${e.name}`,
        sector_id: (e.sector_id as string | null) ?? null,
        activo: e.is_active as boolean,
      }))}
      peligros={peligros.map((p) => ({ id: p.id as string, nombre: p.nombre as string, activo: p.activo as boolean }))}
      usuarios={usuarios.map((u) => ({
        id: u.id as string,
        nombre: `${u.nombre} ${u.apellido}`.trim(),
        activo: u.activo as boolean,
      }))}
      hoy={hoyEnArgentina()}
      puedeEditar={nivel === "edicion" || nivel === "admin"}
      esAdmin={nivel === "admin"}
    />
  );
}
