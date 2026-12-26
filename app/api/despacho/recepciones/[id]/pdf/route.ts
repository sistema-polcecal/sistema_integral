import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { tieneDespachoEntero } from "@/lib/despacho/auth";
import { avisoDeCredencialesFaltantes, hayCredencialesOdoo } from "@/lib/odoo/client";
import { pdfDeLaOrden } from "@/lib/odoo/pdfDeOrden";
import { cabeceraDeDescarga } from "@/lib/core/descarga";

/**
 * El PDF oficial de la orden de compra de una recepción.
 *
 * `GET …/recepciones/<id>/pdf` devuelve el mismo archivo que sale de
 * *Imprimir → Orden de compra* en Odoo. Es el papel que el carbonillero no se
 * va sin llevarse, y hasta ahora había que entrar a Odoo para conseguirlo.
 *
 * Spec: docs/superpowers/specs/2026-12-01-despacho-ver-y-bajar-la-orden-design.md
 * Cómo se consigue el PDF —y por qué el camino obvio no sirve— está en
 * `lib/odoo/pdfDeOdoo.ts`.
 *
 * **EL ID DE LA ORDEN SALE DE LA FILA Y NUNCA DE LA URL, Y ÉSA ES LA
 * AUTORIZACIÓN.** La ruta gemela de Compras recibe `?orden=…` y tiene que
 * comprobar que esa orden sea de ese requerimiento, porque un RI puede tener
 * varias y si no cualquiera con acceso bajaría el papel de cualquier orden del
 * grupo cambiando un número en la barra de direcciones. Una recepción tiene una
 * sola orden (`odoo_purchase_order_id`), así que acá se lee de la fila: sin
 * número en la URL no hay número que cambiar.
 *
 * **Alcanza con lectura, pero del módulo entero.** `tieneDespachoEntero` y no
 * `puedeEditarDespacho`: bajar un papel que ya existe no cambia nada de este
 * lado ni del otro. Un permiso limitado a secciones no la baja, ni teniendo
 * «Recepción de material»: la orden trae precios y ninguna pantalla de Despacho
 * los muestra.
 */

/**
 * Odoo renderiza el PDF con wkhtmltopdf en el momento y Odoo Online no es
 * rápido: medido el 01/12/2026 contra la base nueva, **8,2 s** para la P02619.
 * Los 10 s por defecto de Vercel no alcanzan.
 */
export const maxDuration = 60;

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  if (!(await tieneDespachoEntero(supabase, user.id))) {
    return NextResponse.json(
      { error: "La orden de compra la ve quien tiene acceso a todo Despacho." },
      { status: 403 }
    );
  }

  if (!hayCredencialesOdoo()) {
    return NextResponse.json({ error: avisoDeCredencialesFaltantes() }, { status: 503 });
  }

  const { id } = await params;

  /*
   * Con el cliente admin, por lo mismo que el cierre: `despacho_recepciones` la
   * lee quien tiene acceso al módulo, pero acá sólo se necesitan dos columnas y
   * leerlas con el cliente de quien pide haría depender el papel de una policy
   * que no tiene nada que ver con bajarlo. El permiso ya se resolvió arriba.
   */
  const { data: recepcion } = await createAdminClient()
    .from("despacho_recepciones")
    .select("odoo_purchase_order_id, odoo_purchase_name")
    .eq("id", id)
    .maybeSingle();

  if (!recepcion) {
    return NextResponse.json({ error: "Esa recepción no existe" }, { status: 404 });
  }

  const ordenId = (recepcion as { odoo_purchase_order_id: number | null }).odoo_purchase_order_id;

  /*
   * Pasa de verdad y no es un caso teórico: una recepción que se cerró y falló
   * en Odoo queda con `odoo_error` y sin orden. La pantalla no muestra los
   * botones en ese caso, pero la ruta lo dice igual — una URL se puede escribir
   * a mano, y "no tiene orden todavía" es una respuesta, no un error del
   * servidor.
   */
  if (!ordenId) {
    return NextResponse.json(
      { error: "Esa recepción todavía no tiene orden de compra en Odoo." },
      { status: 404 }
    );
  }

  try {
    const { nombre, contenido } = await pdfDeLaOrden(ordenId);

    return new NextResponse(new Uint8Array(contenido), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": cabeceraDeDescarga(nombre),
        // Se pide de nuevo cada vez: la orden puede cambiar en Odoo y el papel
        // viejo no sirve para nada.
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    /*
     * El error va como JSON con lo que dijo Odoo **sin traducir**, igual que el
     * resto de la integración. Por eso la pantalla pide esto por `fetch` y no
     * con un `<a href>`: así este texto aparece donde se apretó el botón y no
     * en una pestaña con un visor de PDF vacío.
     */
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 502 }
    );
  }
}
