import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import { lecturaDeMantenimiento } from "@/lib/mantenimiento/auth";
import { sinCostos, sinPersonas } from "@/lib/mantenimiento/loQueVeElLimitado";
import ImprimirClient from "./ImprimirClient";

export default async function ImprimirPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // El original no verificaba sesión/rol en esta ruta (accesible con el link directo).
  const lectura = await lecturaDeMantenimiento(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  const { data } = await db
    .from("planificacion_diaria")
    .select("*, planificacion_diaria_items(*, assigned_user:assigned_to(nombre, apellido))")
    .eq("id", id).single();

  if (!data) notFound();
  const plan = limitado ? sinCostos(sinPersonas(data)) : data;
  const items = [...(plan.planificacion_diaria_items ?? [])].sort((a: any, b: any) => a.orden - b.orden);
  return <ImprimirClient plan={plan} items={items} />;
}
