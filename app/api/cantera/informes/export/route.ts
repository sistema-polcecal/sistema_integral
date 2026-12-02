import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { tieneAccesoCantera } from "@/lib/cantera/auth";
import { traerDatosParaInforme } from "@/lib/cantera/consultas";
import { armarInforme } from "@/lib/cantera/informe";
import { armarInformeCompleto } from "@/lib/cantera/informeTablas";
import { armarExcelDelInforme } from "@/lib/cantera/informeExcel";

/**
 * El .xlsx del informe: la misma hoja `INFORME <MES> <AÑO>` de la planilla
 * "CONTROL DE CANTERAS" —las siete tablas con sus colores y los seis gráficos—,
 * armada con el mismo `InformeCompleto` que dibuja la pantalla, así que no
 * pueden diferir. Los gráficos son nativos de Excel: leen de unos bloques de
 * datos a la derecha de las tablas (columna N), como en la planilla.
 *
 * Cómo se arma el archivo (exceljs para las celdas, y el zip a mano para los
 * gráficos, que exceljs no sabe hacer) está en `lib/cantera/informeExcel.ts`.
 */

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await tieneAccesoCantera(supabase, user.id))) {
    return NextResponse.json({ error: "Sin acceso a Cantera" }, { status: 403 });
  }

  const url = new URL(request.url);
  const desde = url.searchParams.get("desde");
  const hasta = url.searchParams.get("hasta");
  if (!desde || !hasta || !/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return NextResponse.json({ error: "Faltan desde/hasta (YYYY-MM-DD)" }, { status: 400 });
  }

  const { voladuras, bochones } = await traerDatosParaInforme(supabase);
  const informe = armarInformeCompleto(armarInforme(desde, hasta, voladuras, bochones));
  const buffer = await armarExcelDelInforme(informe);

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="cantera_informe_${desde}_a_${hasta}.xlsx"`,
    },
  });
}
