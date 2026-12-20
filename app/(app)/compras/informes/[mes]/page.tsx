import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { permisosComprasActuales } from "@/lib/compras/sesion";
import { informeParaPantalla } from "@/lib/compras/informeDelMes";
import InformeClient from "./InformeClient";

/**
 * El informe mensual de un mes, en `/compras/informes/2026-11`.
 *
 * Lo arma `informeParaPantalla()`, la misma función que sirve la ruta: acá no
 * se decide nada sobre de dónde salen los números. Verlo alcanza con acceso al
 * módulo —el layout ya lo exige—; escribirlo y emitirlo pide permiso de
 * edición, y eso lo comprueba además la ruta, que es donde importa.
 */
export default async function InformeDelMesPage({
  params,
}: {
  params: Promise<{ mes: string }>;
}) {
  const { mes } = await params;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) notFound();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  const { puedeEditar } = await permisosComprasActuales();
  const supabase = await createClient();
  const inicial = await informeParaPantalla(supabase, mes);

  return <InformeClient inicial={inicial} puedeEditar={puedeEditar} />;
}
