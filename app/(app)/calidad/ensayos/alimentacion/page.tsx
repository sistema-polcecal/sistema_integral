import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { lecturaDeCalidad } from "@/lib/calidad/auth";
import { traerEnsayos } from "@/lib/calidad/alimentacion/consultas";
import { losSeisPorMolino, MOLINOS, tablaDeUnMolino } from "@/lib/calidad/alimentacion/pantalla";
import { hoyEnArgentina } from "@/lib/core/fechas";
import AlimentacionClient from "./AlimentacionClient";

/**
 * La alimentación de los molinos: lo que el laboratorio carga —la granulometría
 * de la piedra que entra a Filler 1 y a Filler 2— y los seis números que mira
 * gerencia.
 *
 * Los porcentajes se calculan acá, una sola vez y con las funciones del motor, y
 * la pantalla sólo los dibuja. Ver docs/superpowers/specs/2026-12-03-calidad-alimentacion-f1-y-f2-design.md.
 */
export default async function AlimentacionPage() {
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // `db` es para las tablas de Calidad: la sesión, o el cliente admin para un
  // permiso limitado a esta sección.
  const lectura = await lecturaDeCalidad(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, nivel } = lectura;

  const ensayos = await traerEnsayos(db);

  return (
    <AlimentacionClient
      ensayos={ensayos}
      losSeis={losSeisPorMolino(ensayos)}
      tablas={Object.fromEntries(
        MOLINOS.map((m) => [m, tablaDeUnMolino(ensayos.filter((e) => e.molino === m))])
      ) as Record<(typeof MOLINOS)[number], ReturnType<typeof tablaDeUnMolino>>}
      puedeEditar={nivel === "edicion" || nivel === "admin"}
      hoy={hoyEnArgentina()}
    />
  );
}
