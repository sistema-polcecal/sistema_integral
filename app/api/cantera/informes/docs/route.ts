import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { tieneAccesoCantera } from "@/lib/cantera/auth";
import { traerDatosParaInforme, traerTablasDeAcarreo } from "@/lib/cantera/consultas";
import { armarInforme } from "@/lib/cantera/informe";
import { armarInformeCompleto } from "@/lib/cantera/informeTablas";
import { armarDocxDelInforme } from "@/lib/cantera/informeDocx";
import { periodoDelInforme } from "@/lib/cantera/informePeriodo";
import { generarDocumentoDesdeDocx } from "@/lib/core/driveDocs";
import { hayCredencialesGoogle } from "@/lib/core/google";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { validar, errorDeValidacion } from "@/lib/core/validar";

/**
 * "Generar en Google Docs": arma el encabezado, las tablas y los gráficos del
 * informe del período, con el formato del informe mensual en papel, y lo deja
 * como un Google Doc en la carpeta de Drive configurada. Contesta con el link
 * para abrirlo. No escribe ningún texto: eso lo agrega quien edita el Doc.
 *
 * Si ya había un Doc con ese nombre en la carpeta, le reemplaza el contenido
 * (mismo link, y el anterior queda en el historial de versiones del Doc).
 *
 * Las tablas y las cifras se calculan acá, de los datos; los gráficos llegan
 * del navegador como PNG porque dibujarlos en el servidor no tiene tipografías
 * (ver `lib/cantera/graficosPng.ts`). El `.docx` y la conversión a Doc están en
 * `lib/cantera/informeDocx.ts` y `lib/core/driveDocs.ts`.
 *
 * - 503: falta la credencial de Google o la carpeta de destino.
 * - 422: no hay nada en el período para informar.
 * - 500: Google rechazó la subida, con lo que dijo sin traducir.
 */

export const maxDuration = 60;

/** Un PNG empieza siempre con estos ocho bytes. */
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAXIMO_POR_GRAFICO = 1_500_000;

// `hasta` no puede ir con `z.iso.date()`: `rangoDelMes` arma el último día como 31
// aunque el mes tenga 30, y el informe lo toma así (ver `mesCompleto`).
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "tiene que ser una fecha AAAA-MM-DD");
const esquema = z.object({
  desde: fecha,
  hasta: fecha,
  graficos: z.record(z.string().max(40), z.string().max(MAXIMO_POR_GRAFICO * 1.4)),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  if (!(await tieneAccesoCantera(supabase, user.id))) {
    return NextResponse.json({ error: "Sin acceso a Cantera" }, { status: 403 });
  }

  const carpeta = process.env.GOOGLE_DRIVE_INFORMES_CANTERA_FOLDER_ID;
  if (!hayCredencialesGoogle() || !carpeta) {
    return NextResponse.json(
      {
        error:
          "Google Docs no está configurado: falta GOOGLE_DRIVE_INFORMES_CANTERA_FOLDER_ID " +
          "(una carpeta dentro de una unidad compartida). Ver docs/VARIABLES-VERCEL.md.",
      },
      { status: 503 }
    );
  }

  const resultado = validar(esquema, await cuerpoJson(request));
  if (!resultado.ok) return errorDeValidacion(resultado.problemas);
  const { desde, hasta } = resultado.datos;

  // Las imágenes: sólo PNG de verdad. Lo que no lo sea se descarta; ese gráfico
  // queda afuera del documento en vez de meter cualquier cosa adentro.
  const graficos: Record<string, Buffer> = {};
  for (const [id, base64] of Object.entries(resultado.datos.graficos)) {
    const png = Buffer.from(base64, "base64");
    if (png.length > 0 && png.length <= MAXIMO_POR_GRAFICO && png.subarray(0, 8).equals(FIRMA_PNG)) graficos[id] = png;
  }

  const { voladuras, bochones } = await traerDatosParaInforme(supabase);
  const informe = armarInforme(desde, hasta, voladuras, bochones);
  if (informe.perforaciones.length + informe.voladuras.length + informe.bochones.length === 0) {
    return NextResponse.json({ error: "No hay perforaciones, voladuras ni bochones en ese período." }, { status: 422 });
  }

  const ahora = new Date();
  const completo = { ...armarInformeCompleto(informe, ahora), acarreo: await traerTablasDeAcarreo(supabase, desde, hasta) };
  const vigencia = ahora.toLocaleDateString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  try {
    const docx = await armarDocxDelInforme({ completo, graficos, vigencia });
    const doc = await generarDocumentoDesdeDocx(periodoDelInforme(desde, hasta).nombreDelArchivo, docx, carpeta);
    return NextResponse.json({
      url: doc.url,
      nombre: doc.nombre,
      sobrescrito: doc.sobrescrito,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No se pudo crear el documento" }, { status: 500 });
  }
}
