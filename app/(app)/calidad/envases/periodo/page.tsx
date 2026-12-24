import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { lecturaDeCalidad } from "@/lib/calidad/auth";
import { traerTodo } from "@/lib/core/paginado";
import type {
  ArticuloDelInforme, MovimientoDelInforme,
} from "@/lib/calidad/envases/informe";
import PeriodoClient from "./PeriodoClient";

export default async function PeriodoPage() {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // `db` es para las tablas de Calidad: la sesión, o el cliente admin para un
  // permiso limitado a esta sección.
  const lectura = await lecturaDeCalidad(supabase, user.id);
  if (!lectura) redirect("/");
  const { db } = lectura;

  const [articulos, movimientos] = await Promise.all([
    traerTodo<ArticuloDelInforme>((desde, hasta) =>
      db
        .from("calidad_envases_articulos")
        .select("id, codigo, grupo, stock_actual")
        .eq("activo", true)
        .range(desde, hasta)
    ),
    traerTodo<MovimientoDelInforme>((desde, hasta) =>
      db
        .from("calidad_envases_movimientos")
        .select("articulo_id, fecha, entrada, salida, rotura, despacho")
        .range(desde, hasta)
    ),
  ]);

  return <PeriodoClient articulos={articulos} movimientos={movimientos} />;
}
