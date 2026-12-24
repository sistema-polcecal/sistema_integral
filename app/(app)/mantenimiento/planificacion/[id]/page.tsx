import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import {
  lecturaDeMantenimiento, nivelMantenimientoDe, usuariosConAccesoMantenimiento,
} from "@/lib/mantenimiento/auth";
import { sinCostos, sinPersonas } from "@/lib/mantenimiento/loQueVeElLimitado";
import PlanDetalle from "./PlanDetalle";
import { sectoresDePlanta } from "@/lib/mantenimiento/sectores";

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [lectura, nivel] = await Promise.all([
    lecturaDeMantenimiento(supabase, user.id),
    nivelMantenimientoDe(supabase, user.id),
  ]);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;
  const canEdit = nivel === "edicion" || nivel === "admin";

  const [{ data: plan }, { data: pendingOTs }, usuarios, sectores] = await Promise.all([
    db.from("planificacion_diaria")
      .select("*, created_by_user:created_by(nombre, apellido), planificacion_diaria_items(*, assigned_user:assigned_to(nombre, apellido))")
      .eq("id", id).single(),
    // OTs pendientes (no REALIZADO). Las tres notas del GUT van en la consulta:
    // PlanDetalle ordena por ellas, y sin las columnas toda orden cuenta como
    // sin puntaje y el orden no se mueve — sin error.
    //
    // Son para sumarlas al plan, que pide edición: a un permiso limitado no se
    // le mandan las órdenes pendientes de toda la planta para no mostrarlas.
    limitado ? { data: [] } : supabase.from("ordenes_trabajo")
      .select("id, ot_number, especialidad, sector_raw, equipo_raw, descripcion, repuesto, fecha_ejecucion, estado, sector_id, gut_gravedad, gut_urgencia, gut_tendencia")
      .in("estado", ["POR_HACER", "EN_PROCESO", "ATRASADO"])
      .order("ot_number", { ascending: false })
      .limit(300),
    usuariosConAccesoMantenimiento(supabase),
    sectoresDePlanta(supabase),
  ]);

  if (!plan) notFound();

  return (
    <PlanDetalle
      plan={limitado ? sinCostos(sinPersonas(plan)) : plan}
      pendingOTs={pendingOTs ?? []}
      usuarios={usuarios}
      sectores={sectores}
      canEdit={canEdit}
    />
  );
}
