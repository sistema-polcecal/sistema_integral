import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { nivelCalidadDe } from "@/lib/calidad/auth";
import { traerLimites, traerProductos, traerRetenidos } from "@/lib/calidad/ensayos/consultas";
import { evaluarMuestra } from "@/lib/calidad/ensayos/limites";
import {
  muestrasDeLaVentana,
  traerNoConformidad,
} from "@/lib/calidad/noConformidades/consultas";
import { textoDeLaVentana, ventanaDe } from "@/lib/calidad/noConformidades/muestrasCercanas";
import FichaClient from "./FichaClient";

/**
 * La ficha de una no conformidad.
 *
 * **El cruce de una queja es la mitad que sí se puede hacer.** Las muestras de
 * ese producto alrededor de esa fecha: los dos lados son el mismo catálogo. El
 * otro cruce —remito, cliente, despacho— no existe y por eso esos tres campos
 * son texto suelto; el porqué medido está en el encabezado de la migración.
 *
 * Sin producto elegido **no se muestra una lista vacía**: se dice que falta
 * elegirlo. Una lista vacía afirma que no hubo ensayos esos días, que es una
 * respuesta, y la verdadera es que nadie preguntó.
 */
export default async function FichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  const nivel = await nivelCalidadDe(supabase, user.id);
  if (!nivel) redirect("/");

  const nc = await traerNoConformidad(supabase, id);
  if (!nc) notFound();

  const productos = await traerProductos(supabase);
  const porId = new Map(productos.map((p) => [p.id, p.nombre]));

  // El cruce sólo tiene sentido para una queja: en una interna la muestra ya
  // es el origen del registro, no algo que haya que buscar.
  const cruza = nc.origen === "externa" && nc.producto_id !== null;
  const fechaDelCruce = nc.fecha_carga ?? nc.detectada_el;

  let cercanas: {
    id: string;
    fecha: string;
    fuera: boolean;
  }[] = [];
  let rango: string | null = null;

  if (cruza) {
    const v = ventanaDe(fechaDelCruce);
    rango = textoDeLaVentana(v);
    const [muestras, limites] = await Promise.all([
      muestrasDeLaVentana(supabase, nc.producto_id!, fechaDelCruce),
      traerLimites(supabase),
    ]);
    const retenidos = await traerRetenidos(supabase, v.desde, v.hasta);
    const delProducto = limites.filter((l) => l.producto_id === nc.producto_id);
    cercanas = muestras.map((m) => ({
      id: m.id,
      fecha: m.fecha,
      fuera: evaluarMuestra(
        m,
        retenidos.filter((r) => r.muestra_id === m.id),
        delProducto
      ).hayFueraDeLimite,
    }));
  }

  return (
    <FichaClient
      nc={{
        id: nc.id,
        numero: nc.numero,
        origen: nc.origen,
        estado: nc.estado,
        producto: nc.producto_id ? (porId.get(nc.producto_id) ?? null) : null,
        muestra_id: nc.muestra_id,
        cliente: nc.cliente,
        remito: nc.remito,
        fecha_carga: nc.fecha_carga,
        descripcion: nc.descripcion,
        detectada_el: nc.detectada_el,
        que_se_hizo: nc.que_se_hizo,
        respondida_el: nc.respondida_el,
        cerrada_el: nc.cerrada_el,
      }}
      cruza={cruza}
      faltaProducto={nc.origen === "externa" && nc.producto_id === null}
      rango={rango}
      cercanas={cercanas}
      puedeEditar={nivel === "edicion" || nivel === "admin"}
    />
  );
}
