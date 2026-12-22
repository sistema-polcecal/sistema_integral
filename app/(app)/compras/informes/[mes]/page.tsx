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

  /*
   * Un permiso limitado a secciones ve el informe recortado a sus áreas. El
   * portón ya decidió que puede entrar —la sección «informes» lo cubre—; lo
   * que se decide acá es qué números le tocan, y por eso va el id del usuario
   * y no un booleano: las áreas se leen de `usuario_areas_compras`.
   */
  const { puedeEditar, limitado } = await permisosComprasActuales();
  const supabase = await createClient();
  const inicial = await informeParaPantalla(supabase, mes, limitado ? user.id : undefined);

  // Un limitado nunca edita ni emite, aunque `puedeEditar` dijera otra cosa.
  return <InformeClient inicial={inicial} puedeEditar={puedeEditar && !limitado} />;
}
