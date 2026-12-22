import { hoyEnArgentina } from "@/lib/core/fechas";
import PestanasDeLaAgenda from "../PestanasDeLaAgenda";
import TableroClient from "./TableroClient";

/**
 * El tablero de tareas entre áreas.
 *
 * Lo ve cualquiera con sesión y no hay permiso de módulo que comprobar: el
 * layout de `(app)` ya pide sesión. Las tarjetas las lee el cliente de
 * `GET /api/tareas`; de acá sale sólo el «hoy», para que lo vencido se decida
 * en fecha de Argentina y no con el reloj del navegador.
 */
export default function TareasPage() {
  return (
    <div className="space-y-4">
      <PestanasDeLaAgenda activa="/agenda/tareas" />
      <TableroClient hoy={hoyEnArgentina()} />
    </div>
  );
}
