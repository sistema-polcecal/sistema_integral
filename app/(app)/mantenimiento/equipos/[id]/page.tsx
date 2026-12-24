import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import { lecturaDeMantenimiento, nivelMantenimientoDe } from "@/lib/mantenimiento/auth";
import { sinPersonas } from "@/lib/mantenimiento/loQueVeElLimitado";
import EquipoDetalle from "./EquipoDetalle";
import { sectoresDePlanta } from "@/lib/mantenimiento/sectores";
import { traerTodo } from "@/lib/core/paginado";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { indicadoresDeLaPlanta } from "@/lib/mantenimiento/mtbfDatos";
import { confiabilidadDeLaFicha } from "@/lib/mantenimiento/mtbfVista";
import { rankingDeFallas, type OtConFalla } from "@/lib/mantenimiento/fallas";
import { ESTADO_CANCELADA } from "@/lib/mantenimiento/cancelacion";
import {
  costoDelEquipo,
  MATERIALES_DESDE,
  type MaterialesDeOdoo,
  type OrdenDeServicio,
  type OrdenDeTrabajo,
  type TarifaHora,
} from "@/lib/mantenimiento/costoEquipo";
import { leerGastoDeMantenimiento } from "@/lib/mantenimiento/gastoDeMantenimiento";
import { materialesPorAnioDe, materialesPorCuentaDe } from "@/lib/mantenimiento/costoPorMaquina";
import { hayCredencialesOdoo } from "@/lib/odoo/client";
import type { RequerimientoDelEquipo } from "./CostoDelEquipo";
import type { CicloDeLaFicha } from "./CicloDeOT";

export default async function EquipoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [lectura, nivel] = await Promise.all([
    lecturaDeMantenimiento(supabase, user.id),
    nivelMantenimientoDe(supabase, user.id),
  ]);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  const [{ data: equipo }, sectores, { data: historial }, indicadores, fallas] = await Promise.all([
    db
      .from("equipos")
      .select("*, sectores(id, nombre, empresas(id, nombre))")
      .eq("id", id)
      .single(),
    sectoresDePlanta(supabase, "id, nombre, codigo, empresas(id, nombre)"),
    db
      .from("equipos_status_log")
      .select("*, changed_by_user:changed_by(nombre, apellido)")
      .eq("equipment_id", id)
      .order("changed_at", { ascending: false })
      .limit(10),
    // La cuenta es de toda la planta: el MTBF de un equipo depende de los días
    // observados, que salen de la primera falla de cualquiera.
    // Es una tarjeta secundaria: si la lectura falla, la ficha de la máquina se
    // ve igual. Pero el fallo se devuelve como `null` y no como "sin fallas":
    // `confiabilidadDeLaFicha` lo convierte en "no se pudo calcular", que es lo
    // único verdadero.
    indicadoresDeLaPlanta(db, hoyEnArgentina()).catch((error: unknown) => {
      console.error("No se pudieron calcular los indicadores de la ficha del equipo", error);
      return null;
    }),
    // Las OT de este equipo donde alguien anoto una falla. `traerTodo` y no un
    // `.limit()`: PostgREST corta en 1000 sin avisar, y lo que se muestra es un
    // conteo — una pagina de mas o de menos cambiaria el numero.
    traerTodo<OtConFalla>((desde, hasta) =>
      db
        .from("ordenes_trabajo")
        .select("ot_number, fecha_ejecucion, falla_modo, falla_causa, falla_detalle")
        .eq("equipment_id", id)
        .or("falla_modo.not.is.null,falla_causa.not.is.null,falla_detalle.not.is.null")
        // El numero desempata: `fecha_ejecucion` sola no es unica y Postgres
        // ademas pone los nulos primero al ordenar descendente, asi que sin
        // esto dos corridas pueden devolver las mismas filas en otro orden.
        .order("fecha_ejecucion", { ascending: false })
        .order("ot_number", { ascending: false })
        .range(desde, hasta)
    ).catch((error: unknown) => {
      // Tarjeta secundaria: si falla la lectura, la ficha se ve igual.
      console.error("No se pudieron leer las fallas del equipo", error);
      return [] as OtConFalla[];
    }),
  ]);

  if (!equipo) notFound();

  const canEdit = nivel === "edicion" || nivel === "admin";

  // Un permiso limitado no ve costos: no se arma el bloque ni se consulta Odoo.
  // Un costo parcial sería peor, porque se lee como un costo más bajo.
  const costo = limitado
    ? null
    : await costoDeLaMaquina(supabase, id, equipo.sector_id, equipo.code, equipo.name);
  const ciclo = await elCicloDelEquipo(db, id);

  return (
    <EquipoDetalle
      equipo={equipo}
      sectores={sectores}
      historial={limitado ? sinPersonas(historial ?? []) : historial ?? []}
      canEdit={canEdit}
      limitado={limitado}
      costo={costo}
      confiabilidad={confiabilidadDeLaFicha(indicadores, id)}
      fallas={rankingDeFallas(fallas)}
      ciclo={ciclo}
    />
  );
}

/**
 * El ciclo de órdenes encadenadas de este equipo, con la orden que espera.
 *
 * Son dos consultas y no una porque la segunda depende del id de la primera, y
 * hoy hay cuatro ciclos en toda la planta: los otros 265 equipos pagan una
 * consulta que devuelve nada y no renderizan la sección.
 */
async function elCicloDelEquipo(
  supabase: SupabaseClient,
  equipmentId: string
): Promise<CicloDeLaFicha | null> {
  const { data } = await supabase
    .from("mant_ciclos_de_ot")
    // La cadena va **literal**: armada en una variable o concatenada, Supabase
    // pierde la inferencia y todo lo de abajo pasa a ser `GenericStringError`.
    .select("id, repeticiones, desde, vuelta_desde, madre:tarea_madre_id(nombre, componente), hija:tarea_hija_id(nombre, componente, periodo_dias)")
    .eq("equipment_id", equipmentId)
    .eq("activo", true)
    .maybeSingle();

  if (!data) return null;

  const madre = data.madre as unknown as { nombre: string; componente: string } | null;
  const hija = data.hija as unknown as
    { nombre: string; componente: string; periodo_dias: number | null } | null;
  if (!madre || !hija) return null;

  // La que está esperando: ni hecha ni cancelada. Tiene que decir lo mismo que
  // el filtro de `ciclos/[id]/reiniciar`, que es el que decide cuál es la viva:
  // si los dos no coinciden, la ficha muestra una orden que el reinicio no ve.
  const { data: vivas } = await supabase
    .from("ordenes_trabajo")
    .select("ot_number, ciclo_vuelta, fecha_ejecucion")
    .eq("ciclo_id", data.id)
    .not("estado", "in", `(REALIZADO,${ESTADO_CANCELADA})`)
    .limit(1);

  return {
    id: data.id,
    repeticiones: data.repeticiones,
    desde: data.desde,
    vuelta_desde: data.vuelta_desde,
    tareaMadre: madre.nombre,
    tareaHija: hija.nombre,
    componente: hija.componente,
    periodoDias: hija.periodo_dias,
    viva: (vivas ?? [])[0] ?? null,
  };
}

/**
 * Lo que cuesta tener esta máquina: materiales, terceros y trabajo propio.
 *
 * Los materiales llegan por el catálogo de ubicaciones y no por el
 * requerimiento —la 019 movió el enlace ahí—, así que son dos consultas:
 * primero qué ubicaciones son esta máquina, después qué se pidió para ellas.
 * Las otras dos fuentes apuntan al equipo directamente.
 *
 * `compras_requerimientos` se lee con `select` abierto a cualquier autenticado
 * (policy `compras_req_select`), así que esto anda para alguien que sólo tenga
 * Mantenimiento.
 */
async function costoDeLaMaquina(
  supabase: Awaited<ReturnType<typeof createClient>>,
  equipoId: string,
  sectorId: string | null,
  codigoDelEquipo: string | null,
  nombreDelEquipo: string | null
) {
  const [{ data: ubicaciones }, { data: tarifas }, sectorConCompras] = await Promise.all([
    supabase.from("compras_ubicaciones").select("id").eq("equipo_id", equipoId),
    supabase
      .from("mantenimiento_tarifas_hora")
      .select("valor, vigente_desde")
      .order("vigente_desde", { ascending: false }),
    sectorId ? sectorTieneCompras(supabase, sectorId) : Promise.resolve(null),
  ]);

  const ids = (ubicaciones ?? []).map((u) => u.id as string);

  // Paginado porque PostgREST corta en 1000 sin avisar. Acá son decenas, pero
  // la regla del repo es no confiar en que una tabla es chica.
  const requerimientos = ids.length
    ? await traerTodo<RequerimientoDelEquipo>((desde, hasta) =>
        supabase
          .from("compras_requerimientos")
          .select("id, nro_ri, descripcion, costo_iva, fecha_pedido, fecha")
          .in("ubicacion_id", ids)
          .order("nro_ri", { ascending: false })
          .range(desde, hasta)
      )
    : [];

  const [{ data: ordenesServicio }, { data: ordenesTrabajo }] = await Promise.all([
    supabase
      .from("ordenes_servicio")
      .select("costo, fecha")
      .eq("equipment_id", equipoId),
    supabase
      .from("ordenes_trabajo")
      .select("horas, operario_1, operario_2, operario_3, contratista, fecha_ejecucion, fecha_cierre, fecha")
      .eq("equipment_id", equipoId),
  ]);

  const tarifasCargadas = (tarifas ?? []) as TarifaHora[];

  /*
   * `materiales` sale de Odoo y ya no de los requerimientos de Compras.
   *
   * El enlace RI → equipo pasa por `compras_ubicaciones`, y sólo 15 de 45
   * ubicaciones están atadas a un equipo: llegaban 197 de 2.078 requerimientos,
   * el 9,5 %. Odoo imputa a una máquina el 85 % de los repuestos. Las otras dos
   * patas no se tocan: la mano de obra propia no está en la contabilidad, y lo
   * que se le paga a un tercero cae en `Servicios Contratados`, que no es una
   * de las seis cuentas.
   *
   * Y se **reemplaza**, no se suma: un RI que termina en orden de compra
   * termina siendo esa misma factura de Odoo, así que sumar las dos contaría el
   * mismo repuesto dos veces. Por eso tampoco hay fallback al número viejo si
   * Odoo no contesta: `null` dice «no sé», que es la verdad.
   *
   * `requerimientos` sigue leyéndose, para la lista de «sus compras».
   */
  const materiales = await materialesDeOdoo(codigoDelEquipo, nombreDelEquipo);

  return {
    costo: costoDelEquipo(
      materiales,
      (ordenesServicio ?? []) as OrdenDeServicio[],
      (ordenesTrabajo ?? []) as OrdenDeTrabajo[],
      tarifasCargadas
    ),
    ultimos: requerimientos.slice(0, 5),
    ubicaciones: ids,
    hayTarifa: tarifasCargadas.length > 0,
    sectorConCompras,
  };
}

/** Si el sector tiene alguna ubicación de Compras, y cuál es. */
async function sectorTieneCompras(
  supabase: Awaited<ReturnType<typeof createClient>>,
  sectorId: string
) {
  const { data } = await supabase
    .from("compras_ubicaciones")
    .select("id, sectores(id, nombre, codigo)")
    .eq("sector_id", sectorId)
    .limit(1);

  const fila = data?.[0] as { sectores?: { id: string; nombre: string; codigo: string | null } } | undefined;
  return fila?.sectores ?? null;
}

/**
 * Lo que Odoo le facturó a esta máquina, por año y por cuenta, desde
 * `MATERIALES_DESDE`.
 *
 * Los tres estados de `MaterialesDeOdoo` son la razón de ser de esta función, y
 * distinguirlos es todo el trabajo: los tres terminan mostrando $0 en pantalla
 * y dicen cosas distintas. **Que la máquina no se pueda señalar en la
 * contabilidad no es que Odoo no conteste** — medido el 01/12/2026, de los 28
 * equipos que no se pueden medir, ninguno era un problema de conexión: veinte
 * no tienen analítica y ocho tienen más de una candidata.
 *
 * `soloLasDeEstasMaquinas` no es una optimización cosmética: sin él esto traía
 * las **6.404** líneas de las seis cuentas desde 2025 para quedarse con unas
 * treinta, en cada apertura de cada ficha, y esa ventana crece para siempre.
 */
async function materialesDeOdoo(
  codigo: string | null,
  nombre: string | null
): Promise<MaterialesDeOdoo> {
  const suCodigo = String(codigo ?? "").trim();
  if (!suCodigo) {
    return { estado: "sin-identificar", motivo: "Este equipo no tiene código cargado." };
  }
  if (!hayCredencialesOdoo()) return { estado: "no-se-pudo-leer" };

  try {
    const lectura = await leerGastoDeMantenimiento(
      [{ codigo: suCodigo, nombre: String(nombre ?? codigo).trim() }],
      `${MATERIALES_DESDE}-01-01`,
      hoyEnArgentina(),
      { soloLasDeEstasMaquinas: true }
    );
    const noMedible = lectura.noMedibles[0];
    if (noMedible) return { estado: "sin-identificar", motivo: noMedible.motivo };

    return {
      estado: "leido",
      porAnio: materialesPorAnioDe(lectura.lineas, lectura.codigoPorAnalyticId, suCodigo),
      porCuenta: materialesPorCuentaDe(lectura.lineas, lectura.codigoPorAnalyticId, suCodigo),
    };
  } catch (error: unknown) {
    /*
     * Se traga el error a propósito —la ficha entera no se cae porque Odoo no
     * conteste— pero **no en silencio**: lo que dijo Odoo va al log sin
     * traducir, que es la regla del repo para los fallos de un servicio de
     * afuera. El `catch` pelado que había antes decía en un comentario que el
     * error "ya quedó en el log", y no era cierto: nadie lo escribía.
     */
    console.error(`No se pudo leer el gasto de Odoo del equipo ${suCodigo}`, error);
    return { estado: "no-se-pudo-leer" };
  }
}
