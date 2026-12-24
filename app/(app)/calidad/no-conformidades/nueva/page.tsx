import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { tieneAccesoCalidad } from "@/lib/calidad/auth";
import { traerProductos } from "@/lib/calidad/ensayos/consultas";
import QuejaClient from "./QuejaClient";

/**
 * Cargar la queja de un cliente.
 *
 * El permiso es **acceso a Calidad y no edición**: el pedido decía que la
 * carga cualquiera con acceso, porque esta pantalla existe como soporte a
 * Ventas y quien vende tiene que poder anotar el reclamo que recibió. La ruta
 * usa el cliente admin por eso; está explicado en su encabezado.
 *
 * Acá sólo se carga la **externa**. La interna no se carga: la abre sola la
 * ruta de muestras cuando una se va de límite.
 */
export default async function QuejaNuevaPage() {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");
  if (!(await tieneAccesoCalidad(supabase, user.id))) redirect("/");

  const productos = await traerProductos(supabase);

  return <QuejaClient productos={productos.map((p) => ({ id: p.id, nombre: p.nombre }))} />;
}
