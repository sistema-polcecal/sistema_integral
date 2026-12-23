import type { SupabaseClient } from "@supabase/supabase-js";
import { diaDeLaSemana, esFechaIso, hoyEnArgentina, semanaDe } from "@/lib/core/fechas";
import { traerTodo } from "@/lib/core/paginado";
import type { Rol, UsuarioModulo } from "@/lib/core/types";
import type { AusenciaCruda, FrancoCrudo, PersonaDelTaller } from "@/lib/mantenimiento/disponibilidad";
import type { FilaDeReferencia } from "@/lib/mantenimiento/referenciaDelTaller";
import type { EmpleadoCrudo, FilaDeTurno, VacacionCruda } from "./armar";
import { soloLasUsables } from "./catalogos";
import type { JornadaCruda } from "./taller";

/**
 * Lo que «Turnos de la semana» lee de la base.
 *
 * Sin tests, como el resto de las lecturas del repo: lo que se prueba son las
 * funciones puras que trabajan sobre esto. La excepción es `lunesPedido`, que
 * no toca la base y sí tiene los suyos en `lunes.test.ts`.
 *
 * **Se lee con el cliente admin.** No es comodidad: la policy de la tabla deja
 * entrar a los dos módulos, pero `ausencias`, `vacaciones` y `francos` están
 * cerradas con `tiene_acceso_rrhh()`, así que con la sesión de alguien de
 * Producción volverían vacías y la grilla diría que no falta nadie — que es
 * peor que no decir nada. El permiso lo pone la ruta, y el recorte de lo que
 * esa persona puede ver lo hace `proyectarLaSemana()`.
 */

/** Una fecha que vino de la base, como `YYYY-MM-DD` pelado. */
const soloElDia = (v: unknown): string => String(v ?? "").slice(0, 10);

/**
 * El lunes que pide la query, o el de esta semana si no vino ninguno.
 *
 * **Exige que sea lunes de verdad.** La tabla lo obliga con un `check`, así
 * que sin esto un martes llegaría hasta Postgres y volvería como un 500; y
 * peor, una lectura de un martes devolvería una grilla vacía, que se lee igual
 * que «esta semana no la cargó nadie».
 */
export function lunesPedido(valor: string | null): { lunes: string } | { error: string } {
  if (!valor) return { lunes: semanaDe(hoyEnArgentina())[0] };
  if (!esFechaIso(valor)) return { error: "El día tiene que ser AAAA-MM-DD" };
  if (diaDeLaSemana(valor) !== 1) {
    return { error: `La semana se pide por su lunes, y «${valor}» no lo es. El de esa semana es ${semanaDe(valor)[0]}.` };
  }
  return { lunes: valor };
}

/** Un uuid con forma de uuid. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El empleado que pide la query del DELETE.
 *
 * El POST valida su cuerpo con zod y ahí esto ya está cubierto; el DELETE lee
 * la query y no tiene esquema. Sin esta comprobación, un `?empleado_id=abc`
 * llega hasta PostgREST y vuelve como `invalid input syntax for type uuid`,
 * un 500 en inglés — la misma clase de error crudo que el resto de esta
 * pantalla se propuso no dejar pasar.
 */
export function empleadoPedido(valor: string | null): { empleadoId: string } | { error: string } {
  if (!valor) return { error: "Falta el empleado" };
  if (!UUID.test(valor)) return { error: "El empleado tiene que ser un identificador válido" };
  return { empleadoId: valor };
}

/**
 * Una jornada del catálogo, con su `activo`.
 *
 * `JornadaCruda` no lo lleva porque a `turnosDelTaller()` no le importa: el
 * turno del taller se calcula igual. Acá sí, porque el desplegable tiene que
 * poder marcar «(inactiva)» la que sobrevive sólo porque una fila la usa.
 */
export interface JornadaDelCatalogo extends JornadaCruda {
  activo: boolean;
}

export interface LoDeLaSemana {
  empleados: EmpleadoCrudo[];
  cargadas: FilaDeTurno[];
  padron: PersonaDelTaller[];
  referencias: FilaDeReferencia[];
  ausencias: AusenciaCruda[];
  vacaciones: VacacionCruda[];
  francos: FrancoCrudo[];
  jornadas: JornadaDelCatalogo[];
  sectores: { id: string; nombre: string; activo: boolean }[];
}

/** Quién pregunta: su rol y sus permisos por módulo. */
export async function quienPregunta(
  supabase: SupabaseClient,
  userId: string,
): Promise<{ rol: Rol; grants: UsuarioModulo[] } | null> {
  const { data: usuario } = await supabase.from("usuarios").select("rol").eq("id", userId).single();
  if (!usuario) return null;
  const { data: grants } = await supabase
    .from("usuario_modulos")
    .select("id, usuario_id, modulo, nivel, secciones")
    .eq("usuario_id", userId);
  return { rol: usuario.rol as Rol, grants: (grants ?? []) as UsuarioModulo[] };
}

export async function leerLaSemana(db: SupabaseClient, lunes: string): Promise<LoDeLaSemana> {
  const dias = semanaDe(lunes);
  const domingo = dias[6];

  const [
    empleadosCrudos,
    cargadasCrudas,
    padronCrudo,
    referenciasCrudas,
    ausenciasCrudas,
    vacacionesCrudas,
    francosCrudos,
    jornadas,
    sectores,
  ] = await Promise.all([
    // Los inactivos entran: quien se fue en agosto igual tuvo turno en marzo,
    // y filtrarlos acá dejaría huérfanas sus filas de semanas pasadas.
    traerTodo<Omit<EmpleadoCrudo, "sector_nombre"> & { sectores: unknown }>((desde, hasta) =>
      db
        .from("empleados")
        .select("id, nombre, apellido, legajo, activo, sector_id, sectores(nombre)")
        .order("id")
        .range(desde, hasta)
    ),
    traerTodo<FilaDeTurno>((desde, hasta) =>
      db
        .from("rrhh_turnos_semana")
        .select("empleado_id, jornada_id, sector_id, observaciones")
        .eq("lunes", lunes)
        .order("empleado_id")
        .range(desde, hasta)
    ),
    traerTodo<{ empleado_id: string; oficio: string; grupo: string | null; desde: string; hasta: string | null }>(
      (desde, hasta) =>
        db
          .from("mant_personal_taller")
          .select("empleado_id, oficio, grupo, desde, hasta")
          .order("id")
          .range(desde, hasta)
    ),
    traerTodo<FilaDeReferencia>((desde, hasta) =>
      db
        .from("mant_programacion_referencia")
        .select("lunes, grupo_en_4a12, electricista_4a12_id, electricista_8a16_id, electricista_12a20_id")
        .order("lunes")
        .range(desde, hasta)
    ),
    // Acotadas a la semana por condición, nunca con un `.in()` de 69 ids.
    traerTodo<AusenciaCruda>((desde, hasta) =>
      db
        .from("ausencias")
        .select("empleado_id, fecha_desde, fecha_hasta, tipo")
        .lte("fecha_desde", domingo)
        .gte("fecha_hasta", lunes)
        .order("id")
        .range(desde, hasta)
    ),
    traerTodo<VacacionCruda>((desde, hasta) =>
      db
        .from("vacaciones")
        .select("empleado_id, fecha_desde, fecha_hasta")
        .lte("fecha_desde", domingo)
        .gte("fecha_hasta", lunes)
        .order("id")
        .range(desde, hasta)
    ),
    traerTodo<FrancoCrudo>((desde, hasta) =>
      db
        .from("francos")
        .select("empleado_id, estado, fecha_descanso")
        .gte("fecha_descanso", lunes)
        .lte("fecha_descanso", domingo)
        .order("id")
        .range(desde, hasta)
    ),
    db.from("jornadas").select("id, nombre, hora_inicio, hora_fin, activo").order("hora_inicio"),
    db.from("sectores").select("id, nombre, activo").order("nombre"),
  ]);

  // Los dos catálogos se leen sin `traerTodo()` porque son chicos y acotados,
  // así que su error hay que mirarlo a mano: un `?? []` devolvería un 200 con
  // el desplegable de Turno vacío, que se lee igual que «no hay jornadas
  // cargadas» y deja a la pantalla sin poder cargar nada sin decir por qué.
  if (jornadas.error) throw new Error(`No se pudieron leer las jornadas: ${jornadas.error.message}`);
  if (sectores.error) throw new Error(`No se pudieron leer los sectores: ${sectores.error.message}`);

  const sectoresTodos = (sectores.data ?? []) as { id: string; nombre: string; activo: boolean }[];
  const jornadasTodas = (jornadas.data ?? []) as JornadaDelCatalogo[];
  const puestosUsados = new Set(cargadasCrudas.map((c) => c.sector_id).filter((s): s is string => !!s));
  const turnosUsados = new Set(cargadasCrudas.map((c) => c.jornada_id));

  return {
    empleados: empleadosCrudos.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      apellido: e.apellido,
      legajo: e.legajo,
      activo: e.activo,
      sector_id: e.sector_id,
      // El embed vuelve como objeto o como lista de uno, según la relación.
      sector_nombre:
        (Array.isArray(e.sectores) ? e.sectores[0]?.nombre : (e.sectores as { nombre?: string } | null)?.nombre) ??
        null,
    })),
    cargadas: cargadasCrudas,
    padron: padronCrudo.map((p) => ({
      empleadoId: p.empleado_id,
      oficio: p.oficio as PersonaDelTaller["oficio"],
      grupo: p.grupo as PersonaDelTaller["grupo"],
      desde: soloElDia(p.desde),
      hasta: p.hasta ? soloElDia(p.hasta) : null,
    })),
    referencias: referenciasCrudas.map((r) => ({ ...r, lunes: soloElDia(r.lunes) })),
    ausencias: ausenciasCrudas.map((a) => ({
      ...a,
      fecha_desde: soloElDia(a.fecha_desde),
      fecha_hasta: soloElDia(a.fecha_hasta),
    })),
    vacaciones: vacacionesCrudas.map((v) => ({
      ...v,
      fecha_desde: soloElDia(v.fecha_desde),
      fecha_hasta: soloElDia(v.fecha_hasta),
    })),
    francos: francosCrudos.map((f) => ({
      ...f,
      fecha_descanso: f.fecha_descanso ? soloElDia(f.fecha_descanso) : null,
    })),
    // Las dos listas siguen la misma regla, que vive en `catalogos.ts`: las
    // activas más las que alguna fila de esta semana ya esté usando. Una
    // jornada o un sector que se dio de baja con filas apuntándolo tiene que
    // seguir viajando, o esos renglones se leen como vacíos y se pisan.
    jornadas: soloLasUsables(jornadasTodas, turnosUsados),
    sectores: soloLasUsables(sectoresTodos, puestosUsados),
  };
}
