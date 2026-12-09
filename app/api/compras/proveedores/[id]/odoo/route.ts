import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { es_admin_check } from "@/lib/core/route-utils";
import { validar, errorDeValidacion } from "@/lib/core/validar";
import { traerTodo } from "@/lib/core/paginado";
import { normalizarCuit } from "@/lib/core/cuit";
import { auditar, nombreParaAuditoria } from "@/lib/core/auditoria";
import {
  hayCredencialesOdoo, avisoDeCredencialesFaltantes, mensajeDeOdoo,
} from "@/lib/odoo/client";
import {
  buscarPartnersParaEnlazar, leerPartnerParaEnlazar, MINIMO_DE_CARACTERES,
} from "@/lib/odoo/partnersParaEnlazar";
import { empresasDelEnlace, decidirCopiaDeCuit } from "@/lib/compras/enlaceAMano";
import { empresaParaGuardar } from "@/lib/compras/altaDeProveedor";
import {
  planDelEnlace, avisoDeLaCopiaDeCuit, parDeAuditoria, contextoDeAuditoria,
  mensajeDelChoque, filaDelEnlaceAMano, type EstadoDeUnaEmpresa,
} from "@/lib/compras/planDelEnlace";

/**
 * El enlace a mano de un proveedor del SdG con un `res.partner` de Odoo.
 * `/api/compras/proveedores/<id>/odoo` — sólo admin.
 *
 *  - `GET ?q=`  busca los partners entre los que elegir.
 *  - `POST`     crea el enlace (`proveedores_odoo`, con `enlazado_a_mano`).
 *  - `DELETE`   lo borra.
 *
 * **Ninguna le escribe a Odoo.** El `res.partner` nuevo lo crea la generación de
 * la orden de compra, que es donde hay una compra de verdad detrás.
 *
 * Qué se puede enlazar, qué se avisa y qué CUIT se copia lo deciden
 * `lib/compras/enlaceAMano.ts` y `lib/compras/planDelEnlace.ts`, con tests;
 * acá queda lo que no se puede sacar de ahí: leer, escribir y auditar.
 *
 * ## Por qué `corregir` y no otro verbo
 *
 * Un enlace decide a qué proveedor de Odoo le llega la orden de compra, y
 * cambiarlo es pasar de un valor a otro (de «ninguno» a un partner, o de un
 * partner a «ninguno»). Es el único de los nueve verbos que es eso, y es el que
 * **necesita** `valor_anterior` y `valor_nuevo`. El registro va antes de la
 * escritura: si no entra, no se escribe.
 */
export const maxDuration = 60;

const Parametros = z.object({
  q: z.string().trim().min(MINIMO_DE_CARACTERES, "Escribí al menos tres letras o el CUIT"),
});

const CuerpoDelEnlace = z.object({
  odoo_partner_id: z.number().int().positive("Falta elegir el proveedor de Odoo"),
  empresa_id: z.string().nullish(),
  trabaja_con_ambas: z.boolean().nullish(),
  confirmar: z.boolean().nullish(),
});

const CuerpoDelDesenlace = z.object({
  empresa_id: z.string().min(1, "Falta decir de qué empresa es el enlace"),
});

type Contexto = { params: Promise<{ id: string }> };

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ProveedorDelEnlace {
  id: string;
  nombre: string;
  cuit: string | null;
  empresa_id: string | null;
  trabaja_con_ambas: boolean;
}

/**
 * El proveedor de la url, o la respuesta 404. La url nombra al proveedor y una
 * ruta que no lo mira miente: un id que no existe tiene que contestar 404 y no
 * una lista de candidatos que parece válida.
 */
async function proveedorDeLaUrl(
  admin: ReturnType<typeof createAdminClient>,
  id: string
): Promise<{ proveedor: ProveedorDelEnlace } | { respuesta: NextResponse }> {
  const noExiste = {
    respuesta: NextResponse.json({ error: "Ese proveedor no existe" }, { status: 404 }),
  };
  // Un id mal formado no es un uuid: Postgres lo rechazaría con un 22P02.
  if (!ES_UUID.test(id)) return noExiste;

  const { data, error } = await admin
    .from("proveedores")
    .select("id, nombre, cuit, empresa_id, trabaja_con_ambas")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    return { respuesta: NextResponse.json({ error: error.message }, { status: 500 }) };
  }
  if (!data) return noExiste;
  return { proveedor: data as ProveedorDelEnlace };
}

function errorDeOdoo(e: unknown) {
  // Lo que dijo Odoo, sin traducir: un diagnóstico que no se distingue de otro
  // no es un diagnóstico. `as never` como las otras rutas: `ErrorDeOdoo` no se exporta.
  const mensaje = e instanceof Error ? e.message : mensajeDeOdoo(e as never);
  return NextResponse.json({ error: `No se pudo leer Odoo: ${mensaje}` }, { status: 502 });
}

export async function GET(request: Request, { params }: Contexto) {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  const { id } = await params;
  const admin = createAdminClient();
  const delProveedor = await proveedorDeLaUrl(admin, id);
  if ("respuesta" in delProveedor) return delProveedor.respuesta;

  const url = new URL(request.url);
  const validado = validar(Parametros, { q: url.searchParams.get("q") ?? "" });
  if (!validado.ok) return errorDeValidacion(validado.problemas);

  if (!hayCredencialesOdoo()) {
    return NextResponse.json({ error: avisoDeCredencialesFaltantes() }, { status: 503 });
  }

  try {
    return NextResponse.json(await buscarPartnersParaEnlazar(validado.datos.q));
  } catch (e) {
    return errorDeOdoo(e);
  }
}

export async function POST(request: Request, { params }: Contexto) {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  const { id } = await params;
  const admin = createAdminClient();
  const delProveedor = await proveedorDeLaUrl(admin, id);
  if ("respuesta" in delProveedor) return delProveedor.respuesta;
  const { proveedor } = delProveedor;

  const cuerpo = await request.json().catch(() => null);
  const validado = validar(CuerpoDelEnlace, cuerpo ?? {});
  if (!validado.ok) return errorDeValidacion(validado.problemas);
  const pedido = validado.datos;

  // Sólo las activas, que es el mismo conjunto que mira la pantalla
  // (`/compras/proveedores`, que filtra igual). Hoy las dos lo están, pero una
  // dada de baja con su `odoo_company_id` puesto haría que un
  // `trabaja_con_ambas` escribiera una fila que `enlacesPorProveedor()` saltea a
  // propósito: invisible en la ficha, imposible de desenlazar desde ahí, y
  // ocupando la clave primaria para siempre.
  const { data: todas, error: errorEmpresas } = await admin
    .from("empresas").select("id, nombre, odoo_company_id").eq("activo", true);
  if (errorEmpresas) return NextResponse.json({ error: errorEmpresas.message }, { status: 500 });

  const nombreDeEmpresa = new Map((todas ?? []).map((e) => [e.id as string, e.nombre as string]));
  const empresas = empresasDelEnlace(
    proveedor,
    { empresa_id: pedido.empresa_id, trabaja_con_ambas: pedido.trabaja_con_ambas },
    (todas ?? []) as { id: string; odoo_company_id: number | null }[]
  ).map((e) => ({ ...e, nombre: nombreDeEmpresa.get(e.id) ?? e.id }));

  if (empresas.length === 0) {
    return NextResponse.json(
      { error: "Falta decir de qué empresa es el proveedor: el SdG no la tiene y no se indicó." },
      { status: 400 }
    );
  }

  if (!hayCredencialesOdoo()) {
    return NextResponse.json({ error: avisoDeCredencialesFaltantes() }, { status: 503 });
  }

  // Se relee en Odoo y no se confía en lo que mandó la pantalla: lo que se
  // juzga —empresa, contacto, archivado, CUIT— tiene que salir de esta instancia.
  let candidato;
  try {
    candidato = await leerPartnerParaEnlazar(pedido.odoo_partner_id);
  } catch (e) {
    return errorDeOdoo(e);
  }
  if (!candidato) {
    return NextResponse.json(
      { error: "Ese proveedor no existe en Odoo (¿se borró o es de otra instancia?)" },
      { status: 404 }
    );
  }

  // El estado de la tabla, antes de escribir, para no chocar con sus dos únicos.
  const ids = empresas.map((e) => e.id);
  const [{ data: propios, error: errorPropios }, { data: delPartner, error: errorDelPartner }] = await Promise.all([
    admin.from("proveedores_odoo").select("empresa_id, odoo_partner_id")
      .eq("proveedor_id", proveedor.id).in("empresa_id", ids),
    admin.from("proveedores_odoo").select("empresa_id, proveedor_id")
      .eq("odoo_partner_id", candidato.id).in("empresa_id", ids),
  ]);
  if (errorPropios || errorDelPartner) {
    return NextResponse.json({ error: (errorPropios ?? errorDelPartner)!.message }, { status: 500 });
  }

  const nombresDeLosOtros = await nombresDeProveedores(
    admin, (delPartner ?? []).map((f) => f.proveedor_id as string).filter((p) => p !== proveedor.id)
  );

  const estado = new Map<string, EstadoDeUnaEmpresa>();
  for (const e of empresas) {
    const propio = (propios ?? []).find((f) => f.empresa_id === e.id);
    const duenio = (delPartner ?? []).find((f) => f.empresa_id === e.id);
    estado.set(e.id, {
      yaEnlazadoA: propio ? (propio.odoo_partner_id as number) : null,
      duenioDelPartner: duenio
        ? { proveedorId: duenio.proveedor_id as string, nombre: nombresDeLosOtros.get(duenio.proveedor_id as string) ?? "otro proveedor" }
        : null,
    });
  }

  const plan = planDelEnlace({
    candidato, empresas, estado, proveedor, confirmar: pedido.confirmar === true,
  });
  if (plan.tipo === "frena") {
    return NextResponse.json(
      { error: plan.error, requiereConfirmar: plan.requiereConfirmar, avisos: plan.avisos },
      { status: plan.status }
    );
  }

  // El CUIT del partner se copia al padrón sólo si el padrón no tiene uno.
  let padron;
  try {
    padron = await traerTodo<{ id: string; nombre: string; cuit: string | null }>((desde, hasta) =>
      admin.from("proveedores").select("id, nombre, cuit").range(desde, hasta)
    );
  } catch (e) {
    return NextResponse.json(
      { error: `No se pudo leer el padrón: ${e instanceof Error ? e.message : String(e)}` },
      { status: 500 }
    );
  }
  const decisionDeCuit = decidirCopiaDeCuit(proveedor, candidato, padron);
  const cuitPorCopiar = decisionDeCuit.copiar ? decisionDeCuit.cuit : null;

  const { data: { user } } = await supabase.auth.getUser();
  const { data: usuario } = await supabase
    .from("usuarios").select("nombre, apellido, email").eq("id", user!.id).maybeSingle();
  const actor = { id: user!.id, nombre: nombreParaAuditoria(usuario) };

  const delProveedorYPartner = normalizarCuit(proveedor.cuit);
  const delPartnerNormalizado = normalizarCuit(candidato.vat);
  const cuitCoincidia =
    delProveedorYPartner && delPartnerNormalizado ? delProveedorYPartner === delPartnerNormalizado : null;

  const enlaces: { empresa: string; partnerId: number }[] = [];
  const avisos = [...plan.avisos];
  for (const s of plan.salteadas) avisos.push(`${s.empresa}: ${s.motivo}`);

  for (const empresa of plan.aEnlazar) {
    // Antes de escribir: si el registro no entra, el enlace no se hace. Es lo
    // irreversible de verdad; el registro del CUIT, más abajo, va después a propósito.
    const registro = await auditar(admin, {
      modulo: "compras",
      entidad: "proveedores_odoo",
      entidadId: proveedor.id,
      accion: "corregir",
      usuario: actor,
      ...parDeAuditoria(null, candidato.id),
      contexto: {
        ...contextoDeAuditoria({
          proveedor: proveedor.nombre,
          empresa: empresa.nombre,
          partnerEnOdoo: { id: candidato.id, nombre: candidato.nombre, vat: candidato.vat },
          cuitCoincidia,
          enlazadoAMano: true,
          avisosConfirmados: plan.avisos,
        }),
        // Lo que se va a intentar y no lo que pasó: la fila es inmutable y se escribe
        // antes. Si el CUIT llegó al padrón lo dice el registro que sigue.
        ...(cuitPorCopiar ? { cuitQueSeIntentaCopiar: cuitPorCopiar } : {}),
      },
    });
    if (!registro.ok) {
      return NextResponse.json(
        {
          error: `No se pudo registrar quién enlazó, así que no se enlazó${enlaces.length ? " el resto" : ""}: ${registro.error}`,
          enlaces,
        },
        { status: 500 }
      );
    }

    // La fila la arma `filaDelEnlaceAMano`, con su test: `enlazado_a_mano` es
    // lo único que impide que el cruce masivo pise esta decisión, y perderlo
    // acá no rompe nada visible.
    const { error } = await admin.from("proveedores_odoo").insert(
      filaDelEnlaceAMano({
        proveedorId: proveedor.id,
        empresaId: empresa.id,
        partnerId: candidato.id,
        cuitDelPartner: delPartnerNormalizado,
      })
    );

    if (error) {
      // Una carrera con otro enlace entre la lectura y la escritura. Pueden ser
      // dos choques distintos —la clave primaria o el único del partner— y no se
      // leen igual, así que se mira cuál fue antes de decir nada.
      if (error.code === "23505") {
        const [{ data: propio }, { data: duenio }] = await Promise.all([
          admin.from("proveedores_odoo").select("odoo_partner_id")
            .eq("proveedor_id", proveedor.id).eq("empresa_id", empresa.id).maybeSingle(),
          admin.from("proveedores_odoo").select("proveedor_id")
            .eq("empresa_id", empresa.id).eq("odoo_partner_id", candidato.id)
            .neq("proveedor_id", proveedor.id).maybeSingle(),
        ]);
        const nombres = duenio ? await nombresDeProveedores(admin, [duenio.proveedor_id as string]) : null;
        avisos.push(`${empresa.nombre}: ${mensajeDelChoque({
          partnerId: candidato.id,
          yaEnlazadoA: propio ? (propio.odoo_partner_id as number) : null,
          duenio: duenio ? { nombre: nombres?.get(duenio.proveedor_id as string) ?? "otro proveedor" } : null,
          mensajeDeLaBase: error.message,
        })}`);
        continue;
      }
      return NextResponse.json({ error: error.message, enlaces }, { status: 500 });
    }
    enlaces.push({ empresa: empresa.nombre, partnerId: candidato.id });
  }

  if (enlaces.length === 0) {
    return NextResponse.json({ error: avisos.join(" "), avisos }, { status: 409 });
  }

  // Lo que sigue no deshace el enlace si falla: se informa.
  const avisoDeCuit = avisoDeLaCopiaDeCuit(decisionDeCuit);
  if (avisoDeCuit) avisos.push(avisoDeCuit);

  let cuitCopiado: string | null = null;
  if (cuitPorCopiar) {
    // El filtro repite el valor leído (null o blanco) para no pisar uno escrito
    // entre medio. Si no empareja, Supabase contesta sin error y con cero filas:
    // por eso se cuentan, y sólo lo que cambió de verdad se informa.
    const q = admin.from("proveedores").update({ cuit: cuitPorCopiar }).eq("id", proveedor.id);
    const { data: cambiadas, error } = await (proveedor.cuit === null ? q.is("cuit", null) : q.eq("cuit", proveedor.cuit))
      .select("id");
    if (error) {
      avisos.push(`El enlace quedó hecho pero no se pudo copiar el CUIT al proveedor: ${error.message}`);
    } else if (!cambiadas?.length) {
      avisos.push("El enlace quedó hecho pero el CUIT no se copió: el proveedor cambió mientras tanto.");
    } else {
      cuitCopiado = cuitPorCopiar;
      // El cambio de `proveedores.cuit` es otro paso de un valor a otro y queda
      // anotado aparte, ya confirmado: la fila del enlace sólo dice que se intentó.
      //
      // **El orden está invertido a propósito**: acá el registro va DESPUÉS del
      // cambio, al revés que el del enlace (más arriba, antes del insert, que es
      // lo irreversible de verdad y no se toca). Es seguro sólo acá porque copiar
      // un CUIT a un campo que estaba vacío se deshace (vuelve a null), el update
      // es compare-and-set, y un registro escrito antes afirmaría una corrección
      // que no pasó cuando el filtro empareja cero filas con `error: null`, en
      // una tabla inmutable.
      //
      // Y lo que lo vuelve seguro y no sólo tolerable: **la fila del enlace, que
      // sí va antes, ya lleva `cuitQueSeIntentaCopiar`**. O sea que el intento
      // queda registrado pase lo que pase, y lo único que se pierde si este
      // segundo insert falla es la confirmación de que el CUIT llegó —no el
      // rastro de que alguien lo iba a tocar—. Por eso falta poco y no falta
      // todo. Si este registro no entra, el CUIT queda copiado sin esa
      // confirmación y la respuesta lleva un aviso. No copiar el patrón a un
      // lugar donde el cambio no se pueda deshacer, ni «arreglarlo» dándolo vuelta.
      const registroDelCuit = await auditar(admin, {
        modulo: "compras",
        entidad: "proveedores",
        entidadId: proveedor.id,
        accion: "corregir",
        usuario: actor,
        valorAnterior: proveedor.cuit,
        valorNuevo: cuitPorCopiar,
        motivo: `CUIT copiado del proveedor de Odoo ${candidato.id} («${candidato.nombre}») al enlazarlo a mano`,
      });
      if (!registroDelCuit.ok) {
        avisos.push(`El CUIT se copió pero no se pudo registrar quién lo hizo: ${registroDelCuit.error}`);
      }
    }
  }

  const declara = proveedor.trabaja_con_ambas || proveedor.empresa_id !== null;
  if (!declara) {
    const guardar = empresaParaGuardar({
      empresa_id: pedido.empresa_id, trabaja_con_ambas: pedido.trabaja_con_ambas,
    });
    if (guardar.empresa_id !== null || guardar.trabaja_con_ambas) {
      const { error } = await admin.from("proveedores").update(guardar)
        .eq("id", proveedor.id).is("empresa_id", null).eq("trabaja_con_ambas", false);
      if (error) avisos.push(`El enlace quedó hecho pero no se pudo guardar la empresa del proveedor: ${error.message}`);
    }
  }

  return NextResponse.json({ enlaces, cuitCopiado, avisos }, { status: 201 });
}

export async function DELETE(request: Request, { params }: Contexto) {
  const supabase = await createClient();
  const noAutorizado = await es_admin_check(supabase);
  if (noAutorizado) return noAutorizado;

  const { id } = await params;
  const admin = createAdminClient();
  const delProveedor = await proveedorDeLaUrl(admin, id);
  if ("respuesta" in delProveedor) return delProveedor.respuesta;
  const { proveedor } = delProveedor;

  const cuerpo = await request.json().catch(() => null);
  const validado = validar(CuerpoDelDesenlace, cuerpo ?? {});
  if (!validado.ok) return errorDeValidacion(validado.problemas);
  const empresaId = validado.datos.empresa_id;

  const { data: fila, error: errorLectura } = await admin
    .from("proveedores_odoo")
    .select("odoo_partner_id, cuit, enlazado_a_mano")
    .eq("proveedor_id", proveedor.id)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (errorLectura) return NextResponse.json({ error: errorLectura.message }, { status: 500 });

  // Sin fila no hubo paso de un valor a otro, y registrar uno inventaría un hecho.
  if (!fila) {
    return NextResponse.json({ error: "Ese enlace ya no existe" }, { status: 404 });
  }

  const { data: empresa } = await admin.from("empresas").select("nombre").eq("id", empresaId).maybeSingle();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: usuario } = await supabase
    .from("usuarios").select("nombre, apellido, email").eq("id", user!.id).maybeSingle();

  const partnerId = fila.odoo_partner_id as number;
  const registro = await auditar(admin, {
    modulo: "compras",
    entidad: "proveedores_odoo",
    entidadId: proveedor.id,
    accion: "corregir",
    usuario: { id: user!.id, nombre: nombreParaAuditoria(usuario) },
    ...parDeAuditoria(partnerId, null),
    contexto: contextoDeAuditoria({
      proveedor: proveedor.nombre,
      empresa: (empresa?.nombre as string | undefined) ?? empresaId,
      // No se consulta a Odoo para borrar: sólo se sabe lo que quedó guardado.
      partnerEnOdoo: { id: partnerId, nombre: null, vat: (fila.cuit as string | null) ?? null },
      cuitCoincidia: null,
      enlazadoAMano: fila.enlazado_a_mano === true,
    }),
  });
  if (!registro.ok) {
    return NextResponse.json(
      { error: `No se pudo registrar quién desenlazó, así que no se desenlazó: ${registro.error}` },
      { status: 500 }
    );
  }

  /*
   * Se borra el partner que el registro nombra y no sólo la clave: entre la
   * lectura de arriba y esto alguien pudo desenlazar —y, si además volvió a
   * enlazar, la clave `(proveedor, empresa)` apunta hoy a otro partner—.
   * Borrarlo igual dejaría una fila de auditoría —inmutable— afirmando que se
   * quitó un enlace que sigue vivo, y quitando en cambio uno que nadie decidió
   * quitar.
   */
  const { data: borradas, error } = await admin
    .from("proveedores_odoo").delete()
    .eq("proveedor_id", proveedor.id).eq("empresa_id", empresaId)
    .eq("odoo_partner_id", partnerId)
    .select("odoo_partner_id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  /*
   * Cero filas sin error es justamente esa carrera, y callarla sería contestar
   * «borrado» sobre una fila que sigue ahí. El registro ya entró y queda como lo
   * que fue: un intento. Es el mismo caso que un 23505 del POST.
   *
   * El mensaje no elige entre las dos causas —desenlazado, o reenlazado a otro
   * partner— **porque desde acá no se sabe cuál fue**: lo único medido es que
   * no había fila con ese partner. Releerla para distinguirlas es un viaje más
   * para adornar un error, y nombrar una sola convierte la mitad de las veces
   * un diagnóstico en una pista falsa, que es peor que no dar ninguna.
   */
  if (!borradas?.length) {
    return NextResponse.json(
      {
        error:
          "El enlace cambió o ya no existe: alguien lo tocó mientras tanto, así que " +
          "no se borró nada. Mirá cómo quedó la ficha.",
      },
      { status: 409 }
    );
  }

  return NextResponse.json({ borrado: true });
}

/** Los nombres de unos proveedores por id, sin embeber: la tabla de unión tiene dos caminos. */
async function nombresDeProveedores(
  admin: ReturnType<typeof createAdminClient>,
  ids: string[]
): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return new Map();
  const { data } = await admin.from("proveedores").select("id, nombre").in("id", unicos);
  return new Map((data ?? []).map((p) => [p.id as string, p.nombre as string]));
}
