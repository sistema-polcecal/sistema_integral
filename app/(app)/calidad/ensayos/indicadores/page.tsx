import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { lecturaDeCalidad } from "@/lib/calidad/auth";
import {
  primerDiaConMuestras,
  traerLimites,
  traerMuestras,
  traerProductos,
  traerRetenidos,
} from "@/lib/calidad/ensayos/consultas";
import { evaluarMuestra } from "@/lib/calidad/ensayos/limites";
import { resolver, type MuestraResuelta } from "@/lib/calidad/ensayos/indicadores";
import { mesesParaElegir, periodoDeLaUrl } from "@/lib/calidad/ensayos/periodo";
import IndicadoresClient from "./IndicadoresClient";
import { hoyEnArgentina } from "@/lib/core/fechas";

/**
 * Los indicadores del laboratorio.
 *
 * **La evaluación se hace acá y una sola vez**, con la misma `evaluarMuestra`
 * del listado y del formulario; al cliente le cruzan los valores ya resueltos.
 * Después las series las arma `serieDe()` —la misma función probada— cuando
 * alguien cambia el desplegable, así que no hay una segunda copia del criterio
 * escrita adentro de la pantalla.
 *
 * **La ventana de tiempo llega por la URL y se resuelve acá**, no en el
 * cliente: los promedios y la tabla por producto se calculan sobre lo que se
 * trajo, así que acotar el período tiene que acotar la consulta. El porqué
 * está en `lib/calidad/ensayos/periodo.ts`.
 */
export default async function IndicadoresPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; mes?: string; desde?: string; hasta?: string }>;
}) {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // `db` es para las tablas de Calidad: la sesión, o el cliente admin para un
  // permiso limitado a esta sección.
  const lectura = await lecturaDeCalidad(supabase, user.id);
  if (!lectura) redirect("/");
  const { db } = lectura;

  const hoy = hoyEnArgentina();
  const periodo = periodoDeLaUrl(await searchParams, hoy);

  const [productos, limites, muestras, retenidos, primera] = await Promise.all([
    traerProductos(db),
    traerLimites(db),
    traerMuestras(db, periodo.desde, periodo.hasta),
    traerRetenidos(db, periodo.desde, periodo.hasta),
    primerDiaConMuestras(db),
  ]);

  // Agrupar una vez y buscar en el mapa: un `filter` por muestra sobre la lista
  // entera de retenidos es cuadrático, y un año son miles de renglones.
  const porMuestra = new Map<string, typeof retenidos>();
  for (const r of retenidos) {
    const suyos = porMuestra.get(r.muestra_id) ?? [];
    suyos.push(r);
    porMuestra.set(r.muestra_id, suyos);
  }

  const resueltas: MuestraResuelta[] = muestras.map((m) =>
    resolver(m, evaluarMuestra(m, porMuestra.get(m.id) ?? [], limites))
  );

  return (
    <IndicadoresClient
      muestras={resueltas}
      productos={productos.map((p) => ({ id: p.id, nombre: p.nombre }))}
      limites={limites}
      periodo={periodo}
      meses={mesesParaElegir(primera, hoy)}
    />
  );
}
