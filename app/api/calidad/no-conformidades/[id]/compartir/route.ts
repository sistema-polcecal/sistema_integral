import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { enviarCorreo, estaConfigurado } from "@/lib/core/correo";
import { puedeEditarCalidad, tieneAccesoCalidad } from "@/lib/calidad/auth";
import { leerDestinatarios } from "@/lib/calidad/noConformidades/destinatarios";
import { traerProductos } from "@/lib/calidad/ensayos/consultas";
import { traerNoConformidad } from "@/lib/calidad/noConformidades/consultas";
import { correoDeLaNoConformidad } from "@/lib/calidad/noConformidades/correoDeLaNoConformidad";

/**
 * Compartir una no conformidad por correo.
 *
 * **A pedido y nunca sola.** El `GET` devuelve el texto tal cual va a salir
 * para que la pantalla lo muestre antes —como `/rrhh/correo-novedades`— y el
 * `POST` lo manda a los destinatarios que eligió quien aprieta el botón.
 *
 * **No hay push ni correo automático en este módulo.** El criterio de
 * `lib/core/avisoAlInstante.ts` pide una persona nombrada esperando y que nada
 * avance hasta que decida, y acá no se cumple ninguna de las dos: no hay lista
 * de responsables de una no conformidad, y el laboratorio sigue trabajando
 * igual. Si eso cambia, se anota allá.
 */
async function textoDe(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const nc = await traerNoConformidad(supabase, id);
  if (!nc) return null;
  const productos = await traerProductos(supabase);
  const producto = nc.producto_id
    ? (productos.find((p) => p.id === nc.producto_id)?.nombre ?? null)
    : null;
  return correoDeLaNoConformidad(nc, producto);
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await tieneAccesoCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin acceso a Calidad" }, { status: 403 });
  }

  const texto = await textoDe(supabase, id);
  if (!texto) return NextResponse.json({ error: "No existe" }, { status: 404 });

  // La pantalla dice que no se puede mandar en vez de ofrecer un botón que
  // falla al apretarlo.
  return NextResponse.json({ ...texto, configurado: estaConfigurado() });
}

/**
 * **El POST pide `puedeEditarCalidad`, no sólo acceso.**
 *
 * Ver el texto es leer; mandarlo sale del sistema, con el cuerpo de la no
 * conformidad adentro y la firma del SdG abajo. Que eso pidiera menos permiso
 * que cerrarla era al revés de como tiene que ser — y la excepción de la
 * carga de quejas, que sí la hace cualquiera con acceso, es para **anotar**
 * lo que un cliente reclamó, no para mandar correo en nombre de la empresa.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = await usuarioActual();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await puedeEditarCalidad(supabase, user.id))) {
    return NextResponse.json({ error: "Sin permiso para mandar este correo" }, { status: 403 });
  }

  const { para } = await cuerpoJson<{ para?: string }>(request);
  const quienes = leerDestinatarios(para);
  if (!quienes.ok) return NextResponse.json({ error: quienes.error }, { status: 400 });
  const { destinatarios } = quienes;

  const texto = await textoDe(supabase, id);
  if (!texto) return NextResponse.json({ error: "No existe" }, { status: 404 });

  const r = await enviarCorreo({ para: destinatarios.join(","), ...texto });

  if (r.estado === "sin-configurar") {
    return NextResponse.json({ error: "El correo no está configurado" }, { status: 503 });
  }
  if (r.estado === "fallo") {
    // Lo que dijo el servicio, sin traducir: un diagnóstico que no se
    // distingue de otro no es un diagnóstico.
    return NextResponse.json({ error: `No se pudo enviar: ${r.detalle}` }, { status: 502 });
  }

  return NextResponse.json({ ok: true, enviados: destinatarios.length });
}
