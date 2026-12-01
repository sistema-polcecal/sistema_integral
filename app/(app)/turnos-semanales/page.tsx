import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ConfirmProvider } from "@/components/ConfirmProvider";
import { semanaDe } from "@/lib/core/fechas";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { quienPregunta } from "@/lib/rrhh/turnosDeLaSemana/lecturas";
import {
  puedeCargarLosTurnos,
  puedeVerLosTurnos,
} from "@/lib/rrhh/turnosDeLaSemana/permisos";
import TurnosSemanalesClient from "./TurnosSemanalesClient";

/**
 * Los turnos de la semana: quién va en qué turno y en qué puesto.
 *
 * ## POR QUÉ VIVE ACÁ Y NO EN `/rrhh`
 *
 * No es una preferencia de orden. `app/(app)/rrhh/layout.tsx` hace
 * `redirect("/")` a cualquiera que no tenga un grant de `rrhh`, **antes** de
 * que corra la llave de la ruta. Colgada de ahí, las cinco personas de
 * Producción que el permiso de esta pantalla habilita —medido el 30/11/2026—
 * ni llegarían: el layout las echa primero y sin ningún error visible.
 *
 * Es el mismo arreglo que ya tienen **Disponibilidad** y la **Agenda**: una
 * pantalla transversal que vive afuera y se enlaza desde los tableros que la
 * necesitan, aunque sus datos sean de RR.HH. y su API cuelgue de
 * `app/api/rrhh/`.
 *
 * Por lo mismo hay que montar `ConfirmProvider` acá: no se hereda del layout
 * de RR.HH. `NivelRrhhProvider` no hace falta, porque el nivel que manda en
 * esta pantalla no es el de RR.HH.
 *
 * ## QUÉ DECIDE ESTA PÁGINA Y QUÉ NO
 *
 * Decide si se dibuja o no, y si se dibuja con los desplegables habilitados.
 * **Lo que impide cargar igual es la ruta**, con `puedeCargarLosTurnos`: si
 * esto se olvidara, el POST seguiría contestando 403. El recorte del motivo de
 * una ausencia tampoco se hace acá: lo hace `proyectarLaSemana()` en el
 * servidor, para que no dependa de que la pantalla esconda una columna.
 */
export default async function TurnosSemanalesPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const quien = await quienPregunta(supabase, user.id);
  if (!quien || !puedeVerLosTurnos(quien.rol, quien.grants)) redirect("/");

  return (
    <ConfirmProvider>
      <TurnosSemanalesClient
        lunesInicial={semanaDe(hoyEnArgentina())[0]}
        puedeCargar={puedeCargarLosTurnos(quien.rol, quien.grants)}
      />
    </ConfirmProvider>
  );
}
