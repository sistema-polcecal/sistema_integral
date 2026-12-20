import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { puedeEditarCompras } from "@/lib/compras/auth";

/**
 * «Sí, ésta es la planilla»: avalar el libro que eligió el sistema.
 *
 * Es la mitad barata de las dos salidas de una suposición. La otra —cambiarla
 * por otra— ya existe y es el POST de `comparativa`, que además deja la
 * corrección anotada.
 *
 * Confirmar hace dos cosas de una: **destraba las cuatro rutas que escriben en
 * el libro** y **mete ese par descripción→libro en lo que el sistema aprende**.
 * Las dos salen de lo mismo —que `comparativa_origen` deje de decir
 * `sugerida`—, y por eso una suposición nunca se enseña a sí misma: entra al
 * aprendizaje recién cuando una persona la avala.
 *
 * No llama a Google. Confirmar es decir que el enlace está bien, no releer la
 * planilla; releerla es el POST de `comparativa`, que es más caro y gasta dos
 * de las 60 lecturas por minuto que comparten todos los módulos.
 *
 * No se audita: no es irreversible —se puede cambiar la planilla después— y
 * cambiarla deja su propia constancia en `compras_comparativa_correcciones`.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCompras(supabase, user.id))) {
    return NextResponse.json({ error: "No tenés permiso para gestionar la compra" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data: ri } = await admin
    .from("compras_requerimientos")
    .select("id, comparativa_drive_id, comparativa_origen")
    .eq("id", id)
    .single();

  if (!ri) return NextResponse.json({ error: "El requerimiento no existe" }, { status: 404 });
  if (!ri.comparativa_drive_id) {
    return NextResponse.json(
      { error: "Este pedido no tiene ninguna planilla enlazada todavía." },
      { status: 409 }
    );
  }
  if (ri.comparativa_origen !== "sugerida") {
    return NextResponse.json(
      { error: "Esta planilla no la eligió el sistema: no hay nada que confirmar." },
      { status: 409 }
    );
  }

  // Sólo el origen. El `drive_id` ya es el que es, y `comparativa_url` sigue
  // sin tocarse: confirmar no es una decisión que la planilla de Google tenga
  // que conocer, y escribirla dejaría al pedido afuera de la sincronización.
  const { error } = await admin
    .from("compras_requerimientos")
    .update({ comparativa_origen: "persona" })
    .eq("id", id)
    .eq("comparativa_origen", "sugerida");

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true, comparativa_origen: "persona" });
}
