import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { usuarioActual } from "@/lib/core/sesion";
import { lecturaDeCalidad } from "@/lib/calidad/auth";
import { traerLimites, traerMuestra, traerProductos } from "@/lib/calidad/ensayos/consultas";
import MuestraClient from "./MuestraClient";

/** Una muestra: la medición al lado del resultado, y se corrige acá mismo. */
export default async function MuestraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const user = await usuarioActual();
  if (!user) redirect("/login");

  // `db` es para las tablas de Calidad: la sesión, o el cliente admin para un
  // permiso limitado a esta sección.
  const lectura = await lecturaDeCalidad(supabase, user.id);
  if (!lectura) redirect("/");
  const { db, nivel } = lectura;

  const [datos, productos, limites] = await Promise.all([
    traerMuestra(db, id),
    traerProductos(db),
    traerLimites(db),
  ]);

  if (!datos) notFound();

  // Quién la cargó y quién la tocó por última vez, **con el cliente admin**.
  // Con la sesión esto devuelve a lo sumo una fila: `usuarios_select_self` sólo
  // deja ver la propia a quien no es `admin_sistema`, así que `nombreDe` cae en
  // su «alguien» para toda muestra que no haya cargado quien mira. Medido el
  // 30/11/2026: las 155 muestras las cargó Mayra Benítez, y de las otras cuatro
  // personas con acceso a Calidad que no son `admin_sistema` —Enzo, Alejandro,
  // Luna y Martín— ninguna leía un nombre en ninguna muestra.
  //
  // A diferencia de `/seguridad-higiene/condiciones`, acá lo que se rompe es un
  // renglón informativo y no un flujo: degrada a «alguien» y nadie queda sin
  // poder hacer su trabajo. Se arregla igual porque es el mismo defecto, no
  // porque duela lo mismo.
  //
  // El permiso lo pone esta página, que ya redirigió a quien no tenga Calidad o esta sección.
  // Y se piden sólo los dos ids que la muestra ya nombra, no el padrón.
  const { data: quienes } = await createAdminClient()
    .from("usuarios")
    .select("id, nombre")
    .in(
      "id",
      [datos.muestra.cargado_por, datos.muestra.actualizado_por].filter(
        (x): x is string => x !== null
      )
    );

  const nombreDe = (id: string | null) =>
    id ? (quienes ?? []).find((u) => u.id === id)?.nombre ?? "alguien" : null;

  return (
    <MuestraClient
      muestra={datos.muestra}
      retenidos={datos.retenidos}
      productos={productos}
      limites={limites}
      puedeEditar={nivel === "edicion" || nivel === "admin"}
      cargadoPor={nombreDe(datos.muestra.cargado_por)}
      actualizadoPor={nombreDe(datos.muestra.actualizado_por)}
    />
  );
}
