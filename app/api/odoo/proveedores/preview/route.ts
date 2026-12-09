import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { es_admin_check } from "@/lib/core/route-utils";
import { traerTodo } from "@/lib/core/paginado";
import { buscarLeer, avisoDeCredencialesFaltantes, hayCredencialesOdoo } from "@/lib/odoo/client";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  cruzarProveedores, contarLoEscrito, contarMotivos, filasParaGuardar,
  losQueSiguenSinEnlace, repartirElCruce,
} from "@/lib/odoo/proveedores";
import type { EnlaceExistente, PartnerDeOdoo, ProveedorSdG } from "@/lib/odoo/proveedores";

/**
 * Qué pasaría si enlazáramos el padrón de proveedores con Odoo.
 * GET /api/odoo/proveedores/preview — sólo admin.
 *
 * **No escribe nada**, ni en Odoo ni en Supabase. Es un ensayo: muestra cuántos
 * enlazarían, cuántos quedarían afuera y por qué motivo, para poder revisarlo
 * antes de guardar una sola fila.
 *
 * Existe por una razón concreta: el 51% de los proveedores del SdG no tiene CUIT
 * y no se puede cruzar, y la tentación de resolverlos "por nombre parecido" es
 * exactamente el error que no se nota nunca. Que la decisión sea visible antes de
 * ejecutarse es más importante acá que en cualquier otra parte de la sync.
 */

export const maxDuration = 60;

export async function GET() {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  if (!hayCredencialesOdoo()) {
    return NextResponse.json(
      { error: avisoDeCredencialesFaltantes() },
      { status: 503 }
    );
  }

  try {
    // El padrón del SdG. `traerTodo` porque PostgREST corta en 1000 sin avisar y
    // este padrón crece: hoy son 287, pero el corte no se notaría.
    const delSdG = await traerTodo<ProveedorSdG>((desde, hasta) =>
      supabase.from("proveedores").select("id, nombre, cuit").range(desde, hasta)
    );

    /*
     * Los de Odoo, de las dos empresas. `supplier_rank > 0` es cómo Odoo marca a
     * un contacto como proveedor —no hay una bandera booleana—, y `company_id`
     * viene siempre porque un partner con empresa vacía es compartido por las dos
     * y eso cambia a qué empresa corresponde el enlace.
     */
    const deOdoo = await buscarLeer<PartnerDeOdoo>(
      "res.partner",
      [["supplier_rank", ">", 0]],
      ["name", "vat", "company_id"],
      { limite: 2000, orden: "name asc" }
    );

    const cruce = cruzarProveedores(delSdG, deOdoo);

    /*
     * Lo que el guardado va a saltear por estar hecho a mano, y lo que ya tiene
     * enlace pese a no emparejar por CUIT. Se calcula con las mismas funciones
     * que usa el POST: una vista previa que promete enlazar algo que el guardado
     * va a respetar miente por el otro lado.
     *
     * Lee con el cliente admin para mirar exactamente lo mismo que el POST, que
     * ya lo usa para escribir. No es que haga falta: `proveedores_odoo` y
     * `empresas` son de lectura abierta a cualquier autenticado
     * (`proveedores_odoo_select … using (true)` de la migración
     * `20260903091434`, y `empresas_select` de la 002), y de hecho la lista de
     * `/compras/proveedores` las lee con la sesión. Acá el admin no ensancha
     * nada; la ruta ya exigió admin de todos modos.
     */
    const admin = createAdminClient();
    const [{ data: empresas }, aMano] = await Promise.all([
      admin.from("empresas").select("id, odoo_company_id"),
      traerTodo<EnlaceExistente>((desde, hasta) =>
        admin
          .from("proveedores_odoo")
          .select("proveedor_id, empresa_id, odoo_partner_id, enlazado_a_mano")
          .order("proveedor_id")
          .order("empresa_id")
          .range(desde, hasta)
      ),
    ]);
    const empresaPorOdoo = new Map<number, string>();
    for (const e of empresas ?? []) {
      if (e.odoo_company_id !== null) empresaPorOdoo.set(e.odoo_company_id, e.id);
    }
    const nombreDe = new Map(delSdG.map((p) => [p.id, p.nombre]));
    const propuestas = filasParaGuardar(cruce, empresaPorOdoo).filas;
    const { aEscribir, respetadasAMano, chocaronConOtro } = repartirElCruce(
      propuestas,
      aMano,
      (id) => nombreDe.get(id)
    );

    const escribirian = contarLoEscrito(aEscribir);

    /*
     * «Quedarían sin enlace» es una afirmación sobre el estado y no sobre este
     * cruce: el que ya tiene fila —porque lo enlazó una persona— no queda
     * afuera, aunque su CUIT siga sin emparejar. Ver `losQueSiguenSinEnlace`.
     */
    const siguenSinEnlace = losQueSiguenSinEnlace(cruce.sinEnlazar, aMano);
    const porMotivo = contarMotivos(siguenSinEnlace);

    return NextResponse.json({
      padrones: { sdg: delSdG.length, odoo: deOdoo.length },
      resultado: {
        // Unidad: proveedores que quedarían con algún enlace escrito. Los
        // respetados y los que chocan ya no cuentan acá.
        enlazarian: escribirian.proveedores,
        deEsos_enLasDosEmpresas: escribirian.enLasDosEmpresas,
        // Unidad: enlaces (proveedor x empresa). propuestos = escribirian +
        // respetadasAMano + chocaronConOtro.length, y el guardado dice lo mismo.
        propuestos: propuestas.length,
        enlacesQueSeEscribirian: escribirian.enlaces,
        quedarianAfuera: siguenSinEnlace.length,
        porMotivo,
        cuitRepetidoEnSdG: cruce.cuitRepetidoEnSdG.length,
        // `enlazarian` cuenta lo propuesto; de esto, el guardado no escribe lo
        // respetado ni lo que choca.
        respetadasAMano,
        chocaronConOtro,
        // Proveedores que existen en Odoo y no en el padrón del SdG. No es un
        // error: puede ser el camino inverso (traerlos), pero conviene saberlo.
        partnersHuerfanos: cruce.partnersHuerfanos,
      },
      // Muestras cortas para poder mirar los casos con los ojos, no sólo
      // contarlos. Salen de `siguenSinEnlace` y no de `cruce.sinEnlazar`: una
      // muestra que nombre a alguien ya enlazado manda a revisar lo que no está
      // roto, y además no sumaría con los conteos de arriba.
      muestras: {
        enlaces: cruce.enlaces.slice(0, 5),
        enDosEmpresas: cruce.enlaces.filter((e) => e.partners.length > 1).slice(0, 3),
        cuitInvalido: siguenSinEnlace.filter((s) => s.motivo === "cuit invalido").slice(0, 10),
        noEstaEnOdoo: siguenSinEnlace.filter((s) => s.motivo === "no esta en odoo").slice(0, 10),
        sinCuit: siguenSinEnlace.filter((s) => s.motivo === "sin cuit").slice(0, 10),
        cuitRepetidoEnSdG: cruce.cuitRepetidoEnSdG.slice(0, 5),
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
