import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { auditar, nombreParaAuditoria } from "@/lib/core/auditoria";
import { puedeEditarCalidad } from "@/lib/calidad/auth";
import { validarEnsayo, type EnsayoQueLlega } from "@/lib/calidad/alimentacion/cuerpo";
import { anotarLaPlanilla, fechaLegible } from "@/lib/calidad/alimentacion/consultas";
import { redibujarConLoQueHay } from "@/lib/calidad/alimentacion/redibujar";
import { camposQueCambiaron, textoDeLoInconsistente } from "@/lib/calidad/alimentacion/guardadoAMedias";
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
 * el reintento se va a negar nombrándola y lo destraba una persona. **Cómo lo
 * destraba lo dice el escritor y no este comentario**, que hasta el 09/12/2026
 * decía «hay que sacar esa columna a mano»: si esa fecha es la única que el bloque
 * muestra, sacarla lo deja sin ninguna y desde entonces no se puede redibujar nada
 * ni cargar un ensayo de ningún molino. `redibujarLaPlanilla` distingue los dos
 * casos y su texto trae el camino que corresponde. Es el costo de que el único que
 * confirme sea quien acaba de pedir el borrado.
 *
 * Y si el encabezado de un PATCH se guardó pero sus retenidos no, **se devuelven las
 * dos mitades a como estaban** (el encabezado y los doce pesos, leídos antes de tocar
 * ninguno; un error no prueba que el `upsert` no se haya confirmado): la base no puede quedar con un
 * ensayo mezclado, porque los porcentajes son gramos sobre la muestra inicial y salen
 * falsos donde se lean, no sólo en la planilla. Si ni eso se puede, la respuesta es 400
 * con `inconsistente: true` y un texto que dice qué quedó mal y qué hacer; queda marcado y
 * no se redibuja, porque redibujar lo publicaría.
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
    .select("molino, fecha, muestra_inicial_g, observaciones, actualizado_por, actualizado_en")
    .eq("id", id)
    .maybeSingle();
  if (!antes) return NextResponse.json({ error: "Ese ensayo no existe" }, { status: 404 });

  // **Las dos mitades, antes de tocar ninguna.** Si algo falla se devuelven las dos, y
  // «no se cambió nada» es cierto aunque el `upsert` de los pesos se haya confirmado y
  // sólo se haya perdido la respuesta (un `statement timeout` es atómico; una conexión
  // cortada después del commit, no). Sin los pesos de antes no hay con qué devolverlos,
  // así que ni se empieza.
  const { data: pesosDeAntes, error: alLeerLosPesos } = await supabase
    .from("calidad_alimentacion_retenidos")
    .select("abertura_mm, retenido_g")
    .eq("ensayo_id", id);
  if (alLeerLosPesos || !pesosDeAntes) {
    return NextResponse.json(
      {
        error:
          `No se cambió nada: no se pudieron leer los pesos actuales del ensayo, y sin ellos no se ` +
          `podría devolver lo anterior si algo fallara (${alLeerLosPesos?.message ?? "sin respuesta"}).`,
      },
      { status: 400 }
    );
  }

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
    // El encabezado ya cambió y los retenidos no: un ensayo **mezclado**. Los
    // porcentajes son gramos sobre la muestra inicial, así que una muestra nueva con
    // los doce pesos viejos da números falsos donde se lea —la pantalla tanto como la
    // planilla—, y no sólo si llega a la planilla.
    //
    // PostgREST no da transacciones de dos llamadas, así que **se devuelven las dos
    // mitades a como estaban** (compensación). `errorRetenidos` **no prueba** que el
    // `upsert` no se confirmó —una conexión cortada después del commit da el mismo
    // error—, así que los pesos se devuelven siempre, y no sólo el encabezado. Se
    // intentan las dos aunque la primera falle: lo que se pueda devolver, se devuelve.
    const { error: alDevolverElEncabezado } = await supabase
      .from("calidad_alimentacion_ensayos")
      .update({
        molino: antes.molino,
        fecha: antes.fecha,
        muestra_inicial_g: antes.muestra_inicial_g,
        observaciones: antes.observaciones,
        actualizado_por: antes.actualizado_por,
        actualizado_en: antes.actualizado_en,
      })
      .eq("id", id);

    // Sin pesos de antes (un ensayo sin retenidos, que no debería existir) no hay nada
    // que devolver y no se puede afirmar que los nuevos no quedaron: cuenta como fallo.
    const { error: alDevolverLosPesos } =
      pesosDeAntes.length > 0
        ? await supabase
            .from("calidad_alimentacion_retenidos")
            .upsert(
              pesosDeAntes.map((p) => ({ ensayo_id: id, abertura_mm: p.abertura_mm, retenido_g: p.retenido_g })),
              { onConflict: "ensayo_id,abertura_mm" }
            )
        : { error: { message: "el ensayo no tenía pesos guardados que devolver" } };

    if (!alDevolverElEncabezado && !alDevolverLosPesos) {
      // Todo o nada, que es lo que la persona espera. No hay planilla que anotar ni
      // nada que refrescar: la base quedó como estaba.
      return NextResponse.json(
        {
          error:
            `No se cambió nada: no se pudieron guardar los retenidos (${errorRetenidos.message}). ` +
            `El ensayo sigue como estaba; probá de nuevo.`,
        },
        { status: 400 }
      );
    }

    // **No se pudo devolver todo.** Se marca, no se redibuja —se publicaría— y se dice qué
    // quedó mal con lo que contestó la base sin traducir. Es el mismo camino para las dos
    // devoluciones que fallan, y el texto sólo afirma lo que se sabe.
    const error = textoDeLoInconsistente({
      cambios: camposQueCambiaron(antes, validado.ensayo),
      // **El ensayo se nombra**, con las mismas dos columnas que acaban de alimentar
      // `camposQueCambiaron`. Hasta acá el texto pedía que la persona anotara cuál era
      // antes de irse, y la identidad la tenía el servidor en la mano; cuando la clave
      // misma quedó en duda se imprimen las dos, que es lo único honesto.
      antes: { molino: antes.molino as string, fecha: antes.fecha as string },
      despues: { molino: validado.ensayo.molino, fecha: validado.ensayo.fecha },
      encabezadoDevuelto: !alDevolverElEncabezado,
      pesosDevueltos: !alDevolverLosPesos,
      errorDeLosPesos: errorRetenidos.message,
      errorAlDevolverElEncabezado: alDevolverElEncabezado?.message ?? null,
      errorAlDevolverLosPesos: alDevolverLosPesos?.message ?? null,
    });
    const planilla = await anotarLaPlanilla(supabase, { ok: false, error }, [id]);
    // **Se devuelve el texto de `planilla` y no el local.** `anotarLaPlanilla` informa que
    // la marca no entró de una sola manera: agregándolo a **su** copia del texto. Y esa
    // marca es el único registro durable de que este ensayo quedó mezclado —si no entra,
    // al recargar la franja sale `null` y nadie se entera nunca—, así que tirar ese
    // agregado dejaba el fallo más grave de este camino sin una sola frase en ningún lado.
    return NextResponse.json(
      { error: planilla.ok ? error : planilla.error, planilla, inconsistente: true },
      { status: 400 }
    );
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
  // Una negativa del freno (molino vacío o una fecha ajena) también se anota: la
  // planilla quedó mostrando algo que el sistema ya no tiene, aunque reintentar no lo cure.
  const planilla = await anotarLaPlanilla(supabase, resultado, delMolino.length > 0 ? delMolino : "todos");

  return NextResponse.json({ ok: true, planilla });
}
