import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { errorDeValidacion } from "@/lib/core/validar";
import { auditar, nombreParaAuditoria } from "@/lib/core/auditoria";
import { puedeEditarCalidad } from "@/lib/calidad/auth";
import { pisaLaIntervencion } from "@/lib/calidad/noConformidades/intervencion";
import { traerNoConformidad } from "@/lib/calidad/noConformidades/consultas";
import {
  validarCierre,
  validarCorreccion,
} from "@/lib/calidad/noConformidades/cuerpoDeLaNoConformidad";

/**
 * Cerrar, reabrir, corregir y borrar una no conformidad.
 *
 * ── QUÉ SE AUDITA ACÁ Y QUÉ NO ──────────────────────────────
 *
 * Sigue la línea que ya trazó `seguridad-higiene/condiciones/[id]`, que es el
 * caso más parecido del sistema: **lo que `auditar()` cubre en este repo es lo
 * que no tiene vuelta atrás**, no todo lo que parece importante.
 *
 * **Cerrar NO se audita.** Cerrar escribe `que_se_hizo`, `cerrada_el` y
 * `cerrada_por`: tres datos nuevos. No destruye nada y se deshace reabriendo.
 *
 * **Las tres que sí:**
 *
 *   * **Reabrir** borra `cerrada_el` y `cerrada_por`, que son el único lugar
 *     donde quedaba cuándo se cerró y quién. Es el reverso exacto del
 *     argumento de arriba —cerrar se deshace **porque** reabrir no—.
 *   * **Corregir un `que_se_hizo` que ya tenía texto.** Es la intervención que
 *     alguien escribió, no hay historial de versiones, y pisarla la pierde.
 *     Escribirla por primera vez **no** entra: no destruye nada.
 *   * **Borrar.** Se lleva la fila entera y **no hay archivo de origen en
 *     ningún bucket**, a diferencia del cuaderno de un contratista: la fila de
 *     `auditoria` es lo único que queda. Por eso lleva adentro el número, el
 *     origen y la descripción.
 *
 * Diseño: docs/superpowers/specs/2026-12-24-calidad-no-conformidades-design.md
 */

async function quienEs(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase
    .from("usuarios")
    .select("nombre, apellido, email")
    .eq("id", id)
    .maybeSingle();
  return { id, nombre: nombreParaAuditoria(data) };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para editar Calidad" }, { status: 403 });
  }

  const antes = await traerNoConformidad(supabase, id);
  if (!antes) return NextResponse.json({ error: "No existe" }, { status: 404 });

  const cuerpo = await cuerpoJson<{ accion?: string }>(request);

  if (cuerpo.accion === "cerrar") {
    // Cerrar una ya cerrada volvería a estampar `cerrada_el` y `cerrada_por`,
    // que son justo los dos campos cuya permanencia es el argumento para NO
    // auditar el cierre. La pantalla no ofrece ese camino; la ruta tampoco.
    if (antes.estado === "cerrada") {
      return NextResponse.json({ error: "Ya está cerrada" }, { status: 400 });
    }

    // El `que_se_hizo` que ya estaba alcanza: no hay que volver a tipearlo.
    const validado = validarCierre(
      "que_se_hizo" in cuerpo ? cuerpo : { que_se_hizo: antes.que_se_hizo }
    );
    if (!validado.ok) return errorDeValidacion(validado.errores);

    // Cerrar con un texto distinto del que había destruye la intervención
    // igual que corregirla, así que se audita igual. Que esta guarda viviera
    // sólo en la rama de abajo era el agujero: el mismo destrozo dejaba
    // rastro por un botón y no por el otro.
    if (pisaLaIntervencion(antes.que_se_hizo, validado.cierre.que_se_hizo)) {
      const registro = await auditar(supabase, {
        modulo: "calidad",
        entidad: "calidad_no_conformidades",
        entidadId: id,
        accion: "corregir",
        usuario: await quienEs(supabase, user.id),
        valorAnterior: antes.que_se_hizo,
        valorNuevo: validado.cierre.que_se_hizo,
        motivo: `Se reescribió qué se hizo al cerrar la no conformidad N° ${antes.numero}`,
        contexto: { numero: antes.numero, origen: antes.origen },
      });
      if (!registro.ok) {
        return NextResponse.json(
          { error: `No se pudo registrar la corrección: ${registro.error}` },
          { status: 500 }
        );
      }
    }

    const { error } = await supabase
      .from("calidad_no_conformidades")
      .update({
        estado: "cerrada",
        que_se_hizo: validado.cierre.que_se_hizo,
        cerrada_el: new Date().toISOString(),
        cerrada_por: user.id,
        actualizada_por: user.id,
        actualizada_en: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (cuerpo.accion === "reabrir") {
    if (antes.estado !== "cerrada") {
      return NextResponse.json({ error: "Ya está abierta" }, { status: 400 });
    }

    // El registro va ANTES: si no entra, no se reabre. Es la misma regla del
    // borrado de espejo, y acá sostiene que `cerrada_el` no desaparezca sin
    // dejar quién la borró.
    const registro = await auditar(supabase, {
      modulo: "calidad",
      entidad: "calidad_no_conformidades",
      entidadId: id,
      accion: "corregir",
      usuario: await quienEs(supabase, user.id),
      valorAnterior: `cerrada el ${antes.cerrada_el ?? "?"}`,
      valorNuevo: "abierta",
      motivo: `Se reabrió la no conformidad N° ${antes.numero}`,
      contexto: { numero: antes.numero, origen: antes.origen },
    });
    if (!registro.ok) {
      return NextResponse.json(
        { error: `No se pudo registrar la reapertura: ${registro.error}` },
        { status: 500 }
      );
    }

    const { error } = await supabase
      .from("calidad_no_conformidades")
      .update({
        estado: "abierta",
        cerrada_el: null,
        cerrada_por: null,
        actualizada_por: user.id,
        actualizada_en: new Date().toISOString(),
      })
      .eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  // `accion` se saca por destructuring y no poniéndola en undefined: el
  // `strict()` de zod mira las claves presentes, y una clave con undefined
  // adentro sigue estando, así que saldría «Sobra: accion.».
  const { accion: _accion, ...resto } = cuerpo;
  const validado = validarCorreccion(resto);
  if (!validado.ok) return errorDeValidacion(validado.errores);
  const { correccion } = validado;

  // Una cerrada no puede quedarse sin «qué se hizo»: lo frena el check
  // `nc_cierre_dice_que_se_hizo` de la tabla, pero ahí llega como un mensaje
  // de Postgres en inglés que nadie entiende. Y hay una razón más fuerte para
  // atajarlo acá arriba: **el registro de auditoría va antes del UPDATE**, así
  // que si el UPDATE revienta después, queda una fila diciendo que se pisó
  // una intervención que sigue intacta. Un registro que afirma lo que no pasó
  // es peor que no tenerlo.
  if (
    antes.estado === "cerrada" &&
    correccion.que_se_hizo !== undefined &&
    correccion.que_se_hizo === null
  ) {
    return errorDeValidacion([
      "Esta no conformidad está cerrada, así que no puede quedarse sin decir qué se hizo. Reabrila primero.",
    ]);
  }

  // Sólo cuando se pisa un texto que ya estaba. Escribirlo por primera vez no
  // destruye nada, así que no se audita.
  if (pisaLaIntervencion(antes.que_se_hizo, correccion.que_se_hizo)) {
    const registro = await auditar(supabase, {
      modulo: "calidad",
      entidad: "calidad_no_conformidades",
      entidadId: id,
      accion: "corregir",
      usuario: await quienEs(supabase, user.id),
      valorAnterior: antes.que_se_hizo,
      valorNuevo: correccion.que_se_hizo ?? "",
      motivo: `Se reescribió qué se hizo en la no conformidad N° ${antes.numero}`,
      contexto: { numero: antes.numero, origen: antes.origen },
    });
    if (!registro.ok) {
      return NextResponse.json(
        { error: `No se pudo registrar la corrección: ${registro.error}` },
        { status: 500 }
      );
    }
  }

  const { error } = await supabase
    .from("calidad_no_conformidades")
    .update({ ...correccion, actualizada_por: user.id, actualizada_en: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para editar Calidad" }, { status: 403 });
  }

  const antes = await traerNoConformidad(supabase, id);
  if (!antes) return NextResponse.json({ error: "No existe" }, { status: 404 });

  // El registro lleva la descripción adentro porque después del borrado no
  // queda de dónde sacarla: no hay planilla ni bucket detrás de esta tabla.
  const registro = await auditar(supabase, {
    modulo: "calidad",
    entidad: "calidad_no_conformidades",
    entidadId: id,
    accion: "borrar",
    usuario: await quienEs(supabase, user.id),
    motivo: `Se borró la no conformidad N° ${antes.numero}`,
    contexto: {
      numero: antes.numero,
      origen: antes.origen,
      detectada_el: antes.detectada_el,
      descripcion: antes.descripcion,
      cliente: antes.cliente,
      remito: antes.remito,
      muestra_id: antes.muestra_id,
      que_se_hizo: antes.que_se_hizo,
      estado: antes.estado,
    },
  });
  if (!registro.ok) {
    return NextResponse.json(
      { error: `No se pudo registrar el borrado: ${registro.error}` },
      { status: 500 }
    );
  }

  const { error } = await supabase.from("calidad_no_conformidades").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
