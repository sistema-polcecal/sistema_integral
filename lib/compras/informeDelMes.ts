/**
 * Arma el informe mensual de Compras leyendo la base.
 *
 * Las cuentas viven en `informeMensual.ts` y son puras; acá está lo único que
 * no se puede testear sin la base: de dónde sale cada fila. La separación es a
 * propósito y ya pagó — las definiciones se discuten contra los tests, no
 * contra una consulta.
 *
 * TRES COSAS QUE NO SE DEDUCEN LEYENDO LAS CONSULTAS
 *
 * 1. **Los dos embeds van con su FK explícita.** `compras_requerimientos`
 *    tiene dos caminos a `proveedores` —los invitados a cotizar ese pedido— y
 *    dos a `empresas` —un RI de AMBAS tiene una orden de Odoo por empresa—.
 *    Sin el FK, PostgREST contesta 300 PGRST201 y **falla la consulta entera**,
 *    algo que no atrapan ni los tests ni `tsc` ni el build. Los dos pares
 *    están en `lib/core/embedsAmbiguos.ts`.
 *
 * 2. **Va todo por `traerTodo`.** PostgREST corta en 1000 filas sin avisar, y
 *    un mes de carbonilla no llega pero el libro entero sí: son 5.000
 *    movimientos. Acá se filtra por mes antes, pero el paginado queda porque
 *    el día que alguien quiera el año entero no hay nada que recordar.
 *
 * 3. **El mes anterior se lee entero y sólo para comparar.** Es la columna
 *    «vs. mes anterior» de la tarjeta 2.1, y es la que el informe hecho a mano
 *    rotula mal: dice «vs. Septiembre» mientras compara con octubre. Acá el
 *    mes anterior se calcula y se nombra solo.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { sinLoQueNoAplica } from "@/lib/compras/informeRecortado";
import { traerTodo } from "@/lib/core/paginado";
import {
  resumenDelMes, porArea, porSector, porEmpresa, paretoDeProveedores, proveedoresHastaEl80,
  type RiParaInforme, type ResumenDelMes, type FilaAgrupada,
} from "@/lib/compras/informeMensual";

// Las cuentas de calendario viven en `mes.ts` para que `facturasDelMes.ts`
// las use sin cerrar un ciclo con este archivo. Se reexportan porque media
// docena de lugares ya las importaban de acá.
export { bordesDelMes, mesAnterior, nombreDelMes } from "@/lib/compras/mes";
import { bordesDelMes, mesAnterior, nombreDelMes } from "@/lib/compras/mes";
import { contarFacturasDeOdoo, type FacturasDelMes } from "@/lib/compras/facturasDelMes";
import { contarFacturasEnDrive } from "@/lib/compras/carpetaDeFacturas";
import { analisisPorArea, type AreasDelInforme } from "@/lib/compras/analisisPorArea";
import { completarCongelado, faltanLosCapitulosPorArea } from "@/lib/compras/congelado";
import {
  normalizarCarbonilla,
  normalizarEnvases,
  type FilaDeCarbonilla,
  type FilaDeEnvase,
} from "@/lib/compras/tablasAMano";
export type { FacturasDelMes };

/**
 * El nombre de un embed, venga como objeto o como array.
 *
 * PostgREST devuelve un objeto cuando la relación es muchos-a-uno, pero el
 * tipo que infiere el cliente de Supabase sin tipos generados dice array, y
 * los dos casos llegan acá. `lib/respaldo/celdas.ts` tiene el mismo ayudante;
 * no se importa de allá a propósito — Compras no debería depender de Respaldo
 * para leer un nombre, y el día que esto haga falta en un tercer módulo el
 * lugar es el núcleo y no uno de los dos.
 */
function nombreDelEmbed(embed: unknown): string | null {
  const uno = Array.isArray(embed) ? embed[0] : embed;
  const nombre = (uno as { nombre?: unknown } | null | undefined)?.nombre;
  return typeof nombre === "string" && nombre.trim() ? nombre : null;
}

async function leerRis(
  supabase: SupabaseClient,
  mes: string,
  areaIds?: string[]
): Promise<RiParaInforme[]> {
  const { desde, hasta } = bordesDelMes(mes);
  // La cadena del `select` va **literal** y no en una constante: armada en una
  // variable, Supabase pierde la inferencia de tipos y `tsc` la rechaza
  // entera. Es la regla de CLAUDE.md, y acá se ejerció.
  //
  // El filtro por área va **en la consulta y no sobre el resultado**: recortar
  // al final dejaría el gasto total y las variaciones sumados sobre todas las
  // áreas, que es la forma de que dos números del mismo informe dejen de
  // cerrar entre sí.
  const filas = await traerTodo<Record<string, unknown>>((d, h) => {
    const q = supabase
      .from("compras_requerimientos")
      .select(
        "nro_ri, fecha, estado_compra, estado_aprobacion, costo_iva, costo_envio, paga_ambas, compras_areas(nombre), compras_ubicaciones(nombre), empresas!empresa_id(nombre), proveedores!compras_requerimientos_proveedor_id_fkey(nombre)"
      )
      .gte("fecha", desde)
      .lt("fecha", hasta);
    return (areaIds ? q.in("area_id", areaIds) : q).range(d, h);
  });
  return filas.map((f) => ({
    nro_ri: Number(f.nro_ri),
    fecha: String(f.fecha),
    estado_compra: f.estado_compra as RiParaInforme["estado_compra"],
    estado_aprobacion: f.estado_aprobacion as RiParaInforme["estado_aprobacion"],
    costo_iva: (f.costo_iva as number | null) ?? null,
    costo_envio: (f.costo_envio as number | null) ?? null,
    area: nombreDelEmbed(f.compras_areas),
    ubicacion: nombreDelEmbed(f.compras_ubicaciones),
    empresa: nombreDelEmbed(f.empresas),
    paga_ambas: !!f.paga_ambas,
    proveedor: nombreDelEmbed(f.proveedores),
  }));
}

/** Lo que entró de carbonilla en el mes, por tipo de carbón. */
export interface CarbonillaDelMes {
  toneladas: number;
  camiones: number;
  por_carbon: { nombre: string; toneladas: number; camiones: number }[];
}

async function leerCarbonilla(supabase: SupabaseClient, mes: string): Promise<CarbonillaDelMes> {
  const { desde, hasta } = bordesDelMes(mes);
  const filas = await traerTodo<{ carbon: string | null; toneladas: number | null }>((d, h) =>
    supabase
      .from("calidad_movimientos")
      .select("carbon, toneladas")
      .eq("tipo", "entrada")
      .gte("fecha", desde)
      .lt("fecha", hasta)
      .range(d, h)
  );
  const acum = new Map<string, { toneladas: number; camiones: number }>();
  for (const f of filas) {
    // Cada entrada es un camión: así se cuenta del otro lado, en la
    // conciliación contra Odoo de `/calidad/conciliacion`.
    const k = f.carbon ?? "sin separar";
    const v = acum.get(k) ?? { toneladas: 0, camiones: 0 };
    v.toneladas += f.toneladas ?? 0;
    v.camiones++;
    acum.set(k, v);
  }
  return {
    toneladas: filas.reduce((s, f) => s + (f.toneladas ?? 0), 0),
    camiones: filas.length,
    por_carbon: [...acum]
      .sort((a, b) => b[1].toneladas - a[1].toneladas)
      .map(([nombre, v]) => ({ nombre, ...v })),
  };
}

/** Lo que entró de envases en el mes, por artículo. */
export interface EnvasesDelMes {
  unidades: number;
  por_articulo: { codigo: string; unidades: number }[];
}

async function leerEnvases(supabase: SupabaseClient, mes: string): Promise<EnvasesDelMes> {
  const { desde, hasta } = bordesDelMes(mes);
  const filas = await traerTodo<{ codigo: string | null; entrada: number | null }>((d, h) =>
    supabase
      .from("calidad_envases_movimientos")
      .select("codigo, entrada")
      .gte("fecha", desde)
      .lt("fecha", hasta)
      .range(d, h)
  );
  const acum = new Map<string, number>();
  for (const f of filas) {
    if (!f.entrada) continue;
    const k = f.codigo ?? "sin código";
    acum.set(k, (acum.get(k) ?? 0) + f.entrada);
  }
  return {
    unidades: [...acum.values()].reduce((s, v) => s + v, 0),
    por_articulo: [...acum].sort((a, b) => b[1] - a[1]).map(([codigo, unidades]) => ({ codigo, unidades })),
  };
}

/** Cuánto cambió un número contra el mes anterior, en porciento. */
export interface Variacion {
  anterior: number;
  /** Null cuando el mes anterior fue cero: no hay variación contra nada. */
  porcentaje: number | null;
}

const varia = (hoy: number, antes: number): Variacion => ({
  anterior: antes,
  porcentaje: antes ? ((hoy - antes) / antes) * 100 : null,
});

export interface InformeDelMes {
  mes: string;
  /** «noviembre de 2026», para el título. */
  mes_nombre: string;
  /** El mes con el que se compara, nombrado. El informe a mano lo rotula mal. */
  comparado_con: string;
  resumen: ResumenDelMes;
  variacion_gasto: Variacion;
  variacion_ri: Variacion;
  por_area: FilaAgrupada[];
  por_sector: FilaAgrupada[];
  por_empresa: FilaAgrupada[];
  pareto_proveedores: FilaAgrupada[];
  /**
   * Cuántos proveedores juntan el 80% del gasto, o **null si ninguno llega**.
   * En noviembre de 2026 el décimo llega a 77,3%: ahí el gasto estuvo MÁS
   * repartido, no menos, y la prosa tiene que decir otra frase.
   */
  proveedores_hasta_el_80: number | null;
  carbonilla: CarbonillaDelMes;
  envases: EnvasesDelMes;
  /**
   * Cuántas facturas se procesaron, medido por dos caminos que no se tocan:
   * las que Odoo tiene con fecha contable en el mes y los archivos de la
   * carpeta de Drive donde se descargan. Va con el arrastre —cuántas de las de
   * Odoo traen el papel de un mes anterior— porque sin él las dos cuentas no
   * son comparables y la resta acusa de un error que no hubo. Un `null` quiere
   * decir «no se pudo leer», que no es cero — ver `facturasDelMes.ts`.
   */
  facturas: FacturasDelMes;
  /**
   * El capítulo de cada área: su ficha, sus sectores y su propio Pareto, más
   * las que no dan para capítulo. Sale de los mismos RI que ya se leyeron,
   * así que no cuesta una consulta — ver `analisisPorArea.ts`.
   */
  areas: AreasDelInforme;
  /** Cuándo se calculó. En un borrador cambia cada vez que alguien lo abre. */
  calculado_el: string;
}

/**
 * `areaIds` recorta el informe a esas áreas de Compras, para quien tiene el
 * módulo limitado a secciones. Afecta **sólo a los requerimientos**: carbonilla
 * y envases no tienen área y se leen enteros — es
 * `sinLoQueNoAplica()`, en `informeRecortado.ts`, quien decide que en un
 * informe recortado esos dos no se muestren.
 */
export async function informeDelMes(
  supabase: SupabaseClient,
  mes: string,
  areaIds?: string[]
): Promise<InformeDelMes> {
  const anterior = mesAnterior(mes);
  const [ris, risAnterior, carbonilla, envases, facturasOdoo, facturasDrive] = await Promise.all([
    leerRis(supabase, mes, areaIds),
    // El mes anterior va con el MISMO filtro: comparar las áreas de uno contra
    // el total de la empresa daría una variación que no significa nada.
    leerRis(supabase, anterior, areaIds),
    leerCarbonilla(supabase, mes),
    leerEnvases(supabase, mes),
    // Las dos van en el mismo Promise.all que lo demás y no después: son
    // llamadas a otros sistemas, así que encadenarlas sumaría sus latencias
    // enteras al tiempo de la pantalla. Cada una se cae sola a `null` si su
    // sistema no contesta, sin voltear el informe.
    contarFacturasDeOdoo(mes),
    contarFacturasEnDrive(mes),
  ]);

  const resumen = resumenDelMes(ris);
  const antes = resumenDelMes(risAnterior);
  const pareto = paretoDeProveedores(ris);

  return {
    mes,
    mes_nombre: nombreDelMes(mes),
    comparado_con: nombreDelMes(anterior),
    resumen,
    variacion_gasto: varia(resumen.gasto_total, antes.gasto_total),
    variacion_ri: varia(resumen.ri_totales, antes.ri_totales),
    por_area: porArea(ris),
    por_sector: porSector(ris),
    por_empresa: porEmpresa(ris),
    pareto_proveedores: pareto,
    proveedores_hasta_el_80: proveedoresHastaEl80(pareto),
    carbonilla,
    envases,
    facturas: { odoo: facturasOdoo.total, drive: facturasDrive, arrastre: facturasOdoo.arrastre },
    areas: analisisPorArea(ris, risAnterior),
    calculado_el: new Date().toISOString(),
  };
}

/* ───────────── El informe con lo que escribió una persona ───────────── */

/**
 * El informe completo tal como lo ve la pantalla: los números más los textos.
 *
 * Lo usan la ruta y la pantalla, que es por qué vive acá y no en la ruta:
 * duplicar «de dónde salen los números y de dónde los textos» en dos lugares
 * es exactamente lo que después dice cosas distintas según por dónde se mire.
 */
export interface InformeParaPantalla {
  mes: string;
  emitido: boolean;
  revision: number;
  emitido_el: string | null;
  informe: InformeDelMes;
  /** Verdadero mientras el mes no se emitió: el número se recalculó recién. */
  provisorio: boolean;
  recomendaciones: string;
  nuevos_proveedores: string;
  observaciones_por_area: Record<string, string>;
  /*
   * Las dos tablas que no salen del sistema y carga una persona: carbonilla
   * por proveedor con su precio por tonelada, y el $/u ponderado de cada
   * envase. Van con los textos y no con el cálculo, porque eso es lo que son
   * —lo que alguien escribió—, y por lo mismo siguen la regla de los textos:
   * se leen del borrador. El porqué de cada una está en
   * `lib/compras/tablasAMano.ts`.
   */
  carbonilla_por_proveedor: FilaDeCarbonilla[];
  envases_precios: FilaDeEnvase[];
  revisiones: { revision: number; emitido_el: string | null }[];
  /**
   * Calculado sólo sobre las áreas de quien mira, porque tiene Compras
   * limitado a secciones. La pantalla lo dice y esconde lo que no aplica.
   */
  recortado: boolean;
  /**
   * La revisión que se está mirando se emitió antes de que el informe tuviera
   * capítulos por área, así que su cálculo congelado no los trae. La pantalla
   * lo dice en lugar de mostrar la sección vacía, que se leería como «este mes
   * no tuvo áreas». Ver `lib/compras/congelado.ts`.
   */
  sin_capitulos_por_area: boolean;
}

/**
 * Las áreas de Compras de un usuario. Vacío si no tiene ninguna.
 *
 * Un limitado sin áreas cargadas ve un informe en cero, y eso es correcto: no
 * hay un «todas» implícito. Filtrar por una lista vacía devuelve cero filas,
 * que es lo que corresponde — lo contrario sería abrirle el informe entero
 * justamente a quien no tiene área asignada.
 */
async function areasDelUsuario(supabase: SupabaseClient, usuarioId: string): Promise<string[]> {
  const { data } = await supabase
    .from("usuario_areas_compras")
    .select("area_id")
    .eq("usuario_id", usuarioId);
  return (data ?? []).map((f) => String((f as { area_id: unknown }).area_id));
}

/**
 * `limitadoDe` identifica a quien tiene Compras limitado a secciones: su
 * informe se recorta a sus áreas y **nunca se le sirve el congelado**.
 *
 * Lo segundo no es una precaución sino una necesidad: el congelado se calculó
 * sobre todas las áreas y desde su JSON no se puede recortar —no trae los RI
 * de vuelta, así que el gasto total seguiría siendo el de la empresa—. Para él
 * el informe se calcula siempre en vivo sobre lo suyo.
 */
export async function informeParaPantalla(
  supabase: SupabaseClient,
  mes: string,
  limitadoDe?: string
): Promise<InformeParaPantalla> {
  const { data } = await supabase
    .from("compras_informes_mensuales")
    .select(
      "revision, calculo, recomendaciones, nuevos_proveedores, observaciones_por_area, " +
        "carbonilla_por_proveedor, envases_precios, emitido_el"
    )
    .eq("mes", `${mes}-01`)
    .order("revision", { ascending: false });

  const filas = (data ?? []) as unknown as {
    revision: number;
    calculo: InformeDelMes | null;
    recomendaciones: string | null;
    nuevos_proveedores: string | null;
    observaciones_por_area: Record<string, string> | null;
    carbonilla_por_proveedor: unknown;
    envases_precios: unknown;
    emitido_el: string | null;
  }[];

  const emitida = filas.find((f) => f.revision > 0) ?? null;
  const borrador = filas.find((f) => f.revision === 0) ?? null;

  /*
   * Los textos salen del borrador si lo hay, y los números de la emisión. Es
   * la asimetría que hace al informe estable sin volverlo inmutable: lo que
   * alguien está escribiendo para la próxima revisión se ve enseguida, y los
   * números de la revisión publicada no se mueven.
   */
  const textos = borrador ?? emitida;

  /*
   * A un limitado se le calcula en vivo sobre sus áreas aunque el mes esté
   * emitido: ver arriba, el congelado no se puede recortar desde su JSON.
   * Por eso también queda `provisorio` para él — el número que ve no es el de
   * ninguna revisión publicada, y decir lo contrario sería mentirle.
   */
  /*
   * El congelado se completa antes de salir de acá: su JSON tiene la forma del
   * día en que se emitió, y la pantalla lee la de hoy. Sin esto, una revisión
   * anterior a un capítulo nuevo rompe la pantalla entera — pasó el
   * 24/12/2026 con `areas`.
   */
  const informe = limitadoDe
    ? sinLoQueNoAplica(await informeDelMes(supabase, mes, await areasDelUsuario(supabase, limitadoDe)))
    : emitida?.calculo
      ? completarCongelado(emitida.calculo)
      : await informeDelMes(supabase, mes);

  return {
    mes,
    emitido: !!emitida,
    revision: emitida?.revision ?? 0,
    emitido_el: emitida?.emitido_el ?? null,
    informe,
    recortado: !!limitadoDe,
    // A un limitado se le calcula en vivo, así que su informe nunca es viejo.
    sin_capitulos_por_area: !limitadoDe && faltanLosCapitulosPorArea(emitida?.calculo),
    provisorio: !emitida || !!limitadoDe,
    recomendaciones: textos?.recomendaciones ?? "",
    nuevos_proveedores: textos?.nuevos_proveedores ?? "",
    observaciones_por_area: textos?.observaciones_por_area ?? {},
    /*
     * A un limitado se le mandan vacías aunque su pantalla no las muestre:
     * son del mes entero y no se reparten por área, igual que las facturas,
     * así que viajar en el payload sería darle por el cable lo que la pantalla
     * le esconde.
     */
    carbonilla_por_proveedor: limitadoDe
      ? []
      : normalizarCarbonilla(textos?.carbonilla_por_proveedor),
    envases_precios: limitadoDe ? [] : normalizarEnvases(textos?.envases_precios),
    revisiones: filas
      .filter((f) => f.revision > 0)
      .map((f) => ({ revision: f.revision, emitido_el: f.emitido_el })),
  };
}
