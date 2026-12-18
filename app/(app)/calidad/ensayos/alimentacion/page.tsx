import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { nivelCalidadDe } from "@/lib/calidad/auth";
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

  const nivel = await nivelCalidadDe(supabase, user.id);
  if (!nivel) redirect("/");

  const ensayos = await traerEnsayos(supabase);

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
