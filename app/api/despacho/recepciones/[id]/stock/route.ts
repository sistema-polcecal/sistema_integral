import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { puedeEditarDespacho } from "@/lib/despacho/auth";
import { anotarYRecordar, datosParaElStock } from "@/lib/despacho/recepcionAlStock";
import type { Recepcion } from "@/lib/despacho/types";

/**
 * Reintentar anotar en el stock de carbonilla un camión que no entró.
 *
 * **Por qué existe esta ruta y no un botón que vuelva a cerrar la recepción:**
 * la recepción ya está cerrada —su orden está creada y confirmada en la
 * contabilidad del grupo— y volver a cerrarla crearía una segunda orden. Lo que
 * falta es sólo el último tramo, el del libro de Calidad.
 *
 * **Es segura de repetir.** `anotarLaRecepcionEnElStock()` hace el upsert con
 * `onConflict: "odoo_purchase_line_id", ignoreDuplicates: true`, y la
 * exportación a la planilla sólo corre si el movimiento todavía no tiene
 * `sheets_fila`. Apretar dos veces no mete el camión dos veces.
 *
 * **No se audita**, a diferencia de cerrar una recepción: no es irreversible y
 * no pisa nada. Lo irreversible —la orden de compra y el remito validado en
 * Odoo— ya pasó al cerrar, y eso sí está auditado.
 *
 * **Usa el cliente admin**, por el mismo motivo que cerrar: para resolver el
 * carbonillero hay que leer `proveedores_odoo`, que desde la 20260910084718
 * sólo lee un `admin_sistema`. Con el cliente de quien está en la balanza —que
 * tiene `edicion` en Despacho— el vínculo vendría vacío y el reintento fallaría
 * por un motivo que no tiene nada que ver con lo que hizo.
 *
 * Spec: docs/superpowers/specs/2026-12-02-despacho-recepcion-al-stock-de-carbonilla-design.md
 */

const COLUMNAS =
  "id, fecha, proveedor_id, peso_bruto_kg, peso_tara_kg, odoo_purchase_order_id, odoo_purchase_name, stock_error, stock_error_en, cargado_por, actualizado_por";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarDespacho(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para editar recepciones" }, { status: 403 });
  }

  const admin = createAdminClient();
  const { data } = await admin
    .from("despacho_recepciones")
    .select(COLUMNAS)
    .eq("id", id)
    .maybeSingle();

  if (!data) return NextResponse.json({ error: "Esa recepción no existe" }, { status: 404 });
  const recepcion = data as unknown as Recepcion;

  // Lo que no se puede resolver se contesta antes de tocar Odoo. Un 409 y no un
  // 400: no está mal pedido, está mal el estado de la recepción.
  const paraElStock = datosParaElStock(recepcion);
  if ("falta" in paraElStock) {
    return NextResponse.json({ error: paraElStock.falta }, { status: 409 });
  }

  const { aviso } = await anotarYRecordar(admin, recepcion);

  const { data: despues } = await admin
    .from("despacho_recepciones")
    .select(COLUMNAS)
    .eq("id", id)
    .maybeSingle();

  return NextResponse.json({
    recepcion: despues,
    aviso,
    // Para que la pantalla pueda decir algo cuando salió bien, que es el caso
    // en que no hay aviso ninguno.
    mensaje: aviso === null ? "El camión quedó anotado en el stock de carbonilla." : null,
  });
}
