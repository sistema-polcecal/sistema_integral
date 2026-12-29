import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeCantera } from "@/lib/cantera/auth";
import {
  traerConsumos,
  traerInsumos,
  traerVoladura,
  traerYacimientos,
} from "@/lib/cantera/consultas";
import { insumosUsados, sinFactura } from "@/lib/cantera/recortes";
import VoladuraClient from "./VoladuraClient";

/**
 * El editor de una voladura: la etapa de perforación y la de voladura, con el
 * monto y las toneladas que se recalculan a medida que se carga, y la grilla de
 * consumos que alimenta el monto de la voladura.
 *
 * La conciliación de facturas (vincular la de Odoo, marcar conforme) es de
 * finanzas: el bloque sólo se muestra si `puedeFacturar`, uno por etapa —
 * perforación y voladura pueden facturarse por separado y no necesariamente
 * el mismo contratista.
 */
export default async function VoladuraPage({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  const { codigo } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `db` es sólo para `cantera_*`: a un permiso limitado a secciones la base se
  // las niega.
  const lectura = await lecturaDeCantera(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, limitado } = lectura;

  const voladura = await traerVoladura(db, codigo);
  if (!voladura) notFound();

  const [yacimientos, consumos, insumos] = await Promise.all([
    traerYacimientos(db),
    traerConsumos(db, codigo),
    traerInsumos(db, true),
  ]);
  const yacimiento = yacimientos.find((y) => y.id === voladura.yacimiento_id) ?? null;

  return (
    <VoladuraClient
      // A un limitado no le viajan la factura, que no ve, ni el catálogo de
      // insumos con sus precios: sólo los que esta voladura usó.
      voladura={limitado ? sinFactura(voladura) : voladura}
      yacimiento={yacimiento}
      consumos={consumos}
      insumos={limitado ? insumosUsados(insumos, consumos) : insumos}
      puedeEditar={lectura.puedeEditar}
      puedeFacturar={lectura.puedeFacturar}
      esAdmin={lectura.esAdmin}
    />
  );
}
