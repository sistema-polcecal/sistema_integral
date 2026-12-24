import type { SupabaseClient } from "@supabase/supabase-js";
import { traerTodo } from "@/lib/core/paginado";
import { evaluarMuestra } from "@/lib/calidad/ensayos/limites";
import type { Muestra, Retenido } from "@/lib/calidad/ensayos/types";
import { determinacionesFuera, resumenDelDesvio } from "./desvio";
import { ventanaDe } from "./muestrasCercanas";
import type { NoConformidad } from "./types";

/**
 * Las columnas de una no conformidad, literales.
 *
 * La cadena va escrita acá y repetida en las dos lecturas en vez de vivir en
 * una constante: **un `select()` armado en una variable pierde la inferencia
 * de tipos de Supabase**, y entonces un campo que no existe no lo nota nadie
 * hasta que la pantalla muestra `undefined`.
 */

export async function traerNoConformidades(supabase: SupabaseClient): Promise<NoConformidad[]> {
  return traerTodo<NoConformidad>((desde, hasta) =>
    supabase
      .from("calidad_no_conformidades")
      .select(
        "id, numero, origen, muestra_id, producto_id, cliente, remito, fecha_carga, descripcion, detectada_el, que_se_hizo, respondida_el, estado, cerrada_el, cerrada_por, cargada_por, cargada_en, actualizada_por, actualizada_en"
      )
      .order("detectada_el", { ascending: false })
      .order("numero", { ascending: false })
      .range(desde, hasta)
  );
}

export async function traerNoConformidad(
  supabase: SupabaseClient,
  id: string
): Promise<NoConformidad | null> {
  const { data } = await supabase
    .from("calidad_no_conformidades")
    .select(
      "id, numero, origen, muestra_id, producto_id, cliente, remito, fecha_carga, descripcion, detectada_el, que_se_hizo, respondida_el, estado, cerrada_el, cerrada_por, cargada_por, cargada_en, actualizada_por, actualizada_en"
    )
    .eq("id", id)
    .maybeSingle();
  return (data as NoConformidad | null) ?? null;
}

/**
 * Las muestras de ese producto alrededor de esa fecha.
 *
 * Es la mitad del cruce que **sí** se puede hacer: acá los dos lados son el
 * mismo catálogo. El otro —remito, cliente, despacho— no, y por eso esos tres
 * campos son texto suelto (ver el encabezado de la migración).
 *
 * La ventana es de ±3 días y no el día exacto: con el día exacto una de cada
 * tres quejas no encontraría nada.
 */
export async function muestrasDeLaVentana(
  supabase: SupabaseClient,
  productoId: string,
  fecha: string
): Promise<Muestra[]> {
  const v = ventanaDe(fecha);
  return traerTodo<Muestra>((desde, hasta) =>
    supabase
      .from("calidad_ensayos_muestras")
      .select(
        "id, fecha, producto_id, observaciones, materia_prima, humedad_p_recipiente, humedad_p_inicial, humedad_p_final, peso_vol_gramos, peso_vol_volumen_cc, cal_util_ml_acido, cal_util_peso_muestra_g, granulometria_peso_muestra_g, cargado_por, cargado_en, actualizado_por, actualizado_en"
      )
      .eq("producto_id", productoId)
      .gte("fecha", v.desde)
      .lte("fecha", v.hasta)
      .order("fecha", { ascending: false })
      .range(desde, hasta)
  );
}

/**
 * Las muestras que se fueron de límite y todavía no tienen registro.
 *
 * **Es lo que reemplaza al backfill, y por eso existe.** Cuando se carguen los
 * límites —hoy hay 8 sobre 93 pares (producto, determinación)— muestras ya
 * cargadas van a pasar a estar fuera de límite. Crearles la fila a todas de
 * golpe metería al registro decenas de no conformidades abiertas que nadie
 * miró; en vez de eso la pantalla las lista y alguien las abre de a una.
 *
 * El dato existe sin guardar nada: el «fuera de límite» ya se calcula en vivo
 * con `evaluarMuestra`, la misma del listado y del formulario.
 */
export async function muestrasFueraSinRegistro(
  supabase: SupabaseClient,
  muestras: Muestra[],
  retenidos: Retenido[],
  limites: Parameters<typeof evaluarMuestra>[2]
): Promise<{ muestra: Muestra; resumen: string }[]> {
  const yaTienen = new Set(
    (
      await traerTodo<{ muestra_id: string | null }>((desde, hasta) =>
        supabase
          .from("calidad_no_conformidades")
          .select("muestra_id")
          .not("muestra_id", "is", null)
          .range(desde, hasta)
      )
    ).map((f) => f.muestra_id)
  );

  const porMuestra = new Map<string, Retenido[]>();
  for (const r of retenidos) {
    const suyos = porMuestra.get(r.muestra_id);
    if (suyos) suyos.push(r);
    else porMuestra.set(r.muestra_id, [r]);
  }

  const sueltas: { muestra: Muestra; resumen: string }[] = [];
  for (const muestra of muestras) {
    if (yaTienen.has(muestra.id)) continue;
    const evaluada = evaluarMuestra(muestra, porMuestra.get(muestra.id) ?? [], limites);
    if (!evaluada.hayFueraDeLimite) continue;
    const fuera = determinacionesFuera(
      evaluada,
      limites.filter((l) => l.producto_id === muestra.producto_id)
    );
    if (fuera.length === 0) continue;
    sueltas.push({ muestra, resumen: resumenDelDesvio(fuera) });
  }
  return sueltas;
}
