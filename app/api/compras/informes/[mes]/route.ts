import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { puedeEditarCompras } from "@/lib/compras/auth";
import { informeDelMes, type InformeDelMes } from "@/lib/compras/informeDelMes";

/**
 * El informe mensual de Compras de un mes.
 *
 * GET devuelve el informe y lo que escribió una persona. **Mientras el mes no
 * se emitió, el informe se calcula en el momento**; una vez emitido se
 * devuelve el que se congeló al emitirlo, y eso es lo que importa de esta
 * ruta: medido el 18/12/2026, noviembre da hoy $69.439.868 mientras el PDF
 * publicado dice $62.184.593, porque seis pedidos más se cerraron después. Un
 * informe de calidad con número de revisión no puede decir cosas distintas
 * según el día en que se abra.
 *
 * PATCH guarda los textos del borrador. POST emite: congela el cálculo en una
 * revisión nueva.
 *
 * QUIÉN PUEDE QUÉ
 *
 * Verlo, cualquiera con acceso a Compras: lo pone la policy de la tabla y la
 * de `compras_requerimientos`, porque se lee con el cliente del servidor y no
 * con el admin. Escribir y emitir, quien pueda editar en Compras — eso sí lo
 * comprueba la ruta, para contestar 403 con un mensaje en vez de un 42501 de
 * Postgres.
 *
 * EMITIR NO SE AUDITA, Y NO ES UN OLVIDO
 *
 * La regla del repo es que lo que no se deshace se audita. Emitir **no es
 * irreversible**: una revisión nueva no borra la anterior, y el historial de
 * revisiones de la propia tabla dice quién emitió cada una y cuándo. Una fila
 * en `auditoria` sería el mismo dato en dos lugares.
 */

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

interface Guardado {
  id: string;
  revision: number;
  calculo: InformeDelMes | null;
  recomendaciones: string | null;
  nuevos_proveedores: string | null;
  observaciones_por_area: Record<string, string>;
  carbonilla_por_proveedor: unknown[];
  envases_precios: unknown[];
  facturas: Record<string, unknown>;
  emitido_el: string | null;
  emitido_por: string | null;
}

const COLUMNAS =
  "id, revision, calculo, recomendaciones, nuevos_proveedores, observaciones_por_area, " +
  "carbonilla_por_proveedor, envases_precios, facturas, emitido_el, emitido_por";

export async function GET(_request: Request, { params }: { params: Promise<{ mes: string }> }) {
  const { mes } = await params;
  if (!MES.test(mes)) {
    return NextResponse.json({ error: "El mes va como AAAA-MM" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: filas, error } = await supabase
    .from("compras_informes_mensuales")
    .select(COLUMNAS)
    .eq("mes", `${mes}-01`)
    .order("revision", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const guardadas = (filas ?? []) as unknown as Guardado[];
  // La vigente es la de revisión más alta; el borrador es siempre la 0.
  const emitida = guardadas.find((f) => f.revision > 0) ?? null;
  const borrador = guardadas.find((f) => f.revision === 0) ?? null;

  /*
   * El texto se toma del borrador si lo hay, y si no de la emisión. Es al
   * revés de lo que parece: lo que escribió una persona para la próxima
   * revisión vale más que lo que quedó congelado en la anterior, porque es lo
   * que va a salir cuando se re-emita. Los números van al revés —manda lo
   * congelado— y ésa es justamente la asimetría que hace al informe estable
   * sin volverlo inmutable.
   */
  const textos = borrador ?? emitida;

  return NextResponse.json({
    mes,
    emitido: !!emitida,
    revision: emitida?.revision ?? 0,
    emitido_el: emitida?.emitido_el ?? null,
    informe: emitida?.calculo ?? (await informeDelMes(supabase, mes)),
    // En un borrador el número de arriba se recalculó recién; decirlo es lo
    // que permite a la pantalla avisar que es provisorio.
    provisorio: !emitida,
    recomendaciones: textos?.recomendaciones ?? "",
    nuevos_proveedores: textos?.nuevos_proveedores ?? "",
    observaciones_por_area: textos?.observaciones_por_area ?? {},
    carbonilla_por_proveedor: textos?.carbonilla_por_proveedor ?? [],
    envases_precios: textos?.envases_precios ?? [],
    facturas: textos?.facturas ?? {},
    revisiones: guardadas
      .filter((f) => f.revision > 0)
      .map((f) => ({ revision: f.revision, emitido_el: f.emitido_el })),
  });
}

async function guardia() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { error: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };
  }
  if (!(await puedeEditarCompras(supabase, user.id))) {
    return {
      error: NextResponse.json(
        { error: "Escribir el informe requiere permiso de edición en Compras" },
        { status: 403 }
      ),
    };
  }
  return { supabase, user };
}

/** Los textos del borrador. Nunca toca una emisión: ésas son inmutables. */
export async function PATCH(request: Request, { params }: { params: Promise<{ mes: string }> }) {
  const { mes } = await params;
  if (!MES.test(mes)) {
    return NextResponse.json({ error: "El mes va como AAAA-MM" }, { status: 400 });
  }
  const g = await guardia();
  if (g.error) return g.error;

  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return NextResponse.json({ error: "Falta el cuerpo" }, { status: 400 });

  // Sólo las columnas de texto: `calculo`, `revision` y `emitido_el` no entran
  // por acá ni aunque el cuerpo los traiga.
  const campos = [
    "recomendaciones", "nuevos_proveedores", "observaciones_por_area",
    "carbonilla_por_proveedor", "envases_precios", "facturas",
  ] as const;
  const parche: Record<string, unknown> = {};
  for (const c of campos) if (c in cuerpo) parche[c] = cuerpo[c];
  if (!Object.keys(parche).length) {
    return NextResponse.json({ error: "No vino ningún campo que se pueda escribir" }, { status: 400 });
  }

  const { error } = await g.supabase
    .from("compras_informes_mensuales")
    .upsert({ mes: `${mes}-01`, revision: 0, ...parche }, { onConflict: "mes,revision" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}

/**
 * Emitir: congelar el cálculo de hoy en una revisión nueva.
 *
 * El número de revisión sale de contar las que ya hay y no de un contador en
 * la tabla: dos personas emitiendo a la vez chocarían contra el `unique (mes,
 * revision)` y la segunda recibe un 23505, que es exactamente lo que tiene que
 * pasar — mejor un error que dos revisiones con el mismo número.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ mes: string }> }) {
  const { mes } = await params;
  if (!MES.test(mes)) {
    return NextResponse.json({ error: "El mes va como AAAA-MM" }, { status: 400 });
  }
  const g = await guardia();
  if (g.error) return g.error;

  const { data: previas, error: eLeer } = await g.supabase
    .from("compras_informes_mensuales")
    .select("revision")
    .eq("mes", `${mes}-01`)
    .order("revision", { ascending: false })
    .limit(1);
  if (eLeer) return NextResponse.json({ error: eLeer.message }, { status: 500 });

  const revision = ((previas?.[0]?.revision as number | undefined) ?? 0) + 1;
  const calculo = await informeDelMes(g.supabase, mes);

  const { error } = await g.supabase.from("compras_informes_mensuales").insert({
    mes: `${mes}-01`,
    revision,
    calculo,
    emitido_el: new Date().toISOString(),
    emitido_por: g.user.id,
  });
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Alguien emitió este informe al mismo tiempo. Recargá y mirá la revisión nueva." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, revision });
}
