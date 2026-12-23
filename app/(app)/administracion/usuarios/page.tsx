import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { esAdminDelNucleo } from "@/lib/core/access";
import { leerLasCasillasSinBuzon } from "@/lib/agenda/casillasSinBuzon";
import UsuariosClient from "./UsuariosClient";

export default async function UsuariosPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: usuario } = await supabase.from("usuarios").select("rol").eq("id", user.id).single();
  if (!esAdminDelNucleo(usuario?.rol)) redirect("/");

  const admin = createAdminClient();

  // El `select` va en una sola cadena literal: partido en dos con un `+`,
  // Supabase pierde la inferencia y todo lo que sale queda como error de
  // string. Es la trampa que el README de migraciones deja anotada.
  const [{ data: usuarios }, { data: areas }, casillas] = await Promise.all([
    admin
      .from("usuarios")
      .select("id, email, nombre, apellido, rol, activo, puede_usar_asistente, usuario_modulos(id, modulo, nivel, secciones), usuario_areas_compras(area_id)")
      .order("email"),
    // De qué área es cada uno decide qué requerimientos ve primero en Mis
    // pedidos. No es un permiso —la lectura de compras es abierta desde la
    // 018— pero se carga acá porque el área de una persona no es una
    // preferencia suya.
    admin.from("compras_areas").select("id, nombre").eq("activo", true).order("orden"),
    // Quién tiene una casilla que el Workspace no reconoce. Es la pantalla
    // donde se arregla —desactivar y volver a crear bien—, así que el aviso
    // `agenda-casillas-sin-buzon` lleva acá.
    leerLasCasillasSinBuzon(admin),
  ]);

  return (
    <UsuariosClient
      usuariosIniciales={usuarios ?? []}
      areas={areas ?? []}
      sinBuzonInicial={casillas.porUsuario}
      sinBuzonComprobadoInicial={casillas.comprobado}
    />
  );
}
