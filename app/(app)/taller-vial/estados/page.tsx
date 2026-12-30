import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeTallerVial } from "@/lib/tallerVial/auth";
import { traerEquiposTallerVial, traerEstadosDiarios } from "@/lib/tallerVial/consultas";
import { estadoActualPorEquipo, type EstadoDiario } from "@/lib/tallerVial/estados";
import { equiposSinEstado, estadoSinAutor, estadosDeEsosEquipos } from "@/lib/tallerVial/recortes";
import { hoyEnArgentina } from "@/lib/core/fechas";
import EstadosClient from "./EstadosClient";

/**
 * Cambiar el estado de un equipo (Operativo / Fuera de servicio / Operativo
 * con fallas). Pivote del 18/09/2026: se carga desde acá — ver la migración
 * 20260918101859 y `/api/taller-vial/estados`, que además exporta hacia la
 * planilla real.
 */
export default async function EstadosTallerVialPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `db` es sólo para `taller_vial_*`: a un permiso limitado a secciones la base
  // se las niega. Lo demás sigue con la sesión.
  const lectura = await lecturaDeTallerVial(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  const [equipos, todosLosEstados] = await Promise.all([
    traerEquiposTallerVial(supabase),
    traerEstadosDiarios(db, {}),
  ]);

  const estadosPlanos = todosLosEstados.map((e) => ({ equipoId: e.equipo_id, fecha: e.fecha, estado: e.estado as EstadoDiario }));
  const estadoActual: Record<string, EstadoDiario> = Object.fromEntries(estadoActualPorEquipo(estadosPlanos));

  const historial = [...todosLosEstados]
    .sort((a, b) => (a.fecha === b.fecha ? 0 : a.fecha < b.fecha ? 1 : -1))
    .slice(0, 30);

  return (
    <EstadosClient
      // A un limitado no le viaja lo que la pantalla no le dibuja.
      equipos={limitado ? equiposSinEstado(equipos) : equipos}
      estadoActual={limitado ? estadosDeEsosEquipos(estadoActual, equipos) : estadoActual}
      historial={limitado ? historial.map(estadoSinAutor) : historial}
      hoy={hoyEnArgentina()}
      puedeEditar={lectura.puedeEditar}
    />
  );
}
