import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeTallerVial, nivelTallerVialDe } from "@/lib/tallerVial/auth";
import { traerCargas, traerEquiposTallerVial } from "@/lib/tallerVial/consultas";
import { calcularTrabajoEntreCargas } from "@/lib/tallerVial/combustible";
import { cargasParaElLimitado, equiposDeLasCargas } from "@/lib/tallerVial/recortes";
import { ultimaSincronizacionDe } from "@/lib/core/sincronizaciones";
import CargasClient from "./CargasClient";
import { hoyEnArgentina } from "@/lib/core/fechas";

export default async function CargasTallerVialPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const { mes: mesParam } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `db` es sólo para `taller_vial_*`: a un permiso limitado a secciones la base
  // se las niega. Lo demás sigue con la sesión.
  const lectura = await lecturaDeTallerVial(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  // El botón «Cambiar estado de un equipo» lleva a otra sección.
  const puedeVerEstados = !limitado || (await nivelTallerVialDe(supabase, user.id, "/taller-vial/estados")) !== null;

  const mesActual = hoyEnArgentina().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : mesActual;

  const [equipos, todasLasCargas, sync] = await Promise.all([
    traerEquiposTallerVial(supabase),
    traerCargas(db, {}),
    ultimaSincronizacionDe(supabase, "taller_vial", "cargas"),
  ]);

  // El trabajado encadena contra la carga anterior CON lectura del mismo
  // equipo, así que se calcula sobre el historial completo y recién después
  // se filtra al mes que se está mirando — filtrar antes cortaría la cadena
  // en cada borde de mes.
  const conTrabajo = calcularTrabajoEntreCargas(
    todasLasCargas
      .filter((c) => c.equipo_id !== null)
      .map((c) => ({ id: c.id, equipoId: c.equipo_id!, fecha: c.fecha, litros: c.litros, lectura: c.lectura }))
  );
  const trabajoPorId = new Map(conTrabajo.map((c) => [c.id, c]));

  const cargasDelMes = todasLasCargas
    .filter((c) => c.fecha.startsWith(mes))
    .map((c) => ({
      ...c,
      trabajado: trabajoPorId.get(c.id)?.trabajado ?? null,
      consumoPorUnidad: trabajoPorId.get(c.id)?.consumoPorUnidad ?? null,
    }))
    .sort((a, b) => (a.fecha === b.fecha ? 0 : a.fecha < b.fecha ? 1 : -1));

  return (
    <CargasClient
      mes={mes}
      // A un limitado no le viaja lo que la pantalla no le dibuja.
      equipos={limitado ? equiposDeLasCargas(equipos, cargasDelMes) : equipos}
      cargas={limitado ? cargasParaElLimitado(cargasDelMes, equipos) : cargasDelMes}
      puedeEditar={lectura.puedeEditar}
      puedeSincronizar={lectura.puedeSincronizar}
      puedeVerEstados={puedeVerEstados}
      sync={sync}
    />
  );
}
