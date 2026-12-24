import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { lecturaDeMantenimiento, nivelMantenimientoDe } from "@/lib/mantenimiento/auth";
import EquiposClient from "./EquiposClient";
import { sectoresDePlanta } from "@/lib/mantenimiento/sectores";

export default async function EquiposPage() {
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
  const { db } = lectura;

  const [{ data: empresas }, sectores, { data: equipos }] = await Promise.all([
    supabase.from("empresas").select("*").order("nombre"),
    sectoresDePlanta(supabase, "*, empresas(nombre)"),
    db
      .from("equipos")
      .select("*, sectores(nombre, empresas(nombre))")
      .eq("is_active", true)
      .order("code"),
  ]);

  const canEdit = nivel === "edicion" || nivel === "admin";

  return (
    <EquiposClient
      empresas={empresas ?? []}
      sectores={sectores}
      equipos={equipos ?? []}
      canEdit={canEdit}
    />
  );
}
