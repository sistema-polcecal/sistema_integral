import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { tieneAccesoDespacho } from "@/lib/despacho/auth";
import { avisoDeCredencialesFaltantes, hayCredencialesOdoo } from "@/lib/odoo/client";
import { pdfDelRemito } from "@/lib/odoo/pdfDeRemito";
import { cabeceraDeDescarga } from "@/lib/core/descarga";

/**
 * El recibo de entrega de una recepción.
 *
 * `GET …/recepciones/<id>/remito` devuelve el mismo archivo que sale de
 * *Orden de compra → Recepción → Imprimir → Recibo de entrega* en Odoo. Es el
 * otro papel del mismo camión: la ruta hermana `…/pdf` baja la orden de compra.
 *
 * Spec: docs/superpowers/specs/2026-12-04-despacho-bajar-el-recibo-de-entrega-design.md
 * Cuál de los ocho reportes de remito es, y por qué, está en
 * `lib/odoo/pdfDeRemito.ts`; cómo se consigue el PDF, en `lib/odoo/pdfDeOdoo.ts`.
 *
 * **EL ID DEL REMITO SALE DE LA FILA Y NUNCA DE LA URL, Y ÉSA ES LA
 * AUTORIZACIÓN.** Una recepción tiene un solo remito (`odoo_picking_id`), así
 * que se lee de la fila: sin número en la barra de direcciones no hay número
 * que cambiar, y nadie baja el papel de un remito ajeno del Odoo del grupo.
 *
 * **Alcanza con lectura.** `tieneAccesoDespacho` y no `puedeEditarDespacho`:
 * bajar un papel que ya existe no cambia nada de este lado ni del otro. Un
 * permiso limitado a «Recepción de material» también lo baja, al revés que la
 * orden: el recibo no lleva precios.
 */

/**
 * Odoo renderiza el PDF con wkhtmltopdf en el momento y Odoo Online no es
 * rápido: medido el 04/12/2026 contra el remito WH/IN/02341, **6,1 s**. Los
 * 10 s por defecto de Vercel no alcanzan, y la orden de compra —el mismo
 * camino, otro reporte— tardó 8,2 s.
 */
export const maxDuration = 60;

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  if (!(await tieneAccesoDespacho(supabase, user.id))) {
    return NextResponse.json({ error: "No tenés acceso a Despacho" }, { status: 403 });
  }

  if (!hayCredencialesOdoo()) {
    return NextResponse.json({ error: avisoDeCredencialesFaltantes() }, { status: 503 });
  }

  const { id } = await params;

  /*
   * Con el cliente admin, por lo mismo que la ruta de la orden:
   * `despacho_recepciones` la lee quien tiene acceso al módulo, pero acá sólo
   * se necesita una columna y leerla con el cliente de quien pide haría
   * depender el papel de una policy que no tiene nada que ver con bajarlo. El
   * permiso ya se resolvió arriba.
   */
  const { data: recepcion } = await createAdminClient()
    .from("despacho_recepciones")
    .select("odoo_picking_id")
    .eq("id", id)
    .maybeSingle();

  if (!recepcion) {
    return NextResponse.json({ error: "Esa recepción no existe" }, { status: 404 });
  }

  const pickingId = (recepcion as { odoo_picking_id: number | null }).odoo_picking_id;

  /*
   * Pasa de verdad y no es un caso teórico: un cierre puede crear la orden de
   * compra y fallar al validar el remito, y esa recepción queda con
   * `odoo_error` y sin remito. El recibo de entrega **es** el papel del remito,
   * así que sin remito no hay nada que imprimir — y eso es una respuesta, no un
   * error del servidor. La pantalla no muestra el botón en ese caso, pero una
   * URL se puede escribir a mano.
   */
  if (!pickingId) {
    return NextResponse.json(
      {
        error:
          "Esa recepción todavía no tiene el remito validado en Odoo, así que no hay recibo de entrega.",
      },
      { status: 404 }
    );
  }

  try {
    const { nombre, contenido } = await pdfDelRemito(pickingId);

    return new NextResponse(new Uint8Array(contenido), {
      headers: {
        "Content-Type": "application/pdf",
        /*
         * El nombre lo pone Odoo y trae barras —`… - WH/IN/02341.pdf`—, que es
         * lo que esta cabecera neutraliza en el `filename=` de respaldo y
         * conserva en el `filename*`.
         */
        "Content-Disposition": cabeceraDeDescarga(nombre),
        // Se pide de nuevo cada vez: el remito puede cambiar en Odoo y el papel
        // viejo no sirve para nada.
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    /*
     * El error va como JSON con lo que dijo Odoo **sin traducir**, igual que el
     * resto de la integración. Por eso la pantalla pide esto por `fetch` y no
     * con un `<a href>`: así este texto aparece donde se apretó el botón.
     */
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 502 }
    );
  }
}
