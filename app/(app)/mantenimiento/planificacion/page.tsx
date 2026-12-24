import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { lecturaDeMantenimiento, nivelMantenimientoDe } from "@/lib/mantenimiento/auth";
import { sinCostos, sinPersonas } from "@/lib/mantenimiento/loQueVeElLimitado";
import PlanificacionClient from "./PlanificacionClient";

export default async function PlanificacionPage() {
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

  const { data: plans } = await db
    .from("planificacion_diaria")
    .select("*, created_by_user:created_by(nombre, apellido), planificacion_diaria_items(id)")
    .order("fecha", { ascending: false })
    .limit(30);

  return <PlanificacionClient plans={limitado ? sinCostos(sinPersonas(plans ?? [])) : plans ?? []} canEdit={canEdit} />;
}
