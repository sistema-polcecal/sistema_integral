import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { auditar, nombreParaAuditoria } from "@/lib/core/auditoria";
import { puedeEditarCalidad } from "@/lib/calidad/auth";
import { validarEnsayo, type EnsayoQueLlega } from "@/lib/calidad/alimentacion/cuerpo";
import { anotarLaPlanilla, fechaLegible } from "@/lib/calidad/alimentacion/consultas";
import { redibujarConLoQueHay } from "@/lib/calidad/alimentacion/redibujar";
import type { Molino } from "@/lib/calidad/alimentacion/tipos";

/**
 * Corregir o borrar un ensayo de alimentación.
 *
 * Los dos terminan en la planilla, y **las dos veces la planilla tiene algo que el
 * sistema acaba de dejar de tener**: la fecha del ensayo borrado, o la fecha vieja
 * de uno al que se le cambió el día. Eso es justo lo que el freno de
 * `redibujarLaPlanilla` cuida, así que acá se le avisa cuál es la que se fue
 * (`sacadas`). `redibujarConLoQueHay` confirma el encogimiento **sólo si eso es
 * lo único que sobra**: una fecha que está nada más que en la planilla frena el
 * redibujo y se nombra, en vez de borrarse junto con la que se sacó.
 *
 * Igual que al cargar, **un fallo de la planilla no voltea lo guardado**: queda
 * `sheets_pendiente` y el texto de Google se devuelve sin traducir. Al borrar no
 * hay fila donde dejar la marca —el ensayo ya no existe—, así que se marcan los
 * que le quedan al molino y, si no queda ninguno o no se pudieron leer, todos (el
 * porqué está donde se decide). **Ojo**: el reintento (`/planilla`) nunca levanta
 * el freno, así que si lo que falló fue el borrado y la fecha sigue en la planilla,
 * el reintento se va a negar nombrándola; hay que sacar esa columna a mano. Es el
 * costo de que el único que confirme sea quien acaba de pedir el borrado.
 *
 * Y si el encabezado de un PATCH se guardó pero sus retenidos no, tampoco se
 * redibuja —publicaría un ensayo mezclado— pero sí queda marcado.
 */

type Contexto = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para corregir ensayos" }, { status: 403 });
  }

  const validado = validarEnsayo(await cuerpoJson<EnsayoQueLlega>(request));
  if ("problema" in validado) {
    return NextResponse.json({ error: validado.problema }, { status: 400 });
  }

  // Lo que había antes: si cambia el molino o el día, la planilla todavía tiene el
  // de antes, y esa fecha es la que se va.
  const { data: antes } = await supabase
    .from("calidad_alimentacion_ensayos")
    .select("molino, fecha")
    .eq("id", id)
    .maybeSingle();
  if (!antes) return NextResponse.json({ error: "Ese ensayo no existe" }, { status: 404 });

  const { error } = await supabase
    .from("calidad_alimentacion_ensayos")
    .update({ ...validado.ensayo, actualizado_por: user.id, actualizado_en: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        {
          error:
            `Ya hay un ensayo de ${validado.ensayo.molino} del ${fechaLegible(validado.ensayo.fecha)}. ` +
            `No se cambió nada.`,
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  // Los doce retenidos se reemplazan de una sola vez: un `upsert` sobre la clave
  // `(ensayo_id, abertura_mm)` es **una sentencia**, o entran todos o no entra
  // ninguno. Borrar e insertar dejaba una ventana con el ensayo sin retenidos, que
  // se lee como una granulometría que dio cero. Funciona porque `validarEnsayo`
  // devuelve siempre los doce tamices, así que no queda ninguno viejo sin pisar.
  const { error: errorRetenidos } = await supabase
    .from("calidad_alimentacion_retenidos")
    .upsert(
      validado.retenidos.map((r) => ({ ...r, ensayo_id: id })),
      { onConflict: "ensayo_id,abertura_mm" }
    );

  if (errorRetenidos) {
    // El encabezado ya cambió en el sistema —la fecha, la muestra inicial— y la
    // planilla todavía no lo sabe. **No se redibuja**: con los retenidos viejos y
    // el encabezado nuevo se publicaría un ensayo mezclado en la planilla que mira
    // gerencia. Pero tampoco se calla: queda `sheets_pendiente` en este ensayo,
    // que es lo único que dice que la planilla y el sistema discrepan.
    const error =
      `Se guardaron los datos del ensayo pero no sus retenidos: ${errorRetenidos.message}. ` +
      `Volvé a cargar la granulometría.`;
    const planilla = await anotarLaPlanilla(supabase, { ok: false, error }, [id]);
    return NextResponse.json({ error, planilla }, { status: 400 });
  }

  const cambioDeClave = antes.molino !== validado.ensayo.molino || antes.fecha !== validado.ensayo.fecha;
  const { resultado } = await redibujarConLoQueHay(
    supabase,
    cambioDeClave ? [{ molino: antes.molino as Molino, fecha: antes.fecha as string }] : []
  );
  const planilla = await anotarLaPlanilla(supabase, resultado, [id]);

  return NextResponse.json({ ok: true, planilla });
}

export async function DELETE(_request: Request, { params }: Contexto) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para borrar ensayos" }, { status: 403 });
  }

  const { data: ensayo } = await supabase
    .from("calidad_alimentacion_ensayos")
    .select("molino, fecha, muestra_inicial_g")
    .eq("id", id)
    .maybeSingle();
  if (!ensayo) return NextResponse.json({ error: "Ese ensayo no existe" }, { status: 404 });

  const { data: quien } = await supabase
    .from("usuarios")
    .select("nombre, apellido, email")
    .eq("id", user.id)
    .maybeSingle();

  // **Audita antes de borrar, y si no entra no se borra.** Un ensayo borrado no se
  // recupera —los retenidos se van en cascada y la planilla se redibuja sin él—, y
  // ésta es la única constancia de quién lo sacó y qué tenía.
  const registro = await auditar(supabase, {
    modulo: "calidad",
    entidad: "calidad_alimentacion_ensayos",
    entidadId: id,
    accion: "borrar",
    usuario: { id: user.id, nombre: nombreParaAuditoria(quien) },
    contexto: {
      molino: ensayo.molino,
      fecha: ensayo.fecha,
      muestra_inicial_g: ensayo.muestra_inicial_g,
    },
  });
  if (!registro.ok) {
    return NextResponse.json(
      { error: `No se borró nada: no se pudo registrar la auditoría (${registro.error}).` },
      { status: 500 }
    );
  }

  // Los retenidos se van solos: la FK es `on delete cascade`.
  const { error } = await supabase.from("calidad_alimentacion_ensayos").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const { resultado, ensayos } = await redibujarConLoQueHay(supabase, [
    { molino: ensayo.molino as Molino, fecha: ensayo.fecha as string },
  ]);

  // **A quién se le anota si la planilla quedó atrás**, que acá no es obvio porque
  // el ensayo ya no existe. Lo natural es marcar los que le quedan al molino, que
  // son los de ese bloque. Pero hay dos caminos donde eso es vacío y la planilla
  // igual muestra un ensayo borrado: (1) era el último del molino, y el sistema no
  // vacía un bloque —`escribir.ts` se niega—, (2) no se pudieron leer los ensayos
  // y ni se sabe cuáles quedan. En los dos se marca **a todos**: una marca de más
  // la apaga el reintento que salga bien; una de menos deja la pantalla diciendo
  // «al día» sobre una planilla que todavía muestra lo que se borró.
  const delMolino = (ensayos ?? []).filter((e) => e.molino === ensayo.molino).map((e) => e.id);
  const quedoVacio = ensayos !== null && delMolino.length === 0;
  const planilla = await anotarLaPlanilla(supabase, resultado, delMolino.length > 0 ? delMolino : "todos", {
    // Que el molino haya quedado vacío vuelve como «no reintentable», igual que el
    // freno, pero a diferencia de éste la planilla sí quedó mostrando algo que ya
    // no existe, así que se anota.
    marcarAunqueNoSeaReintentable: quedoVacio,
  });

  return NextResponse.json({ ok: true, planilla });
}
