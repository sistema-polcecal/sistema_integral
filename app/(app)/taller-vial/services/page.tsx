import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeTallerVial } from "@/lib/tallerVial/auth";
import { traerCargas, traerEquiposTallerVial, traerServices } from "@/lib/tallerVial/consultas";
import { calcularTrabajoEntreCargas, tasaDeUsoDiaria } from "@/lib/tallerVial/combustible";
import { fechaEstimadaDeProximoService, resumenServicePorEquipo, ultimaLecturaPorEquipo } from "@/lib/tallerVial/service";
import { equiposSinEstado, estadoDeServiceParaElLimitado, serviceSinAutor } from "@/lib/tallerVial/recortes";
import { hoyEnArgentina } from "@/lib/core/fechas";
import ServicesClient from "./ServicesClient";

/**
 * Los cuatro escalones de service (250/500/1000/2000 hs) de cada equipo, en
 * cascada. A diferencia del resto de Taller Vial, esto se carga desde acá —
 * la planilla real no tiene un registro cargable de cada intervención.
 *
 * El horómetro "actual" contra el que se mide cuánto falta sale de la
 * lectura más reciente de `taller_vial_cargas` (combustible), no de un campo
 * propio: dos horómetros del mismo equipo se podrían desincronizar sin que
 * nada avise.
 */
export default async function ServicesTallerVialPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `db` es sólo para `taller_vial_*`: a un permiso limitado a secciones la base
  // se las niega. Lo demás sigue con la sesión.
  const lectura = await lecturaDeTallerVial(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  const [equipos, todasLasCargas, todosLosServices] = await Promise.all([
    traerEquiposTallerVial(supabase),
    traerCargas(db, {}),
    traerServices(db),
  ]);

  const horometroActualPorEquipo = ultimaLecturaPorEquipo(
    todasLasCargas
      .filter((c) => c.equipo_id !== null)
      .map((c) => ({ equipoId: c.equipo_id!, fecha: c.fecha, lectura: c.lectura }))
  );

  const porEquipo = resumenServicePorEquipo(
    equipos.map((e) => e.id),
    todosLosServices.map((s) => ({ id: s.id, equipoId: s.equipo_id, tier: s.tier, fecha: s.fecha, horometro: s.horometro })),
    horometroActualPorEquipo
  );

  // El ritmo de uso sale de la misma cadena de lecturas de combustible que ya
  // se arma en el dashboard — acá sólo importa cuánto trabajó cada equipo por
  // día de calendario, para estimar cuándo vence el próximo service.
  const cargasConTrabajo = calcularTrabajoEntreCargas(
    todasLasCargas
      .filter((c) => c.equipo_id !== null)
      .map((c) => ({ id: c.id, equipoId: c.equipo_id!, fecha: c.fecha, litros: c.litros, lectura: c.lectura }))
  );
  const hoy = hoyEnArgentina();
  const estadoPorEquipo = equipos.map((eq) => {
    const r = porEquipo.find((p) => p.equipoId === eq.id)!;
    const horasPorDia = tasaDeUsoDiaria(
      cargasConTrabajo.filter((c) => c.equipoId === eq.id).map((c) => ({ fecha: c.fecha, trabajado: c.trabajado }))
    );
    const escalones = r.escalones.map((esc) => ({
      ...esc,
      fechaEstimada: fechaEstimadaDeProximoService(esc.horasFaltantes, horasPorDia, hoy),
    }));
    return { equipo: eq, horometroActual: r.horometroActual, escalones };
  });

  const historial = [...todosLosServices]
    .sort((a, b) => (a.fecha === b.fecha ? 0 : a.fecha < b.fecha ? 1 : -1))
    .slice(0, 30);

  return (
    <ServicesClient
      // A un limitado no le viaja lo que la pantalla no le dibuja; de las cargas,
      // a nadie: sólo lo calculado.
      equipos={limitado ? equiposSinEstado(equipos) : equipos}
      estadoPorEquipo={limitado ? estadoPorEquipo.map(estadoDeServiceParaElLimitado) : estadoPorEquipo}
      historial={limitado ? historial.map(serviceSinAutor) : historial}
      puedeEditar={lectura.puedeEditar}
    />
  );
}
