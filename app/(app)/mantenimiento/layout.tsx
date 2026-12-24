import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { nivelMantenimientoDe } from "@/lib/mantenimiento/auth";
import { NivelMantenimientoProvider } from "@/lib/mantenimiento/context";

export default async function MantenimientoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Con la ruta del pedido: un permiso limitado entra sólo a sus secciones.
  const nivel = await nivelMantenimientoDe(supabase, user.id);
  if (!nivel) redirect("/");

  return (
    <NivelMantenimientoProvider nivel={nivel}>
      {children}
    </NivelMantenimientoProvider>
  );
}
