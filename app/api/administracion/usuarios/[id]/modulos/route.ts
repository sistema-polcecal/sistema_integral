import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { es_admin_check } from "@/lib/core/route-utils";
import { cuerpoJson } from "@/lib/core/cuerpo";
import { auditar, nombreParaAuditoria } from "@/lib/core/auditoria";
import { ganoAlgo, permisosComoTexto, problemaDeLosGrants, type GrantComparable } from "@/lib/core/cambioDePermisos";

/**
 * Reemplaza el set completo de grants (usuario_modulos) de un usuario.
 * Body: { grants: { modulo, nivel, secciones? }[] }
 *  - `modulo`: uno de `MODULOS_ORDEN` (misma fuente que la navegación: una
 *    lista propia acá ya dejó afuera a Compras una vez).
 *  - `nivel`: "lectura" | "edicion" | "admin".
 *  - `secciones`: ausente o null = el módulo entero. Si viene, es una lista no
 *    vacía de claves de `SECCIONES[modulo]` y sólo con nivel "lectura".
 *    Omitirla al reenviar un permiso limitado lo AGRANDA al módulo entero, así
 *    que la pantalla la manda siempre.
 * Un módulo ausente del array = sin acceso a ese módulo.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const check = await es_admin_check(supabase);
  if (check) return check;

  const body = await cuerpoJson(request);
  const grants = Array.isArray(body.grants) ? body.grants : [];
  const problema = problemaDeLosGrants(grants);
  if (problema) return NextResponse.json({ error: problema }, { status: 400 });
  const despues: GrantComparable[] = (grants as GrantComparable[]).map((g) => ({
    modulo: g.modulo,
    nivel: g.nivel,
    secciones: g.secciones ?? null,
  }));

  const admin = createAdminClient();

  // Lo que había antes, para poder decir qué cambió. `usuario_modulos` no tiene
  // historial propio —son 72 filas con `usuario_id, modulo, nivel` y ni una
  // columna de cuándo ni de quién— así que sin leerlo acá el antes se pierde.
  const { data: antes } = await admin
    .from("usuario_modulos")
    .select("modulo, nivel, secciones")
    .eq("usuario_id", id);

  const { error: errorDelete } = await admin.from("usuario_modulos").delete().eq("usuario_id", id);
  if (errorDelete) return NextResponse.json({ error: errorDelete.message }, { status: 500 });

  if (despues.length > 0) {
    const { error: errorInsert } = await admin
      .from("usuario_modulos")
      .insert(despues.map((g) => ({ usuario_id: id, modulo: g.modulo, nivel: g.nivel, secciones: g.secciones })));
    if (errorInsert) return NextResponse.json({ error: errorInsert.message }, { status: 500 });
  }

  /*
   * Quién le dio acceso a quién, que hasta el 05/10/2026 no quedaba en ningún
   * lado. Esta ruta reemplaza el set completo, así que la acción se decide por
   * si el usuario gana algo que no tenía —un módulo, un nivel, una sección, o
   * pasar de limitado a entero—: `conceder_acceso` si gana, `quitar_acceso` si
   * no. Hasta el 18/12/2026 se decidía contando filas, y achicar un permiso a
   * una sección dejaba la cuenta igual y el registro decía «conceder».
   *
   * El antes y el después van como texto ordenado para que la diferencia se lea
   * de un vistazo en una consulta SQL, que es como se consulta esto por ahora.
   * El limitado lleva sus secciones: `inventario:lectura[stock]`.
   */
  const antesComparable = (antes ?? []) as GrantComparable[];
  const textoAntes = permisosComoTexto(antesComparable);
  const textoDespues = permisosComoTexto(despues);

  const { data: { user } } = await supabase.auth.getUser();
  const { data: quien } = user
    ? await supabase.from("usuarios").select("nombre, apellido, email").eq("id", user.id).maybeSingle()
    : { data: null };

  const registro = await auditar(supabase, {
    modulo: "administracion",
    entidad: "usuario_modulos",
    entidadId: id,
    accion: ganoAlgo(antesComparable, despues) ? "conceder_acceso" : "quitar_acceso",
    usuario: user ? { id: user.id, nombre: nombreParaAuditoria(quien) } : null,
    valorAnterior: textoAntes,
    valorNuevo: textoDespues,
  });

  return NextResponse.json({ ok: true, auditoria_error: registro.ok ? null : registro.error });
}
