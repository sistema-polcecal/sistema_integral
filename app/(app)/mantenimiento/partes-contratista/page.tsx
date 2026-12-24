import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeMantenimiento, nivelMantenimientoDe } from "@/lib/mantenimiento/auth";
import { sectoresDePlanta, type SectorDePlanta } from "@/lib/mantenimiento/sectores";
import { traerTodo } from "@/lib/core/paginado";
import PartesContratistaClient, {
  type ParteCargado, type LugarConocido, type EquipoBasico, type Contratista,
} from "./PartesContratistaClient";
import type { CargaResumen } from "./CuadernoClient";

/**
 * Los partes diarios del contratista.
 *
 * Candia entrega quince hojas de papel cada quince días. Acá se cargan las
 * quince en un solo lugar y el sistema genera después todas las OT — una por
 * semana, actividad y sector.
 *
 * Todo se trae de una: son decenas de partes, no decenas de miles, y la
 * pantalla tiene que poder repartir horas y buscar un sector sin volver al
 * servidor en cada tecla.
 */
export default async function PartesContratistaPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [lectura, nivel] = await Promise.all([
    lecturaDeMantenimiento(supabase, user.id),
    nivelMantenimientoDe(supabase, user.id),
  ]);
  if (!lectura) redirect("/");
  const { db } = lectura;
  const puedeEditar = nivel === "edicion" || nivel === "admin";

  const [sectores, contratistas, equipos] = await Promise.all([
    sectoresDePlanta<SectorDePlanta>(supabase),
    contratistasConModo(supabase),
    traerTodo<EquipoBasico>((d, h) =>
      db
        .from("equipos")
        .select("id, name, code, sector_id")
        .order("code")
        .range(d, h)
    ),
  ]);

  // El catálogo de equivalencias y los partes ya cargados. Las dos tablas
  // nacen el 20/10/2026, así que mientras la migración no esté corrida la
  // consulta falla: se degrada a vacío y la pantalla lo dice, en vez de tirar
  // un 500 que no explica nada.
  const lugares = await traerTodo<LugarConocido>((d, h) =>
    db
      .from("mant_contratista_lugares")
      .select("proveedor_id, texto, texto_original, sector_id, equipo_id")
      .range(d, h)
  ).catch(() => null);

  const partes = await traerTodo<ParteCargado>((d, h) =>
    db
      .from("mant_partes_contratista")
      // `horas_50` y `horas_100` entran desde que un parte se puede corregir:
      // sin ellas, abrir uno para corregirlo las dejaría vacías y el guardado
      // las borraría sin que nadie lo pidiera.
      .select("id, proveedor_id, numero, fecha, dirigido_a, hora_entrada, hora_salida, horas_declaradas, horas_50, horas_100, materiales, mant_partes_contratista_renglones(id, orden, actividad, lugar_raw, sector_id, equipo_id, horas, orden_trabajo_id)")
      .order("fecha", { ascending: false })
      .order("numero", { ascending: false })
      .range(d, h)
  ).catch(() => null);

  // Las cargas del cuaderno, **sin renglones**: un año son ~1.400 y se piden de
  // a una carga cuando se abre (`api/mantenimiento/cuaderno?id=`). Mientras la
  // migración del cuaderno no esté corrida la consulta falla: se degrada a
  // `null` y la pantalla lo dice.
  const cargas = await traerTodo<CargaResumen>((d, h) =>
    db
      .from("mant_cuadernos")
      .select("id, proveedor_id, estado, created_at, mant_cuadernos_fotos(id, orden, ruta, fallo)")
      .order("created_at", { ascending: false })
      .range(d, h)
  ).catch(() => null);

  return (
    <PartesContratistaClient
      puedeEditar={puedeEditar}
      sectores={sectores}
      equipos={equipos}
      contratistas={contratistas}
      lugares={lugares ?? []}
      partes={partes ?? []}
      cargas={cargas}
      faltaLaMigracion={lugares === null || partes === null}
    />
  );
}

/**
 * Los contratistas que **entregan un papel**, con la manera en que lo entregan:
 * partes diarios o cuaderno.
 *
 * ── POR QUÉ NO ALCANZA `es_contratista` ─────────────────────
 *
 * Son dos preguntas distintas y esta pantalla necesita la segunda.
 * `es_contratista` dice «hace trabajos para nosotros» y lo tienen **56**
 * proveedores —es lo que llena el desplegable de contratista de una OT—;
 * entregar partes lo hacen **dos**. Hasta el 02/12/2026 esta lista filtraba por
 * el primero, así que para elegir a Candia había que encontrarlo entre 56
 * nombres que no tienen pantalla.
 *
 * El que decide es `modo_de_carga`, que es justamente el dato de cómo entrega:
 * `cuaderno` (PIPARO), `parte_diario` (Candia) y **`ninguno`**, que se agregó
 * ese día para los que no entregan nada. No es un valor nuevo que haya que
 * declarar en ningún lado: la columna es `text` sin check, a propósito.
 *
 * ── LA TRAMPA QUE ESTO VINO A CERRAR ────────────────────────
 *
 * El default de la columna era `parte_diario`, así que **un proveedor nuevo
 * nacía pareciendo que entrega partes diarios**. Eso fue exactamente lo que
 * pasó al renombrar los contratistas: «OMAR PIPARO» quedó con el default y la
 * pantalla le abría la de Candia en vez de la del cuaderno. El default pasa a
 * `ninguno` en la migración `20261202092810`; mientras no esté corrida, un
 * proveedor nuevo vuelve a aparecer acá hasta que alguien le ponga el modo.
 *
 * ── EL REINTENTO SIN LA COLUMNA ─────────────────────────────
 *
 * `modo_de_carga` nace en la migración `20261101224012`. Mientras no esté
 * corrida, pedirla tira un 400 que tumbaría la pantalla entera —también la de
 * Candia, que no depende de ella—, así que se reintenta sin la columna. Ahí no
 * hay con qué filtrar: vuelven los 56 y todos como `parte_diario`, que es lo
 * que eran antes de que la columna existiera.
 */
async function contratistasConModo(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<Contratista[]> {
  try {
    return await traerTodo<Contratista>((d, h) =>
      supabase
        .from("proveedores")
        .select("id, nombre, modo_de_carga")
        .eq("es_contratista", true)
        .in("modo_de_carga", ["cuaderno", "parte_diario"])
        .order("nombre")
        .range(d, h)
    );
  } catch {
    const sinModo = await traerTodo<{ id: string; nombre: string }>((d, h) =>
      supabase
        .from("proveedores")
        .select("id, nombre")
        .eq("es_contratista", true)
        .order("nombre")
        .range(d, h)
    );
    return sinModo.map((c) => ({ ...c, modo_de_carga: "parte_diario" }));
  }
}
