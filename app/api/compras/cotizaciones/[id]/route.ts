import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { puedeEditarCompras } from "@/lib/compras/auth";
import { leerComparativa, vaciarFila, escribirFila } from "@/lib/compras/drive";
import {
  anchoDeLaFilaEscrita, indiceDeLaColumnaDelId, mapearEncabezados,
  filaParaPlanilla, filasParaEsteRi,
} from "@/lib/compras/comparativa";
import { dondeReescribir } from "@/lib/compras/edicionDeCotizacion";
import { cotizacionDeHoy } from "@/lib/compras/dolar";
import { hoyEnArgentina } from "@/lib/core/fechas";

/**
 * Lo que se puede corregir de un presupuesto ya cargado.
 *
 * **`proveedor_id`, `moneda` y `fecha_respuesta` se sumaron el 30/11/2026**, y
 * no son tres campos más: son justo los que se equivocan al cargar y los que no
 * se podían arreglar. La moneda lo pidió un caso real —el presupuesto de CP
 * GOMA para el RI 2379 estaba en pesos y era en dólares, así que ganaba la
 * comparativa por ser cien veces más barato— y hasta entonces la única salida
 * era borrarlo y cargarlo de nuevo.
 *
 * `cotizacion` no entra: es el dólar que se congela al elegir el presupuesto, y
 * para entonces la comparativa ya está congelada. `elegida` tampoco, que tiene
 * su propia ruta: elegir ES aprobar la compra y pide otros permisos.
 */
const CAMPOS = [
  "proveedor_id", "marca", "unidad_medida", "precio_unitario", "moneda",
  "cantidad", "costo_envio", "descuento", "iva", "precio_hasta",
  "plazos_pago_dias", "condiciones_pago", "disponibilidad", "comentario", "url",
  "fecha_respuesta",
] as const;

import { comparativaCongelada, tienePresupuestoElegido } from "@/lib/compras/congelada";
import { hayQueConfirmarLaComparativa, AVISO_SIN_CONFIRMAR } from "@/lib/compras/escrituraEnElLibro";

type Admin = ReturnType<typeof createAdminClient>;

interface RequerimientoDeLaCotizacion {
  id: string;
  nro_ri: number;
  descripcion: string | null;
  estado_compra: string;
  /** Para saber si hay una decisión que proteger. Ver `comparativaCongelada`. */
  proveedor_id: string | null;
  comparativa_drive_id: string | null;
  comparativa_origen: string | null;
  compras_areas: { nombre: string } | null;
}

/** La cotización con el estado de su requerimiento, para poder decidir. */
async function contexto(admin: Admin, id: string) {
  const { data } = await admin
    .from("compras_cotizaciones")
    // El select va en un solo literal: partido en dos, Supabase no lo puede
    // analizar. Trae además lo que hace falta para rearmar la fila de la
    // planilla —el N° de RI, la descripción y el área—, que es lo que corregir
    // un presupuesto tiene que reescribir.
    .select("*, compras_requerimientos(id, nro_ri, descripcion, estado_compra, comparativa_drive_id, comparativa_origen, proveedor_id, compras_areas(nombre))")
    .eq("id", id)
    .single();
  return data;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCompras(supabase, user.id))) {
    return NextResponse.json({ error: "No tenés permiso para gestionar la compra" }, { status: 403 });
  }

  const admin = createAdminClient();
  const cotizacion = await contexto(admin, id);
  if (!cotizacion) return NextResponse.json({ error: "El presupuesto no existe" }, { status: 404 });

  const ri = cotizacion.compras_requerimientos as unknown as RequerimientoDeLaCotizacion;
  if (
    comparativaCongelada({
      estadoCompra: ri.estado_compra as string,
      proveedorId: (ri.proveedor_id ?? null) as string | null,
      hayPresupuestoElegido: await tienePresupuestoElegido(admin, ri.id as string),
    })
  ) {
    return NextResponse.json(
      { error: "La comparativa quedó congelada al aprobarse la compra" },
      { status: 409 }
    );
  }
  // Corregir un presupuesto reescribe su fila en el libro enlazado. Si el
  // libro lo eligió el sistema y nadie lo miró, esto reescribiría una fila del
  // libro de otro artículo — datos de otra gente, no los propios.
  if (hayQueConfirmarLaComparativa(ri.comparativa_origen)) {
    return NextResponse.json({ error: AVISO_SIN_CONFIRMAR }, { status: 409 });
  }

  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Cuerpo inválido" }, { status: 400 });

  const cambios: Record<string, unknown> = {};
  for (const campo of CAMPOS) {
    if (campo in body) cambios[campo] = body[campo] === "" ? null : body[campo];
  }
  if (Object.keys(cambios).length === 0) {
    return NextResponse.json({ error: "No se envió ningún cambio válido" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("compras_cotizaciones")
    .update(cambios)
    .eq("id", id)
    .select("*, proveedores(nombre)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const aviso = await reescribirEnLaPlanilla(admin, data, ri);
  return NextResponse.json(aviso ? { ...data, aviso_drive: aviso } : data);
}

/**
 * Lleva la corrección a la fila de la planilla.
 *
 * Hasta el 30/11/2026 esto no existía: el PATCH guardaba y avisaba «la fila de
 * la planilla no se reescribió, corregila ahí». Era honesto y era inservible —
 * la planilla es de donde leen los que no entran al sistema, así que una
 * corrección que no llega allá no corrige nada.
 *
 * **Sólo las filas que escribió el sistema** (`origen = 'app'`). Sobre una
 * `drive` manda la planilla: la escribió una persona, con sus columnas y su
 * criterio, y rearmarla entera con `filaParaPlanilla` le pisaría lo que no
 * sabemos leer. Para ésas la corrección se hace en la planilla, que es donde
 * vive el original.
 *
 * Devuelve el aviso para la pantalla, o null si no hubo nada que decir. Nunca
 * lanza: el cambio ya está guardado y no se pierde porque Google falle. No hay
 * cola donde anotarlo —`compras_cotizaciones` no tiene columna de pendiente—,
 * así que el aviso **es** la estrategia, y por eso vuelve con lo que dijo
 * Google sin traducir.
 */
async function reescribirEnLaPlanilla(
  admin: Admin,
  cotizacion: Record<string, unknown>,
  ri: RequerimientoDeLaCotizacion
): Promise<string | null> {
  if (!ri.comparativa_drive_id) return null;

  if (cotizacion.origen !== "app") {
    return cotizacion.drive_fila
      ? "El cambio se guardó en el sistema. Este presupuesto vino de la planilla y sobre " +
        "ésos manda ella: corregí la fila allá, o al volver a traerla el cambio se pierde."
      : null;
  }

  try {
    const planilla = await leerComparativa(ri.comparativa_drive_id);
    const mapeo = mapearEncabezados(planilla.encabezado);
    if (!mapeo.ok) {
      return (
        "El cambio se guardó, pero la planilla no tiene la forma esperada " +
        `(faltan ${mapeo.faltan.join(", ")}): no se reescribió la fila.`
      );
    }

    const idxId = indiceDeLaColumnaDelId(planilla.encabezado);
    const { propias } = filasParaEsteRi(planilla.filas, mapeo.idx.nro_ri, ri.nro_ri);
    const donde = dondeReescribir({
      filas: propias,
      idxId,
      idCotizacion: String(cotizacion.id),
      driveFila: (cotizacion.drive_fila ?? null) as number | null,
    });
    if (!donde.ok) return donde.motivo;

    // La planilla es toda en pesos. Si quedó en dólares sin cotización
    // congelada, hace falta el dólar del día: sin él no se escribe el precio, y
    // una fila sin precio parece un presupuesto que el proveedor no coticó.
    let dolar: number | null = null;
    if (cotizacion.moneda === "USD") {
      dolar = (cotizacion.cotizacion as number | null) ?? null;
      if (dolar === null) dolar = (await cotizacionDeHoy())?.venta ?? null;
      if (dolar === null) {
        return (
          "El cambio se guardó, pero no hay cotización del dólar con la que pasarlo a " +
          "pesos, así que la fila de la planilla no se reescribió."
        );
      }
    }

    const proveedores = cotizacion.proveedores as { nombre: string } | null;
    await escribirFila(
      ri.comparativa_drive_id,
      planilla.pestana,
      donde.numeroFila,
      filaParaPlanilla({
        idx: mapeo.idx,
        numeroFila: donde.numeroFila,
        nroRi: ri.nro_ri,
        fecha: (cotizacion.fecha_respuesta as string | null) ?? hoyEnArgentina(),
        idCotizacion: String(cotizacion.id),
        idxIdSistema: idxId,
        area: ri.compras_areas?.nombre ?? null,
        descripcion: ri.descripcion,
        moneda: cotizacion.moneda as string | null,
        dolar,
        cotizacion: {
          proveedor_nombre: proveedores?.nombre ?? "",
          marca: cotizacion.marca as string | null,
          unidad_medida: cotizacion.unidad_medida as string | null,
          precio_unitario: cotizacion.precio_unitario as number | null,
          cantidad: cotizacion.cantidad as number | null,
          costo_envio: cotizacion.costo_envio as number | null,
          descuento: cotizacion.descuento as number | null,
          iva: cotizacion.iva as number | null,
          precio_hasta: cotizacion.precio_hasta as string | null,
          plazos_pago_dias: (cotizacion.plazos_pago_dias as number[] | null) ?? [],
          condiciones_pago: cotizacion.condiciones_pago as string | null,
          disponibilidad: cotizacion.disponibilidad as string | null,
          comentario: cotizacion.comentario as string | null,
        },
      })
    );

    // Dónde quedó, si la fila no era la que decía la base. `dondeReescribir`
    // ubica por el id y el número guardado envejece: si no se corrige acá, el
    // DELETE de este presupuesto vaciaría la fila de otro.
    if (cotizacion.drive_fila !== donde.numeroFila) {
      const { error } = await admin
        .from("compras_cotizaciones")
        .update({ drive_fila: donde.numeroFila })
        .eq("id", cotizacion.id as string);
      if (error) {
        return (
          `El cambio se escribió en la fila ${donde.numeroFila} de la planilla, pero no se ` +
          `pudo guardar ese número: ${error.message}`
        );
      }
    }

    return null;
  } catch (e) {
    return (
      "El cambio se guardó, pero no se pudo reescribir la fila de la planilla: " +
      (e instanceof Error ? e.message : String(e))
    );
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCompras(supabase, user.id))) {
    return NextResponse.json({ error: "No tenés permiso para gestionar la compra" }, { status: 403 });
  }

  const admin = createAdminClient();
  const cotizacion = await contexto(admin, id);
  if (!cotizacion) return NextResponse.json({ error: "El presupuesto no existe" }, { status: 404 });

  const ri = cotizacion.compras_requerimientos as unknown as RequerimientoDeLaCotizacion;
  if (
    comparativaCongelada({
      estadoCompra: ri.estado_compra as string,
      proveedorId: (ri.proveedor_id ?? null) as string | null,
      hayPresupuestoElegido: await tienePresupuestoElegido(admin, ri.id as string),
    })
  ) {
    return NextResponse.json(
      { error: "La comparativa quedó congelada al aprobarse la compra" },
      { status: 409 }
    );
  }
  // Borrar vacía la fila en el libro enlazado, que es lo más destructivo de
  // las cuatro escrituras: si el libro no es el que corresponde, le borra una
  // fila al artículo de al lado.
  if (hayQueConfirmarLaComparativa(ri.comparativa_origen)) {
    return NextResponse.json({ error: AVISO_SIN_CONFIRMAR }, { status: 409 });
  }

  const { error } = await admin.from("compras_cotizaciones").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Sólo se vacía la fila que agregó la app. Las que vinieron de la planilla son
  // de la planilla: borrar el presupuesto acá no puede borrarle a nadie una
  // cotización que cargó a mano hace dos años.
  let avisoDrive: string | null = null;
  if (ri.comparativa_drive_id && cotizacion.drive_fila && cotizacion.origen === "app") {
    try {
      const planilla = await leerComparativa(ri.comparativa_drive_id);
      // El ancho sale de donde sale el de la escritura, no de una constante.
      // Con `COLUMNAS_COMPARATIVA.length` fijo, la columna `ID SISTEMA` —que cae
      // en el índice 19 o 20 según la planilla— quedaba afuera del rango y el
      // uuid sobrevivía solo en una fila vacía: la relectura lo vería como el
      // eco de un presupuesto que ya no existe. Ver `anchoDeLaFilaEscrita`.
      await vaciarFila(
        ri.comparativa_drive_id, planilla.pestana,
        cotizacion.drive_fila,
        anchoDeLaFilaEscrita(indiceDeLaColumnaDelId(planilla.encabezado))
      );
    } catch (e) {
      avisoDrive =
        "El presupuesto se borró, pero la fila de la planilla quedó: " +
        (e instanceof Error ? e.message : String(e));
    }
  }

  return NextResponse.json({ ok: true, aviso_drive: avisoDrive });
}
