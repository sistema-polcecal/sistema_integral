import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeTallerVial } from "@/lib/tallerVial/auth";
import { traerCargas, traerEquiposTallerVial, traerEstadosDiarios } from "@/lib/tallerVial/consultas";
import { calcularTrabajoEntreCargas } from "@/lib/tallerVial/combustible";
import { resumenMensualDeEstados, type EstadoDiario } from "@/lib/tallerVial/estados";
import { armarInformeConsumo, armarInformeDisponibilidad } from "@/lib/tallerVial/informe";
import { equiposDeEsasFilas, filasConEquipo } from "@/lib/tallerVial/recortes";
import InformeClient from "./InformeClient";
import { hoyEnArgentina } from "@/lib/core/fechas";

/**
 * El informe mensual de Taller Vial — reemplaza los tabs "INFORME OCUPACIÓN
 * EQUIPOS MÓVILES — <MES> <AÑO>" de la planilla real ("SEGUIMIENTO EQUIPOS
 * MÓVILES"). No da los mismos números en todo: ver el comentario grande en
 * `lib/tallerVial/informe.ts` sobre qué se reemplaza por un cálculo propio y
 * qué queda afuera por depender de un dato que el SdG no tiene (régimen de
 * turnos, referencia histórica manual).
 */
export default async function InformesTallerVialPage({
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

  const mesActual = hoyEnArgentina().slice(0, 7);
  const mes = mesParam && /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : mesActual;

  const [equipos, todasLasCargas, todosLosEstados] = await Promise.all([
    traerEquiposTallerVial(supabase),
    traerCargas(db, {}),
    traerEstadosDiarios(db, {}),
  ]);

  const cargasConTrabajo = calcularTrabajoEntreCargas(
    todasLasCargas
      .filter((c) => c.equipo_id !== null)
      .map((c) => ({ id: c.id, equipoId: c.equipo_id!, fecha: c.fecha, litros: c.litros, lectura: c.lectura }))
  );
  const informeConsumo = armarInformeConsumo(cargasConTrabajo, mes);

  const estadosPlanos = todosLosEstados.map((e) => ({ equipoId: e.equipo_id, fecha: e.fecha, estado: e.estado as EstadoDiario }));
  const resumenEstados = resumenMensualDeEstados(estadosPlanos, mes);
  const informeDisponibilidad = armarInformeDisponibilidad(resumenEstados);

  const equiposDelInforme = [...informeConsumo, ...informeDisponibilidad].map((f) => f.equipoId);

  return (
    <InformeClient
      mes={mes}
      // A un limitado no le viaja lo que la pantalla no le dibuja.
      equipos={limitado ? equiposDeEsasFilas(equipos, equiposDelInforme) : equipos}
      informeConsumo={limitado ? filasConEquipo(informeConsumo, equipos) : informeConsumo}
      informeDisponibilidad={limitado ? filasConEquipo(informeDisponibilidad, equipos) : informeDisponibilidad}
    />
  );
}
