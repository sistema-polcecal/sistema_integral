import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { lecturaDeCalidad } from "@/lib/calidad/auth";
import {
  traerLimites,
  traerMuestrasDelDia,
  traerProductos,
  ultimoDiaConMuestras,
} from "@/lib/calidad/ensayos/consultas";
import { evaluarMuestra } from "@/lib/calidad/ensayos/limites";
import { armarReporte, type MuestraDelDia } from "@/lib/calidad/ensayos/reporte";
import type { Retenido } from "@/lib/calidad/ensayos/types";
import ReporteClient from "./ReporteClient";
import { ahoraEnArgentina, hoyEnArgentina } from "@/lib/core/fechas";

/**
 * El reporte del día: la planilla que calidad reparte.
 *
 * Se abre parado en el último día con muestras y no en hoy: a la mañana, antes
 * del primer ensayo, "hoy" es una pantalla vacía que se lee como un error.
 *
 * **Quién lo emite y cuándo se resuelven acá, en el servidor.** La hora de
 * Argentina se sabe de este lado —`ahoraEnArgentina()`— y el nombre pide leer
 * `usuarios`. Resolverlos en el cliente ataría el informe al reloj de la
 * máquina que mira y rompería la hidratación, porque la pantalla se renderiza
 * de los dos lados.
 *
 * Lo que ese sello dice, exactamente: cuándo se **abrió** el reporte, no cuándo
 * se apretó «Descargar PDF». Entre las dos cosas hay minutos, y los datos del
 * día ya están cerrados cuando se reparte.
 */
export default async function ReportePage({
  searchParams,
}: {
  searchParams: Promise<{ fecha?: string }>;
}) {
  const { fecha: pedida } = await searchParams;
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // `db` es para las tablas de Calidad: la sesión, o el cliente admin para un
  // permiso limitado a esta sección.
  const lectura = await lecturaDeCalidad(supabase, user.id);
  if (!lectura) redirect("/");
  const { db } = lectura;

  const hoy = hoyEnArgentina();
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(pedida ?? "")
    ? pedida!
    : (await ultimoDiaConMuestras(db)) ?? hoy;

  const [productos, limites, muestras] = await Promise.all([
    traerProductos(db),
    traerLimites(db),
    traerMuestrasDelDia(db, fecha),
  ]);

  // Los retenidos de esas muestras y de ninguna otra. Son pocas —un día son
  // entre una y cinco— así que el `.in()` no se acerca al largo de URL que
  // PostgREST rechaza.
  let retenidos: Retenido[] = [];
  if (muestras.length > 0) {
    const { data } = await db
      .from("calidad_ensayos_retenidos")
      .select("muestra_id, malla, retenido_g")
      .in(
        "muestra_id",
        muestras.map((m) => m.id)
      )
      .order("malla");
    retenidos = (data ?? []) as Retenido[];
  }

  // El nombre de quien lo emite. Si la fila no está, firma el correo, que es
  // lo que la sesión trae siempre: un informe sin firma es peor que uno
  // firmado con un correo.
  const { data: fila } = await supabase
    .from("usuarios")
    .select("nombre, apellido")
    .eq("id", user.id)
    .maybeSingle();
  const emitidoPor =
    `${fila?.nombre ?? ""} ${fila?.apellido ?? ""}`.trim() || user.email || "—";

  const porId = new Map(productos.map((p) => [p.id, p]));

  const delDia: MuestraDelDia[] = muestras
    .map((m) => {
      const producto = porId.get(m.producto_id);
      if (!producto) return null;
      return {
        muestra: m,
        evaluada: evaluarMuestra(
          m,
          retenidos.filter((r) => r.muestra_id === m.id),
          limites
        ),
        producto: { id: producto.id, nombre: producto.nombre, orden: producto.orden },
        // Si ese producto tiene algún límite cargado. Acá y no adentro de
        // `evaluarMuestra`, porque lo que esa función devuelve es el valor ya
        // evaluado y «no había contra qué evaluarlo» no es una propiedad del
        // valor sino del producto.
        tieneLimites: limites.some((l) => l.producto_id === producto.id),
      };
    })
    .filter((d): d is MuestraDelDia => d !== null);

  return (
    <ReporteClient
      reporte={armarReporte(fecha, delDia)}
      emitidoPor={emitidoPor}
      emitidoEl={ahoraEnArgentina()}
    />
  );
}
