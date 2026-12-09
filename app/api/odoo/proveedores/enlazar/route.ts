import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { es_admin_check } from "@/lib/core/route-utils";
import { traerTodo } from "@/lib/core/paginado";
import { buscarLeer, avisoDeCredencialesFaltantes, hayCredencialesOdoo } from "@/lib/odoo/client";
import {
  cruzarProveedores, contarLoEscrito, contarMotivos, filasParaGuardar,
  losQueSiguenSinEnlace, repartirElCruce,
} from "@/lib/odoo/proveedores";
import type { EnlaceExistente, FilaDeEnlace, PartnerDeOdoo, ProveedorSdG } from "@/lib/odoo/proveedores";

/**
 * Guardar los enlaces proveedor del SdG ↔ partner de Odoo.
 * `POST /api/odoo/proveedores/enlazar` — sólo admin.
 *
 * Escribe en Supabase, **no en Odoo**. Lo que hace es persistir el cruce que
 * `/api/odoo/proveedores/preview` deja ver primero: por eso son dos rutas y no
 * una con un parámetro. Sin estos enlaces no hay `partner_id`, y sin
 * `partner_id` no hay orden de compra posible.
 *
 * Sólo enlaza lo que se puede afirmar por CUIT. Los que no —sin CUIT, con CUIT
 * que no está en Odoo, o con CUIT repetido en el padrón del SdG— se cuentan y se
 * informan, y no se enlazan por nombre parecido. Nunca.
 */

export const maxDuration = 120;

export async function POST() {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  if (!hayCredencialesOdoo()) {
    return NextResponse.json(
      { error: avisoDeCredencialesFaltantes() },
      { status: 503 }
    );
  }

  const admin = createAdminClient();

  try {
    const [delSdG, deOdoo, { data: empresas }, aMano] = await Promise.all([
      traerTodo<ProveedorSdG>((desde, hasta) =>
        admin.from("proveedores").select("id, nombre, cuit").range(desde, hasta)
      ),
      buscarLeer<PartnerDeOdoo>("res.partner", [["supplier_rank", ">", 0]], [
        "name",
        "vat",
        "company_id",
      ], { limite: 2000, orden: "name asc" }),
      admin.from("empresas").select("id, nombre, odoo_company_id"),
      // Lo que ya hay: lo hecho a mano no se pisa y cualquier partner ya tomado
      // es un choque. `traerTodo` porque el corte de 1000 no avisa.
      traerTodo<EnlaceExistente>((desde, hasta) =>
        admin
          .from("proveedores_odoo")
          .select("proveedor_id, empresa_id, odoo_partner_id, enlazado_a_mano")
          .order("proveedor_id")
          .order("empresa_id")
          .range(desde, hasta)
      ),
    ]);

    // Odoo habla de ids de `res.company`; el SdG, de uuids de `empresas`.
    const empresaPorOdoo = new Map<number, string>();
    for (const e of empresas ?? []) {
      if (e.odoo_company_id !== null) empresaPorOdoo.set(e.odoo_company_id, e.id);
    }
    const todasLasEmpresas = [...empresaPorOdoo.values()];

    if (!todasLasEmpresas.length) {
      return NextResponse.json(
        {
          error:
            "Ninguna empresa tiene odoo_company_id. Falta correr la migración que llena el mapeo.",
        },
        { status: 409 }
      );
    }

    const cruce = cruzarProveedores(delSdG, deOdoo);

    // Las reglas de qué fila va por empresa —y cuál gana cuando hay un partner
    // compartido y otro propio— viven en `filasParaGuardar`, con sus tests.
    const propuestas = filasParaGuardar(cruce, empresaPorOdoo);
    const { empresaDesconocida, compartidoPisado } = propuestas;

    // Lo hecho a mano se saca antes de escribir y se cuenta, para que el modal
    // pueda decir «respeté N» en vez de «enlacé todo».
    const nombreDe = new Map(delSdG.map((p) => [p.id, p.nombre]));
    const { aEscribir: filas, respetadasAMano, chocaronConOtro } = repartirElCruce(
      propuestas.filas,
      aMano,
      (id) => nombreDe.get(id)
    );

    /*
     * De a lotes: son cientos de filas y un upsert gigante arma una petición que
     * PostgREST puede rechazar sin decir por qué. 200 es el mismo tamaño que usa
     * el resto del repo para los `.in()`.
     *
     * Un 23505 (el único `(empresa, partner)`) no tira el lote: choca una fila y
     * no las otras 199. Se reintenta ese lote fila por fila y las que chocan se
     * juntan para informarlas.
     */
    let guardadas = 0;
    // Lo escrito de verdad, fila a fila: de acá sale todo lo que se cuenta, no
    // de `cruce.enlaces`, que es lo propuesto.
    const escritas: FilaDeEnlace[] = [];
    for (let i = 0; i < filas.length; i += 200) {
      const lote = filas.slice(i, i + 200);
      const { error } = await admin
        .from("proveedores_odoo")
        .upsert(lote, { onConflict: "proveedor_id,empresa_id" });

      if (!error) {
        guardadas += lote.length;
        escritas.push(...lote);
        continue;
      }

      if (error.code !== "23505") {
        return NextResponse.json(
          {
            error: `Falló el lote que arranca en la fila ${i}: ${error.message}`,
            guardadasAntesDeFallar: guardadas,
          },
          { status: 500 }
        );
      }

      for (const fila of lote) {
        const { error: errorFila } = await admin
          .from("proveedores_odoo")
          .upsert(fila, { onConflict: "proveedor_id,empresa_id" });
        if (!errorFila) {
          guardadas++;
          escritas.push(fila);
        } else if (errorFila.code === "23505") {
          chocaronConOtro.push({
            proveedor: nombreDe.get(fila.proveedor_id) ?? fila.proveedor_id,
            partnerId: fila.odoo_partner_id,
          });
        } else {
          return NextResponse.json(
            {
              error: `Falló la fila de ${nombreDe.get(fila.proveedor_id) ?? fila.proveedor_id}: ${errorFila.message}`,
              guardadasAntesDeFallar: guardadas,
            },
            { status: 500 }
          );
        }
      }
    }

    /*
     * «Siguen sin enlace» es una afirmación sobre el estado y no sobre esta
     * corrida: los que ya tienen fila —los que enlazó una persona— se descuentan
     * con la misma función que usa la previa. Ver `losQueSiguenSinEnlace`.
     */
    const siguenSinEnlace = losQueSiguenSinEnlace(cruce.sinEnlazar, aMano);
    const porMotivo = contarMotivos(siguenSinEnlace);

    const escrito = contarLoEscrito(escritas);

    return NextResponse.json({
      guardadas,
      proveedoresEnlazados: escrito.proveedores,
      enLasDosEmpresas: escrito.enLasDosEmpresas,
      // Propuestos = guardadas + respetadasAMano + chocaronConOtro, todo en enlaces.
      propuestos: propuestas.filas.length,
      sinEnlazar: siguenSinEnlace.length,
      porMotivo,
      cuitRepetidoEnSdG: cruce.cuitRepetidoEnSdG.length,
      empresaDesconocida,
      // Cuántas veces un partner propio de la empresa le ganó al compartido.
      compartidoPisado,
      // Enlaces que el cruce no escribió porque los puso una persona.
      respetadasAMano,
      // Filas que querían un partner que ya es de otro proveedor.
      chocaronConOtro,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
