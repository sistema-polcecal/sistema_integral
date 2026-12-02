import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { es_admin_check } from "@/lib/core/route-utils";
import { validar, errorDeValidacion } from "@/lib/core/validar";
import { paresDelGrupo } from "@/lib/core/duplicadosDeProveedor";

/**
 * Declarar que un grupo de `/compras/proveedores/duplicados` son empresas
 * distintas, y deshacerlo.
 *
 * `POST /api/compras/proveedores/duplicados/descartar` — sólo admin.
 * `DELETE` del mismo — sólo admin.
 *
 * Body de los dos: `{ "ids": ["<uuid>", …], "motivo"?: "…" }`.
 *
 * ── POR QUÉ ESTO EXISTE ─────────────────────────────────────
 *
 * Porque el parecido de nombre es una sospecha y a veces la respuesta es que
 * no. Al 30/11/2026, terminada la limpieza que llevó el padrón de 484 a 331
 * fichas, los nueve grupos que quedaban en pantalla no eran duplicados:
 * «PAGANO» y «PAGANO Y KOPAITICH SRL» son dos CUIT, «EXPRESO 7400» y
 * «LOGISTICA VW SA» son dos empresas, y tres son celdas que nombraban a
 * varios proveedores. Sin esto la pantalla no puede llegar a cero, y una
 * pantalla que nunca llega a cero deja de leerse — con lo cual el duplicado
 * de verdad que aparezca el mes que viene queda abajo de los mismos nueve.
 *
 * ── POR QUÉ GUARDA PARES Y NO «EL GRUPO» ────────────────────
 *
 * El grupo no es estable: `nombresParecidos()` lo arma encadenando desde un
 * ancla, así que una ficha nueva puede partirlo o fundirlo con otro. El par
 * (A, B) quiere decir siempre lo mismo. La consecuencia buscada es que un
 * grupo vuelve a aparecer cuando entra un miembro nuevo, porque sus pares
 * nuevos no los juzgó nadie. El porqué completo está en el encabezado de la
 * migración `20261130094440` y en `sinLosDescartados`.
 *
 * ── NO SE AUDITA, A PROPÓSITO ───────────────────────────────
 *
 * `auditoria` es para lo que no se deshace. Esto se deshace con el `DELETE`
 * de acá mismo, que la pantalla ofrece al lado de cada grupo escondido. Quién
 * y cuándo quedan igual, en las columnas de la propia tabla.
 */

const Cuerpo = z.object({
  ids: z
    .array(z.string().uuid("Cada id tiene que ser un uuid."))
    .min(2, "Hacen falta al menos dos fichas para decir que no son la misma."),
  motivo: z.string().trim().max(500).optional(),
});

/** Los pares del grupo, ya ordenados como los guarda la tabla. */
function paresParaGuardar(ids: string[]): { proveedor_a: string; proveedor_b: string }[] {
  // `paresDelGrupo` ya devuelve el menor primero, que es lo que pide el
  // `check (proveedor_a < proveedor_b)` de la migración.
  return paresDelGrupo([...new Set(ids)]).map((par) => {
    const [a, b] = par.split("|");
    return { proveedor_a: a, proveedor_b: b };
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  const leido = validar(Cuerpo, await request.json().catch(() => null));
  if (!leido.ok) return errorDeValidacion(leido.problemas);

  const { data: { user } } = await supabase.auth.getUser();
  const admin = createAdminClient();

  const pares = paresParaGuardar(leido.datos.ids).map((p) => ({
    ...p,
    motivo: leido.datos.motivo || null,
    creado_por: user?.id ?? null,
  }));

  /*
   * `ignoreDuplicates` porque descartar dos veces el mismo grupo no es un
   * error: es alguien que apretó dos veces, o dos grupos que comparten un par
   * porque el padrón cambió en el medio.
   */
  const { error } = await admin
    .from("proveedores_no_son_el_mismo")
    .upsert(pares, { onConflict: "proveedor_a,proveedor_b", ignoreDuplicates: true });

  if (error) {
    // El texto de Postgres va tal cual: si la migración todavía no se aplicó,
    // lo que hay que leer es «relation does not exist» y no una traducción.
    return NextResponse.json(
      { error: `No se pudo guardar que son distintos: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, pares: pares.length });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  const leido = validar(Cuerpo, await request.json().catch(() => null));
  if (!leido.ok) return errorDeValidacion(leido.problemas);

  const admin = createAdminClient();
  const pares = paresParaGuardar(leido.datos.ids);

  /*
   * De a uno y no con un `.in()`: la condición es sobre **el par** y un
   * `.in("proveedor_a", …).in("proveedor_b", …)` borraría el producto
   * cartesiano, o sea pares que nadie nombró. Son dos o tres por grupo.
   */
  let borrados = 0;
  for (const par of pares) {
    const { error, count } = await admin
      .from("proveedores_no_son_el_mismo")
      .delete({ count: "exact" })
      .eq("proveedor_a", par.proveedor_a)
      .eq("proveedor_b", par.proveedor_b);
    if (error) {
      return NextResponse.json(
        { error: `No se pudo volver a mostrar el grupo: ${error.message}` },
        { status: 500 }
      );
    }
    borrados += count ?? 0;
  }

  return NextResponse.json({ ok: true, borrados });
}
