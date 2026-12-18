import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { sumarDias } from "@/lib/core/fechas";
import { traerTodo } from "@/lib/core/paginado";
import { estaVigente, type PersonaDelTaller } from "@/lib/mantenimiento/disponibilidad";
import { aQuienesCopiar, type FilaParaCopiar } from "@/lib/rrhh/turnosDeLaSemana/copiar";
import { lunesPedido, quienPregunta } from "@/lib/rrhh/turnosDeLaSemana/lecturas";
import { puedeCargarLosTurnos } from "@/lib/rrhh/turnosDeLaSemana/permisos";

/**
 * Copiar la semana anterior a la que se está cargando.
 *
 * ## POR QUÉ EXISTE
 *
 * El anti objetivo de esta pantalla es que quede vacía, que es exactamente lo
 * que le pasó a la planilla que reemplaza: 42 semanas etiquetadas y una sola
 * cargada. Si llenar una semana cuesta más que llenar la planilla, nadie la
 * va a llenar. Medido sobre 498 semanas-persona, el 82% repite el turno de la
 * semana anterior o lo rota de forma previsible, así que partir de la anterior
 * deja poco que corregir.
 *
 * ## NUNCA PISA
 *
 * `on conflict do nothing` sobre `(lunes, empleado_id)`: lo que ya estaba
 * cargado en la semana destino queda como está. Si pisara, un segundo clic
 * —o el clic de otra persona— borraría correcciones hechas a mano sin decir
 * nada. Por eso también el unique de la tabla tiene que ser una restricción
 * de verdad y no un índice parcial.
 *
 * Se copian **el turno y el puesto**. El puesto cambia menos que el turno, así
 * que arrastrarlo ahorra más de lo que estorba.
 *
 * ## UN ORIGEN VACÍO NO ES UN ERROR
 *
 * Contesta 200 con `copiadas: 0`. Una semana anterior sin cargar es un estado
 * normal —y el más común al empezar—, y un error ahí se lee como que el botón
 * está roto.
 */

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const quien = await quienPregunta(supabase, user.id);
  if (!quien || !puedeCargarLosTurnos(quien.rol, quien.grants)) {
    return NextResponse.json(
      { error: "Para cargar turnos hace falta edición en RR.HH. o en Producción" },
      { status: 403 }
    );
  }

  const cuerpo = await cuerpoJson(request);
  const pedido = lunesPedido(typeof cuerpo.hacia === "string" ? cuerpo.hacia : null);
  if ("error" in pedido) return NextResponse.json({ error: pedido.error }, { status: 400 });

  const hacia = pedido.lunes;
  const desde = sumarDias(hacia, -7);

  const admin = createAdminClient();

  const [origen, yaCargadas, padron, activos] = await Promise.all([
    traerTodo<FilaParaCopiar>((d, h) =>
      admin
        .from("rrhh_turnos_semana")
        .select("empleado_id, jornada_id, sector_id")
        .eq("lunes", desde)
        .order("empleado_id")
        .range(d, h)
    ),
    traerTodo<{ empleado_id: string }>((d, h) =>
      admin
        .from("rrhh_turnos_semana")
        .select("empleado_id")
        .eq("lunes", hacia)
        .order("empleado_id")
        .range(d, h)
    ),
    // El padrón del taller y los activos **de la semana destino**, no de la
    // de origen: lo que decide si una fila se puede editar allá es cómo están
    // las cosas allá. Ver `aQuienesCopiar`.
    traerTodo<{ empleado_id: string; oficio: string; grupo: string; desde: string; hasta: string | null }>((d, h) =>
      admin
        .from("mant_personal_taller")
        .select("empleado_id, oficio, grupo, desde, hasta")
        .order("empleado_id")
        .range(d, h)
    ),
    traerTodo<{ id: string }>((d, h) =>
      admin.from("empleados").select("id").eq("activo", true).order("id").range(d, h)
    ),
  ]);

  if (origen.length === 0) {
    return NextResponse.json({
      desde,
      hacia,
      copiadas: 0,
      yaEstaban: yaCargadas.length,
      enElOrigen: 0,
      salteadas: 0,
    });
  }

  const delTaller = new Set(
    padron
      .filter((p) =>
        estaVigente(
          {
            empleadoId: p.empleado_id,
            oficio: p.oficio as PersonaDelTaller["oficio"],
            grupo: p.grupo as PersonaDelTaller["grupo"],
            desde: String(p.desde).slice(0, 10),
            hasta: p.hasta ? String(p.hasta).slice(0, 10) : null,
          },
          hacia
        )
      )
      .map((p) => p.empleado_id)
  );
  const aCopiar = aQuienesCopiar(origen, delTaller, new Set(activos.map((e) => e.id)));

  if (aCopiar.length === 0) {
    return NextResponse.json({
      desde,
      hacia,
      copiadas: 0,
      yaEstaban: yaCargadas.length,
      enElOrigen: origen.length,
      salteadas: origen.length,
    });
  }

  const { data: insertadas, error } = await admin
    .from("rrhh_turnos_semana")
    .upsert(
      aCopiar.map((o) => ({
        lunes: hacia,
        empleado_id: o.empleado_id,
        jornada_id: o.jornada_id,
        sector_id: o.sector_id,
        cargado_por_id: user.id,
      })),
      { onConflict: "lunes,empleado_id", ignoreDuplicates: true }
    )
    .select("empleado_id");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    desde,
    hacia,
    copiadas: insertadas?.length ?? 0,
    yaEstaban: yaCargadas.length,
    enElOrigen: origen.length,
    salteadas: origen.length - aCopiar.length,
  });
}
