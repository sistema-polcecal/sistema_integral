import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { traerAcarreos, traerFleteros, traerPesadas } from "@/lib/cantera/consultas";
import { tipoDeAcarreo } from "@/lib/cantera/acarreo";
import { lecturaDeTrituracion } from "@/lib/trituracion/auth";
import { traerOperariosDeTrituracion, traerPartes, traerPlantas } from "@/lib/trituracion/consultas";
import { llegadasPorDiaYPlanta } from "@/lib/trituracion/cruceCantera";
import { operariosDeLosPartes, parteSinLoDelFormulario } from "@/lib/trituracion/recortes";
import PartesClient from "./PartesClient";
import { hoyEnArgentina } from "@/lib/core/fechas";

export default async function PartesTrituracionPage({
  searchParams,
}: {
  searchParams: Promise<{ planta?: string; mes?: string }>;
}) {
  const { planta: plantaParam, mes: mesParam } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `db` es sólo para `trituracion_*`: a un permiso limitado a secciones la base
  // se las niega. Lo demás sigue con la sesión.
  const lectura = await lecturaDeTrituracion(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  const plantas = await traerPlantas(db);
  if (plantas.length === 0) {
    // Al limitado el portón lo devuelve del tablero a su primera pestaña, que
    // puede ser ésta: sería un lazo.
    redirect(limitado ? "/" : "/trituracion");
  }

  const planta = plantas.find((p) => p.id === plantaParam) ?? plantas[0];
  const plantaId = planta.id;

  const mesActual = hoyEnArgentina().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : mesActual;
  const [anio, mesNum] = mes.split("-").map(Number);
  const primerDia = `${mes}-01`;
  const ultimoDia = new Date(Date.UTC(anio, mesNum, 0)).toISOString().slice(0, 10);

  // Cantera es otro módulo: si el usuario no tiene acceso ahí, RLS devuelve
  // cero filas (no un error) y el cruce simplemente no muestra nada, sin
  // romper la pantalla de Trituración. Por eso estas tres lecturas van con la
  // sesión y nunca con `db`: con el cliente admin, un limitado a «Partes» vería
  // el acarreo y los fleteros sin tener Cantera. Los operarios son del núcleo y
  // van igual.
  const [partes, empleados, pesadas, viajesDeBloques, fleteros] = await Promise.all([
    traerPartes(db, { plantaId, desde: primerDia, hasta: ultimoDia }),
    traerOperariosDeTrituracion(supabase),
    traerPesadas(supabase, { mes }),
    // Planta 2 casi no tiene pesada propia con destino "PT 2" (9 en todo
    // 2026): "viaje de bloques" (horas, ver lib/cantera/acarreo.ts) es su
    // indicador real de acarreo, cargado por fletero y día en
    // /cantera/acarreo/cargar. Se trae para cualquier planta —es barato, un
    // solo tipo, un mes— y se muestra sólo si corresponde.
    traerAcarreos(supabase, { tipo: "viaje_de_bloques", mes }),
    traerFleteros(supabase),
  ]);

  const llegadasDelMes = llegadasPorDiaYPlanta(
    pesadas.map((p) => ({ fecha: p.fecha, destino: p.destino, toneladas: p.toneladas, tipo: p.tipo }))
  );
  // Sólo los días de esta planta, como objeto serializable (un Map no cruza
  // el límite servidor→cliente), con el código de material ya resuelto a su
  // etiqueta legible ("dolomita_d1" -> "Dolomita D1"). Cubre cualquier día
  // del mes, no sólo los que ya tienen parte cargado en el SdG.
  const llegadoPorFecha: Record<string, { total: number; porTipo: { etiqueta: string; toneladas: number }[] }> = {};
  for (const [clave, llegada] of llegadasDelMes) {
    const [codigo, fecha] = clave.split("|");
    if (codigo === planta.codigo && llegada.total > 0) {
      llegadoPorFecha[fecha] = {
        total: llegada.total,
        porTipo: llegada.porTipo.map((m) => ({ etiqueta: tipoDeAcarreo(m.tipo)?.etiqueta ?? m.tipo, toneladas: m.toneladas })),
      };
    }
  }

  // Suma por fecha: puede haber más de un fletero cargando horas de "viaje
  // de bloques" el mismo día.
  const nombrePorFleteroId = new Map(fleteros.map((f) => [f.id, f.nombre]));
  const viajesDeBloquesPorFecha: Record<string, { horas: number; fleteros: { nombre: string; horas: number }[] }> = {};
  for (const v of viajesDeBloques) {
    const dia = viajesDeBloquesPorFecha[v.fecha] ?? { horas: 0, fleteros: [] };
    dia.horas += v.cantidad;
    const nombre = nombrePorFleteroId.get(v.fletero_id) ?? "(fletero desconocido)";
    const ya = dia.fleteros.find((f) => f.nombre === nombre);
    if (ya) ya.horas += v.cantidad;
    else dia.fleteros.push({ nombre, horas: v.cantidad });
    viajesDeBloquesPorFecha[v.fecha] = dia;
  }

  return (
    <PartesClient
      plantas={plantas}
      plantaId={plantaId}
      mes={mes}
      // A un limitado no le viaja lo que sólo se ve al editar: el resto del
      // formulario y los operarios del selector que no están en estos partes.
      partes={limitado ? partes.map(parteSinLoDelFormulario) : partes}
      empleados={limitado ? operariosDeLosPartes(empleados, partes) : empleados}
      puedeEditar={lectura.puedeEditar}
      llegadoPorFecha={llegadoPorFecha}
      viajesDeBloquesPorFecha={planta.codigo === "2" ? viajesDeBloquesPorFecha : {}}
    />
  );
}
