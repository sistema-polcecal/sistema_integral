import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lecturaDeCantera } from "@/lib/cantera/auth";
import { traerBochon, traerYacimientos } from "@/lib/cantera/consultas";
import { sinFactura } from "@/lib/cantera/recortes";
import BochonClient from "./BochonClient";

/** El editor de un bochón. La conciliación de su factura es de finanzas. */
export default async function BochonPage({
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

  const bochon = await traerBochon(db, codigo);
  if (!bochon) notFound();

  const yacimientos = await traerYacimientos(db);
  const yacimiento = yacimientos.find((y) => y.id === bochon.yacimiento_id) ?? null;

  return (
    <BochonClient
      // La factura no la ve un limitado: tampoco le viaja.
      bochon={limitado ? sinFactura(bochon) : bochon}
      yacimiento={yacimiento}
      puedeEditar={lectura.puedeEditar}
      puedeFacturar={lectura.puedeFacturar}
      esAdmin={lectura.esAdmin}
    />
  );
}
