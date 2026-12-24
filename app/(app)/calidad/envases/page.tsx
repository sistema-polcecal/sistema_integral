import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { lecturaDeCalidad } from "@/lib/calidad/auth";
import { ultimaSincronizacionDe } from "@/lib/core/sincronizaciones";
import StockClient, { type ArticuloEnPantalla } from "./StockClient";

/**
 * El stock de envases.
 *
 * Sin ruta de API para leer: son 28 artículos y los trae el Server Component.
 * Inventario tiene `/api/inventario/articulos` porque allá son ~2.800 y la
 * búsqueda va contra la base; acá la lista entra entera en la pantalla y una
 * ruta más sería plomería sin trabajo que hacer.
 */
export default async function EnvasesPage() {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // `db` es para las tablas de Calidad: la sesión, o el cliente admin para un
  // permiso limitado a esta sección.
  const lectura = await lecturaDeCalidad(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, nivel, limitado } = lectura;

  // La cadena del select va literal y no armada en una variable: con una
  // variable, Supabase pierde la inferencia y todo lo que sale queda como error
  // de string.
  //
  // Ordena por código y no por faltante: el faltante es del **grupo** —el
  // mínimo vive en una celda combinada del listado y se compara contra la suma
  // de sus filas—, así que no es una columna que la base pueda ordenar. La
  // pantalla arma los grupos y los ordena por lo que falta.
  const { data } = await db
    .from("calidad_envases_articulos")
    .select("id, codigo, descripcion, grupo, grupo_seguridad, stock_actual, stock_seguridad")
    .eq("activo", true)
    .order("codigo");

  // Cuándo se leyó la planilla. Es parte de lo que hay que saber para leer el
  // stock: el número puede tener horas.
  const sync = await ultimaSincronizacionDe(supabase, "calidad", "envases_articulos");

  return (
    <StockClient
      articulos={(data ?? []) as ArticuloEnPantalla[]}
      puedeOperar={nivel === "edicion" || nivel === "admin"}
      puedeSincronizar={!limitado}
      sync={sync}
    />
  );
}
