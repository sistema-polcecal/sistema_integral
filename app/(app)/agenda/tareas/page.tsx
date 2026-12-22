import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { hoyEnArgentina } from "@/lib/core/fechas";
import { traerTodo } from "@/lib/core/paginado";
import { usuarioActual } from "@/lib/core/sesion";
import PestanasDeLaAgenda from "../PestanasDeLaAgenda";
import type { Persona } from "./FichaDeTarea";
import TableroClient from "./TableroClient";

/**
 * El tablero de tareas entre áreas.
 *
 * Lo ve cualquiera con sesión y no hay permiso de módulo que comprobar: el
 * layout de `(app)` ya pide sesión. Las tarjetas las lee el cliente de
 * `GET /api/tareas`; de acá salen el «hoy», para que lo vencido se decida en
 * fecha de Argentina y no con el reloj del navegador, y a quién se le puede
 * asignar.
 *
 * El padrón se lee con el cliente admin porque con la sesión `usuarios` sólo
 * deja leer la fila propia. Con sesión alcanza —cualquiera asigna a
 * cualquiera— y de cada persona salen sólo nombre y apellido.
 */
export default async function TareasPage() {
  const user = await usuarioActual();
  if (!user) redirect("/login");

  let usuarios: Persona[] = [];
  let errorDelPadron = "";
  try {
    const admin = createAdminClient();
    usuarios = await traerTodo((desde, hasta) =>
      admin
        .from("usuarios")
        .select("id, nombre, apellido")
        .eq("activo", true)
        .order("apellido")
        .order("id")
        .range(desde, hasta)
    );
  } catch (e) {
    errorDelPadron = e instanceof Error ? e.message : String(e);
  }

  return (
    <div className="space-y-4">
      <PestanasDeLaAgenda activa="/agenda/tareas" />
      {errorDelPadron && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          No se pudo leer a quién asignar las tareas: {errorDelPadron}
        </p>
      )}
      <TableroClient hoy={hoyEnArgentina()} usuarios={usuarios} yoId={user.id} />
    </div>
  );
}
