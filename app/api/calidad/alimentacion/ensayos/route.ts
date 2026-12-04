import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { puedeEditarCalidad } from "@/lib/calidad/auth";
import { validarEnsayo, type EnsayoQueLlega } from "@/lib/calidad/alimentacion/cuerpo";
import { anotarLaPlanilla, fechaLegible } from "@/lib/calidad/alimentacion/consultas";
import { redibujarConLoQueHay } from "@/lib/calidad/alimentacion/redibujar";

/**
 * Cargar un ensayo de alimentación con sus doce retenidos.
 *
 * **No hay `GET`**: la pantalla es un server component y lee con `traerEnsayos`
 * directamente; después de guardar se refresca con `router.refresh()`.
 *
 * Son tres pasos y PostgREST no da transacciones multi-sentencia:
 *
 *  1. El ensayo. Si ya hay uno del mismo molino y la misma fecha, un 409 en
 *     castellano y no el `23505` de Postgres.
 *  2. Los doce retenidos, **en un solo `insert`** (todo o nada). Si fallan se
 *     borra el ensayo recién creado: un ensayo sin retenidos no es uno a medias,
 *     es una granulometría que se lee como si hubiera dado cero. Es la misma
 *     lección que `calidad/ensayos/muestras`.
 *  3. La planilla, que es lo que mira gerencia. **Un fallo acá no voltea lo
 *     guardado**: el ensayo ya existe, la respuesta es 200 y dice qué pasó con la
 *     planilla. Si no se pudo escribir queda `sheets_pendiente` en este ensayo y
 *     el botón de reintento (`/planilla`) la repone; el texto sale **tal como lo
 *     dijo Google**. La negativa del freno —la planilla tiene un ensayo que el
 *     sistema no— se contesta con las fechas y `reintentable: false`, y **también
 *     se anota** en este ensayo: está en el sistema y no en la planilla que lee
 *     gerencia, y eso tiene que sobrevivir a recargar. La marca no promete que
 *     reintentar la apague: no se cura así, la destraba una persona.
 *
 * Spec: docs/superpowers/specs/2026-12-03-calidad-alimentacion-f1-y-f2-design.md
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para cargar ensayos" }, { status: 403 });
  }

  const validado = validarEnsayo(await cuerpoJson<EnsayoQueLlega>(request));
  if ("problema" in validado) {
    return NextResponse.json({ error: validado.problema }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("calidad_alimentacion_ensayos")
    .insert({ ...validado.ensayo, cargado_por: user.id })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        {
          error:
            `Ya hay un ensayo de ${validado.ensayo.molino} del ${fechaLegible(validado.ensayo.fecha)}. ` +
            `Para cambiarlo, corregilo desde la lista.`,
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const { error: errorRetenidos } = await supabase
    .from("calidad_alimentacion_retenidos")
    .insert(validado.retenidos.map((r) => ({ ...r, ensayo_id: data.id })));

  if (errorRetenidos) {
    const { error: alDeshacer } = await supabase
      .from("calidad_alimentacion_ensayos")
      .delete()
      .eq("id", data.id);
    // Lo que dijo Postgres, sin traducir: un diagnóstico que no se distingue de
    // otro no es un diagnóstico. Y si ni deshacer se pudo, se dice, porque queda
    // un ensayo sin retenidos que se lee como cero.
    return NextResponse.json(
      {
        error:
          `No se pudieron guardar los retenidos: ${errorRetenidos.message}` +
          (alDeshacer
            ? ` Además el ensayo quedó creado sin ellos y no se pudo borrar (${alDeshacer.message}): borralo desde la lista y volvé a cargarlo.`
            : ""),
      },
      { status: 400 }
    );
  }

  // La planilla. Se anota en `sheets_pendiente` de este ensayo si no se dejó.
  const { resultado } = await redibujarConLoQueHay(supabase);
  const planilla = await anotarLaPlanilla(supabase, resultado, [data.id]);

  return NextResponse.json({ id: data.id, planilla });
}
