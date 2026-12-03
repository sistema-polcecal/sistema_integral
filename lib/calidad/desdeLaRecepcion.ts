import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarLeer } from "@/lib/odoo/client";
import { exportarMovimiento } from "./espejo";

/**
 * El camión que Despacho acaba de pesar, anotado en el stock de Calidad.
 *
 * **ÉSTE ES TODO EL MECANISMO ANTI-DUPLICADO** entre los dos caminos por los que
 * una entrada llega al libro. La recepción guarda el movimiento con el
 * `odoo_purchase_line_id` de la línea que ella misma acaba de crear; cuando el
 * cron pase por esa misma línea, el índice único la frena. No hay cruce por
 * fecha, proveedor y cantidad — que es justo el cruce que en la planilla vieja
 * se corrió un camión tres días seguidos en noviembre de 2025.
 *
 * Vive en `lib/calidad/` y no en `lib/despacho/` a propósito: Despacho no tiene
 * por qué conocer la forma de las tablas de Calidad. Lo llama y sigue.
 *
 * **Nunca lanza y nunca bloquea el cierre de la recepción.** Hay un camión
 * afuera esperando el papel. Devuelve el aviso, y quien la llama
 * —`anotarYRecordar()` de `lib/despacho/recepcionAlStock.ts`— lo deja escrito
 * en `despacho_recepciones.stock_error` para que se pueda reintentar desde la
 * pantalla de recepciones.
 *
 * **OJO, QUE ACÁ HABÍA UNA PROMESA QUE DEJÓ DE SER CIERTA.** Hasta el
 * 03/12/2026 este encabezado decía que «el stock puede esperar a la próxima
 * corrida del cron». Eso valía hasta el 13/10/2026, cuando
 * `sincronizarCarbonillaConOdoo` se reemplazó por `controlarContraOdoo`, que
 * compara contra Odoo y **no inserta ni borra nada**. Desde entonces no hay
 * ninguna corrida que levante un camión que no entró: si no queda anotado acá,
 * no queda en ningún lado.
 *
 * Spec: docs/superpowers/specs/2026-09-16-calidad-stock-de-carbonilla-design.md
 */

export interface RecepcionParaElStock {
  recepcionId: string;
  /** El proveedor del núcleo, como lo guarda la recepción. */
  proveedorId: string;
  odooPurchaseOrderId: number;
  odooPurchaseName: string | null;
  /** `YYYY-MM-DD`, la del papel. */
  fecha: string;
  /** El neto pesado, en toneladas y positivo. */
  toneladas: number;
  cargadoPor: string | null;
}

export async function anotarLaRecepcionEnElStock(
  admin: SupabaseClient,
  d: RecepcionParaElStock
): Promise<{ aviso: string | null }> {
  try {
    // Quién es este proveedor para Calidad. Primero por el enganche con el
    // núcleo; si no está —y son nueve de trece— por el partner de Odoo, que es
    // la identidad de verdad del carbonillero.
    const { data: porNucleo } = await admin
      .from("calidad_carbonilleros")
      .select("id, carbon, activo")
      .eq("proveedor_id", d.proveedorId)
      .eq("activo", true)
      .maybeSingle<{ id: string; carbon: string; activo: boolean }>();

    let carbonillero = porNucleo;

    if (!carbonillero) {
      const { data: vinculos } = await admin
        .from("proveedores_odoo")
        .select("odoo_partner_id")
        .eq("proveedor_id", d.proveedorId);

      const partners = (vinculos ?? []).map((v) => v.odoo_partner_id as number);
      if (partners.length) {
        const { data: porPartner } = await admin
          .from("calidad_carbonilleros")
          .select("id, carbon, activo")
          .in("odoo_partner_id", partners)
          .eq("activo", true)
          .maybeSingle<{ id: string; carbon: string; activo: boolean }>();
        carbonillero = porPartner;
      }
    }

    // NO SE INVENTA. Sin carbonillero declarado no se sabe el tipo de carbón, y
    // el tipo es lo único que no se puede deducir de ningún lado. La recepción
    // se cierra igual, el motivo queda en `stock_error` y se declara el
    // carbonillero —`scripts/declarar-carbonilleros-de-recepcion.mts` dice
    // quiénes llegan y quiénes no— antes de reintentar.
    if (!carbonillero) {
      return {
        aviso:
          "La recepción se cerró, pero este proveedor no está declarado como carbonillero, " +
          "así que el camión todavía no entró al stock de Calidad.",
      };
    }

    /*
     * ¿ESTE CAMIÓN YA ESTÁ? Se pregunta ANTES de ir a Odoo, y el orden importa.
     *
     * Un reintento llega acá con el movimiento ya creado cuando lo que falló
     * fue la escritura en la planilla. Si primero se contaran las líneas de la
     * orden, una orden a la que Compras le agregó el FLETE —7 de las 577 del
     * año lo tienen— contestaría «tiene 2 líneas y no una, así que el camión no
     * entró», que es **falso**: el camión está. Y además pisaría el motivo
     * verdadero, que era el de Google, con uno inventado — justo lo que
     * significa que un diagnóstico que no se distingue de otro no es un
     * diagnóstico.
     *
     * Se busca por `despacho_recepcion_id`, que es de esta recepción y no
     * depende de cuántas líneas tenga la orden hoy.
     */
    const { data: yaEsta } = await admin
      .from("calidad_movimientos")
      .select("id, sheets_fila")
      .eq("despacho_recepcion_id", d.recepcionId)
      .maybeSingle<{ id: string; sheets_fila: number | null }>();

    let guardado = yaEsta;

    if (!guardado) {
      // El id de LA LÍNEA, que es la clave: 7 de 577 órdenes del año tienen
      // dos. Se pide la del producto que la orden lleva, que es una sola.
      const lineas = await buscarLeer<{ id: number }>(
        "purchase.order.line",
        [["order_id", "=", d.odooPurchaseOrderId]],
        ["id"],
        { limite: 5, orden: "id asc" }
      );
      if (lineas.length !== 1) {
        return {
          aviso:
            `La recepción se cerró, pero la orden ${d.odooPurchaseName ?? d.odooPurchaseOrderId} ` +
            `tiene ${lineas.length} líneas en Odoo y no una, así que no se sabe cuál es este ` +
            "camión y no entró al stock. Hay que cargarlo a mano en Calidad.",
        };
      }

      const { error } = await admin.from("calidad_movimientos").upsert(
        {
          fecha: d.fecha,
          tipo: "entrada",
          carbon: carbonillero.carbon,
          toneladas: d.toneladas,
          carbonillero_id: carbonillero.id,
          origen: "recepcion",
          odoo_purchase_line_id: lineas[0].id,
          odoo_purchase_name: d.odooPurchaseName,
          despacho_recepcion_id: d.recepcionId,
          cargado_por: d.cargadoPor,
        },
        { onConflict: "odoo_purchase_line_id", ignoreDuplicates: true }
      );
      if (error) {
        return {
          aviso: `La recepción se cerró, pero el stock de Calidad no se movió: ${error.message}`,
        };
      }

      // HAY QUE ESCRIBIRLO EN LA PLANILLA EN EL MISMO PASO, o el camión entra
      // dos veces. Desde el 13/10/2026 la planilla manda sobre el libro: un
      // movimiento sin `sheets_fila` lo vuelve a crear la próxima lectura
      // cuando alguien anote ese mismo camión allá.
      const { data: recien } = await admin
        .from("calidad_movimientos")
        .select("id, sheets_fila")
        .eq("odoo_purchase_line_id", lineas[0].id)
        .maybeSingle<{ id: string; sheets_fila: number | null }>();
      guardado = recien;
    }

    if (!guardado) {
      return { aviso: "La recepción se cerró, pero no se encontró el movimiento para exportarlo." };
    }
    if (guardado.sheets_fila !== null) return { aviso: null };

    const { aviso } = await exportarMovimiento(admin, guardado.id);
    if (aviso) {
      return {
        aviso:
          `${aviso} Hasta que se escriba, ese camión puede entrar dos veces: ` +
          "la planilla manda y este movimiento todavía no tiene su fila.",
      };
    }

    return { aviso: null };
  } catch (e) {
    // Que Odoo no conteste al leer la línea no puede voltear una recepción que
    // ya está cerrada y con su orden creada.
    return {
      aviso:
        "La recepción se cerró, pero no se pudo anotar en el stock de Calidad: " +
        (e instanceof Error ? e.message : String(e)),
    };
  }
}
