import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { nivelCalidadDe } from "@/lib/calidad/auth";
import {
  traerLimites,
  traerMuestras,
  traerProductos,
  traerRetenidos,
} from "@/lib/calidad/ensayos/consultas";
import {
  muestrasFueraSinRegistro,
  traerNoConformidades,
} from "@/lib/calidad/noConformidades/consultas";
import { diaEnArgentina } from "@/lib/core/fechas";
import NoConformidadesClient from "./NoConformidadesClient";

/** Cuántos días para atrás se buscan muestras fuera de límite sin registro. */
const DIAS = 180;

/**
 * El registro de no conformidades.
 *
 * **El bloque de «muestras fuera de límite sin registro» es lo que reemplaza
 * al backfill.** Hoy hay 9 límites cargados sobre 93 pares (producto,
 * determinación); cuando se carguen los que faltan, muestras ya guardadas van
 * a pasar a estar fuera de límite. Crearles la fila a todas de golpe metería
 * acá decenas de no conformidades abiertas que nadie miró, así que se listan y
 * alguien las abre de a una.
 *
 * Diseño: docs/superpowers/specs/2026-12-24-calidad-no-conformidades-design.md
 */
export default async function NoConformidadesPage() {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  const nivel = await nivelCalidadDe(supabase, user.id);
  if (!nivel) redirect("/");

  const desde = diaEnArgentina(-DIAS);

  const [productos, limites, muestras, retenidos, noConformidades] = await Promise.all([
    traerProductos(supabase),
    traerLimites(supabase),
    traerMuestras(supabase, desde),
    traerRetenidos(supabase, desde),
    traerNoConformidades(supabase),
  ]);

  const sueltas = await muestrasFueraSinRegistro(supabase, muestras, retenidos, limites);
  const porId = new Map(productos.map((p) => [p.id, p.nombre]));

  // El segundo número del encabezado. Un registro vacío puede querer decir dos
  // cosas muy distintas —que todo salió bien, o que no hay contra qué medir— y
  // sin esto se lee siempre como la primera.
  const conLimite = new Set(limites.map((l) => l.producto_id));
  const sinLimite = productos.filter((p) => !conLimite.has(p.id)).length;

  return (
    <NoConformidadesClient
      noConformidades={noConformidades.map((nc) => ({
        id: nc.id,
        numero: nc.numero,
        origen: nc.origen,
        estado: nc.estado,
        producto: nc.producto_id ? (porId.get(nc.producto_id) ?? null) : null,
        cliente: nc.cliente,
        descripcion: nc.descripcion,
        detectada_el: nc.detectada_el,
      }))}
      sueltas={sueltas.map((s) => ({
        muestraId: s.muestra.id,
        fecha: s.muestra.fecha,
        producto: porId.get(s.muestra.producto_id) ?? "—",
        resumen: s.resumen,
      }))}
      productos={productos.map((p) => ({ id: p.id, nombre: p.nombre }))}
      sinLimite={sinLimite}
      totalProductos={productos.length}
      puedeEditar={nivel === "edicion" || nivel === "admin"}
    />
  );
}
