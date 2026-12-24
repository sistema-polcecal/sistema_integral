import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeMantenimiento } from "@/lib/mantenimiento/auth";
import { traerTodo } from "@/lib/core/paginado";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { hayCredencialesOdoo, avisoDeCredencialesFaltantes } from "@/lib/odoo/client";
import { periodoDeCostos } from "@/lib/mantenimiento/periodoDeCostos";
import {
  leerGastoDeMantenimiento,
  type EquipoNoMedible,
} from "@/lib/mantenimiento/gastoDeMantenimiento";
import { armarGrilla, mesesDelPeriodo, type Grilla } from "@/lib/mantenimiento/costoPorMaquina";
import CostosClient from "./CostosClient";

/**
 * Cuánto costó mantener cada máquina, mes por mes.
 *
 * El número sale de Odoo y no del SdG: de los tres caminos propios que el
 * sistema tiene para llegar de un gasto a una máquina, el mejor cubre el 19,6 %
 * y la contabilidad cubre el 85 % de los repuestos. El porqué medido está en
 * [costoPorMaquina.ts](@/lib/mantenimiento/costoPorMaquina).
 *
 * **Los equipos se leen todos, sin filtrar por `is_active`**: una máquina dada
 * de baja en marzo igual costó plata en febrero, y filtrarla dejaría ese gasto
 * sin contar en ningún lado. Es el mismo criterio que Disponibilidad.
 *
 * Si Odoo no contesta, la pantalla dice **qué dijo Odoo, sin traducir**, en vez
 * de mostrar una grilla vacía: una grilla en cero y una grilla que no se pudo
 * leer se ven igual y significan lo opuesto.
 */
export default async function CostosPage({
  searchParams,
}: {
  // Next entrega `string | string[]`: un parametro repetido en la URL llega
  // como arreglo, y `periodoDeCostos` es quien lo descarta.
  searchParams: Promise<{ desde?: string | string[]; hasta?: string | string[] }>;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Antes que nada: el gasto sale de Odoo con la credencial del servidor, así
  // que acá no hay RLS que cubra la falta de permiso.
  const lectura = await lecturaDeMantenimiento(supabase, user.id);
  if (!lectura) redirect("/");
  const { db } = lectura;

  const { desde, hasta } = periodoDeCostos(await searchParams, hoyEnArgentina());

  if (!hayCredencialesOdoo()) {
    return <CostosClient desde={desde} hasta={hasta} error={avisoDeCredencialesFaltantes()} />;
  }

  const equiposDb = await traerTodo<{ code: string | null; name: string | null }>((de, a) =>
    db.from("equipos").select("code, name").order("code").range(de, a)
  );

  const equipos = equiposDb
    .filter((e) => String(e.code ?? "").trim())
    .map((e) => ({
      codigo: String(e.code).trim(),
      nombre: String(e.name ?? e.code).trim(),
    }));

  let grilla: Grilla;
  let noMedibles: EquipoNoMedible[];
  let cuentasQueFaltan: string[];

  try {
    const lectura = await leerGastoDeMantenimiento(equipos, desde, hasta);
    grilla = armarGrilla(
      lectura.lineas,
      lectura.codigoPorAnalyticId,
      new Map(equipos.map((e) => [e.codigo, e.nombre])),
      mesesDelPeriodo(desde, hasta)
    );
    noMedibles = lectura.noMedibles;
    cuentasQueFaltan = lectura.cuentasQueFaltan;
  } catch (error) {
    /*
     * El cliente de Odoo ya lanza un `Error` con el mensaje de Odoo pasado por
     * `mensajeDeOdoo()`, así que acá no se traduce de nuevo: se muestra lo que
     * dijo Odoo, que es la regla del repo — un diagnóstico que no se distingue
     * de otro no es un diagnóstico.
     */
    return (
      <CostosClient
        desde={desde}
        hasta={hasta}
        error={error instanceof Error ? error.message : String(error)}
      />
    );
  }

  return (
    <CostosClient
      desde={desde}
      hasta={hasta}
      grilla={grilla}
      noMedibles={noMedibles}
      cuentasQueFaltan={cuentasQueFaltan}
    />
  );
}
