import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { semanaDe } from "@/lib/core/fechas";
import { errorDeValidacion, validar } from "@/lib/core/validar";
import { estaVigente, type PersonaDelTaller } from "@/lib/mantenimiento/disponibilidad";
import { armarLaSemana, contarCargados } from "@/lib/rrhh/turnosDeLaSemana/armar";
import { empleadoPedido, leerLaSemana, lunesPedido, quienPregunta } from "@/lib/rrhh/turnosDeLaSemana/lecturas";
import {
  puedeCargarLosTurnos,
  puedeVerLosTurnos,
  veElMotivoDeLaAusencia,
} from "@/lib/rrhh/turnosDeLaSemana/permisos";
import { proyectarLaSemana } from "@/lib/rrhh/turnosDeLaSemana/proyeccion";
import { turnosDelTaller } from "@/lib/rrhh/turnosDeLaSemana/taller";

/**
 * La semana de turnos: quién va en qué turno y en qué puesto.
 *
 * ## TRES COSAS QUE NO SE DEDUCEN DEL CÓDIGO
 *
 * 1. **El permiso lo pone la ruta y no RLS.** A esta pantalla entran dos
 *    módulos —cualquier nivel de `rrhh` o de `produccion` para ver,
 *    `edicion`/`admin` de alguno de los dos para cargar—, y la segunda mitad
 *    no se puede escribir con las funciones de policy que existen. El porqué
 *    medido está en `lib/rrhh/turnosDeLaSemana/permisos.ts`.
 *
 * 2. **Se lee con el cliente admin, y es necesario.** `ausencias`,
 *    `vacaciones` y `francos` están cerradas con `tiene_acceso_rrhh()`: con la
 *    sesión de alguien de Producción volverían vacías y la grilla diría que no
 *    falta nadie — un error silencioso y en la dirección peligrosa.
 *
 * 3. **`veElMotivo` no es lo mismo que `puedeCargar`.** Alguien con
 *    `produccion = edicion` carga la semana entera y **no** ve por qué falta
 *    cada uno. Son dos preguntas distintas y se contestan con dos funciones
 *    distintas; juntarlas en una sola bandera es exactamente cómo se filtra un
 *    dato médico sin que nadie lo note.
 */

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const quien = await quienPregunta(supabase, user.id);
  if (!quien || !puedeVerLosTurnos(quien.rol, quien.grants)) {
    return NextResponse.json(
      { error: "Los turnos de la semana los ve quien tenga RR.HH. o Producción" },
      { status: 403 }
    );
  }

  const pedido = lunesPedido(new URL(request.url).searchParams.get("lunes"));
  if ("error" in pedido) return NextResponse.json({ error: pedido.error }, { status: 400 });

  const admin = createAdminClient();
  let lo;
  try {
    lo = await leerLaSemana(admin, pedido.lunes);
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message ?? e) }, { status: 500 });
  }

  const renglones = armarLaSemana({
    lunes: pedido.lunes,
    empleados: lo.empleados,
    cargadas: lo.cargadas,
    taller: turnosDelTaller(lo.padron, lo.referencias, pedido.lunes, lo.jornadas),
    ausencias: lo.ausencias,
    vacaciones: lo.vacaciones,
    francos: lo.francos,
  });

  return NextResponse.json({
    lunes: pedido.lunes,
    dias: semanaDe(pedido.lunes),
    renglones: proyectarLaSemana(renglones, {
      veElMotivo: veElMotivoDeLaAusencia(quien.rol, quien.grants),
    }),
    // La cuenta sobre todo lo que hay; la pantalla la recalcula sobre lo que
    // el filtro deja a la vista, que es lo que de verdad se mira.
    cuenta: contarCargados(renglones),
    jornadas: lo.jornadas,
    sectores: lo.sectores,
    puedeCargar: puedeCargarLosTurnos(quien.rol, quien.grants),
    veElMotivo: veElMotivoDeLaAusencia(quien.rol, quien.grants),
  });
}

/**
 * Quién puede escribir, resuelto una vez para el POST y el DELETE.
 *
 * Devuelve el id del usuario, o la respuesta de error lista para retornar.
 */
async function quienEscribe(): Promise<{ userId: string } | { rechazo: NextResponse }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { rechazo: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };

  const quien = await quienPregunta(supabase, user.id);
  if (!quien || !puedeCargarLosTurnos(quien.rol, quien.grants)) {
    return {
      rechazo: NextResponse.json(
        { error: "Para cargar turnos hace falta edición en RR.HH. o en Producción" },
        { status: 403 }
      ),
    };
  }
  return { userId: user.id };
}

const ES_UUID = z.string().uuid("tiene que ser un identificador");

const ESQUEMA = z.object({
  lunes: z.string(),
  empleado_id: ES_UUID,
  jornada_id: ES_UUID,
  sector_id: ES_UUID.nullable().optional(),
  observaciones: z.string().max(500).nullable().optional(),
});

/**
 * Carga o corrige el turno de **una** persona en una semana.
 *
 * Es un upsert sobre `(lunes, empleado_id)`: la pantalla guarda renglón por
 * renglón y no hay un «Guardar todo», porque un PUT de la semana entera
 * pisaría en silencio lo que otro cargó mientras tanto.
 *
 * **El empleado y la jornada se comprueban antes de escribir.** Sin eso,
 * Postgres contesta un `23503` crudo que sale como 500 y no dice qué campo
 * está mal. Son dos consultas baratas a cambio de un mensaje en castellano.
 */
export async function POST(request: Request) {
  const quien = await quienEscribe();
  if ("rechazo" in quien) return quien.rechazo;

  const cuerpo = await cuerpoJson(request);
  const r = validar(ESQUEMA, cuerpo);
  if (!r.ok) return errorDeValidacion(r.problemas);

  const pedido = lunesPedido(r.datos.lunes);
  if ("error" in pedido) return NextResponse.json({ error: pedido.error }, { status: 400 });

  const admin = createAdminClient();

  // Las tres claves foráneas se comprueban, no dos: `sector_id` tiene su FK
  // igual que las otras, así que un uuid bien formado que no apunte a nada
  // volvía como el mismo `23503` crudo, un campo más allá.
  const [{ data: empleado }, { data: jornada }, { data: sector }] = await Promise.all([
    admin.from("empleados").select("id").eq("id", r.datos.empleado_id).maybeSingle(),
    admin.from("jornadas").select("id, activo").eq("id", r.datos.jornada_id).maybeSingle(),
    r.datos.sector_id
      ? admin.from("sectores").select("id").eq("id", r.datos.sector_id).maybeSingle()
      : Promise.resolve({ data: { id: null } }),
  ]);
  if (!empleado) return NextResponse.json({ error: "Ese empleado no existe" }, { status: 400 });
  if (!jornada) return NextResponse.json({ error: "Esa jornada no existe" }, { status: 400 });
  if (!sector) return NextResponse.json({ error: "Ese puesto no existe" }, { status: 400 });

  // El turno del taller lo manda Mantenimiento. Aceptarlo acá en silencio
  // crearía las dos puntas que este diseño prohíbe: en dos semanas dirían
  // cosas distintas y nada avisaría.
  const { data: padron } = await admin
    .from("mant_personal_taller")
    .select("empleado_id, oficio, grupo, desde, hasta")
    .eq("empleado_id", r.datos.empleado_id);
  // La vigencia la decide `estaVigente()` y no una comparación escrita acá:
  // es la misma regla que usa la grilla para bloquear el renglón, y si las
  // dos no coincidieran habría gente bloqueada que igual puede guardar.
  const enElTaller = (padron ?? []).some((p) =>
    estaVigente(
      {
        empleadoId: p.empleado_id,
        oficio: p.oficio as PersonaDelTaller["oficio"],
        grupo: p.grupo as PersonaDelTaller["grupo"],
        desde: String(p.desde).slice(0, 10),
        hasta: p.hasta ? String(p.hasta).slice(0, 10) : null,
      },
      pedido.lunes
    )
  );
  if (enElTaller) {
    return NextResponse.json(
      { error: "El turno de esta persona lo lleva la programación del taller de Mantenimiento" },
      { status: 409 }
    );
  }

  const { data: fila, error } = await admin
    .from("rrhh_turnos_semana")
    .upsert(
      {
        lunes: pedido.lunes,
        empleado_id: r.datos.empleado_id,
        jornada_id: r.datos.jornada_id,
        sector_id: r.datos.sector_id ?? null,
        observaciones: r.datos.observaciones ?? null,
        cargado_por_id: quien.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "lunes,empleado_id" }
    )
    .select("empleado_id, jornada_id, sector_id, observaciones")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(fila);
}

/** Saca a esa persona de esa semana. Vuelve a quedar como «falta cargar». */
export async function DELETE(request: Request) {
  const quien = await quienEscribe();
  if ("rechazo" in quien) return quien.rechazo;

  const parametros = new URL(request.url).searchParams;
  const pedido = lunesPedido(parametros.get("lunes"));
  if ("error" in pedido) return NextResponse.json({ error: pedido.error }, { status: 400 });

  const deQuien = empleadoPedido(parametros.get("empleado_id"));
  if ("error" in deQuien) return NextResponse.json({ error: deQuien.error }, { status: 400 });
  const empleadoId = deQuien.empleadoId;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("rrhh_turnos_semana")
    .delete()
    .eq("lunes", pedido.lunes)
    .eq("empleado_id", empleadoId)
    .select("id");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Ese renglón ya no está" }, { status: 404 });
  return new NextResponse(null, { status: 204 });
}
