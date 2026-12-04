import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { es_admin_check } from "@/lib/core/route-utils";
import { validar, errorDeValidacion } from "@/lib/core/validar";
import {
  hayCredencialesOdoo, avisoDeCredencialesFaltantes, mensajeDeOdoo,
} from "@/lib/odoo/client";
import { buscarPartnersParaEnlazar, MINIMO_DE_CARACTERES } from "@/lib/odoo/partnersParaEnlazar";

/**
 * Los partners de Odoo entre los que elegir para enlazar a mano un proveedor.
 * `GET /api/compras/proveedores/<id>/odoo?q=<nombre o CUIT>` — sólo admin.
 *
 * **Sólo lee de Odoo.** El `res.partner` nuevo lo crea la generación de la
 * orden de compra, que es donde hay una compra de verdad detrás.
 *
 * Devuelve los candidatos sin juzgarlos: qué se puede enlazar lo decide
 * `frenoDelCandidato()` de `lib/compras/enlaceAMano.ts`, que necesita la
 * empresa del enlace y el CUIT del proveedor, y eso lo tiene quien enlaza. El
 * `id` de la ruta no se usa para buscar —la búsqueda es por lo que se tipea—:
 * está en la url para colgarse de la ficha del proveedor.
 *
 * Lista corta a propósito (50): no se ordena por parecido, y una lista larga
 * sin orden es peor que pedir que se escriba algo más.
 */
export const maxDuration = 60;

const Parametros = z.object({
  q: z.string().trim().min(MINIMO_DE_CARACTERES, "Escribí al menos tres letras o el CUIT"),
});

export async function GET(request: Request) {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  const url = new URL(request.url);
  const validado = validar(Parametros, { q: url.searchParams.get("q") ?? "" });
  if (!validado.ok) return errorDeValidacion(validado.problemas);

  if (!hayCredencialesOdoo()) {
    return NextResponse.json({ error: avisoDeCredencialesFaltantes() }, { status: 503 });
  }

  try {
    return NextResponse.json(await buscarPartnersParaEnlazar(validado.datos.q));
  } catch (e) {
    // Lo que dijo Odoo, sin traducir: un diagnóstico que no se distingue de otro
    // no es un diagnóstico. `as never` como las otras rutas: `ErrorDeOdoo` no se exporta.
    const mensaje = e instanceof Error ? e.message : mensajeDeOdoo(e as never);
    return NextResponse.json({ error: `No se pudo leer Odoo: ${mensaje}` }, { status: 502 });
  }
}
