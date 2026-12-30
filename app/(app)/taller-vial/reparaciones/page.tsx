import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeTallerVial } from "@/lib/tallerVial/auth";
import { traerEquiposTallerVial, traerReparaciones } from "@/lib/tallerVial/consultas";
import { equiposDeEsasFilas, reparacionSinAutor } from "@/lib/tallerVial/recortes";
import ReparacionesClient from "./ReparacionesClient";

/**
 * El historial de reparaciones de los equipos móviles. Se carga desde acá —
 * no espeja ninguna planilla, a diferencia de las cargas de combustible y
 * los estados diarios.
 */
export default async function ReparacionesTallerVialPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `db` es sólo para `taller_vial_*`: a un permiso limitado a secciones la base
  // se las niega. Lo demás sigue con la sesión.
  const lectura = await lecturaDeTallerVial(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  const [equipos, reparaciones] = await Promise.all([
    traerEquiposTallerVial(supabase),
    traerReparaciones(db),
  ]);

  return (
    <ReparacionesClient
      // A un limitado no le viaja lo que la pantalla no le dibuja.
      equipos={limitado ? equiposDeEsasFilas(equipos, reparaciones.map((r) => r.equipo_id)) : equipos}
      reparaciones={limitado ? reparaciones.map(reparacionSinAutor) : reparaciones}
      puedeEditar={lectura.puedeEditar}
    />
  );
}
