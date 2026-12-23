import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { accesoInventarioDe } from "@/lib/inventario/auth";
import { ultimaSincronizacionDe } from "@/lib/core/sincronizaciones";
import StockClient from "./StockClient";

export default async function StockPage() {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // Entra también quien tiene un permiso de lectura limitado a Stock: para él
  // `nivel` es null —no tiene el módulo— y por eso no pide ni opera.
  const { nivel, puedeVerStock } = await accesoInventarioDe(supabase, user.id);
  if (!puedeVerStock) redirect("/");

  // Pedir y traer de la planilla son del módulo entero; el limitado a Stock
  // sólo mira.
  const tieneElModulo = nivel !== null;

  // Cuándo se leyó la planilla por última vez, y los catálogos del alta de
  // Compras. Los tres catálogos son chicos y van acá porque el modal los
  // necesita apenas alguien aprieta Pedir — lo mismo que hace `/inventario/reponer`.
  // A quien no puede pedir no se le leen.
  const [sync, { data: areas }, { data: empresas }, { data: ubicaciones }] =
    await Promise.all([
      ultimaSincronizacionDe(supabase, "inventario", "articulos"),
      tieneElModulo
        ? supabase.from("compras_areas").select("id, nombre").eq("activo", true).order("orden")
        : Promise.resolve({ data: [] }),
      tieneElModulo
        ? supabase.from("empresas").select("id, nombre").order("nombre")
        : Promise.resolve({ data: [] }),
      tieneElModulo
        ? supabase.from("compras_ubicaciones").select("id, nombre").eq("activo", true).order("orden")
        : Promise.resolve({ data: [] }),
    ]);

  return (
    <StockClient
      // Cargar un movimiento es operar el inventario; pedir un material no.
      // `puedeOperar` gobierna el botón de movimiento y nada más. El de pedir
      // lo ve todo el que tiene el módulo, que es como lo dejó la 018 a
      // propósito; quien tiene sólo la sección Stock no lo ve.
      puedeOperar={nivel === "edicion" || nivel === "admin"}
      puedePedir={tieneElModulo}
      sync={sync}
      areas={areas ?? []}
      empresas={empresas ?? []}
      ubicaciones={ubicaciones ?? []}
    />
  );
}
