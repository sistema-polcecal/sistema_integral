import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioActual } from "@/lib/core/sesion";
import { nombreDelMes } from "@/lib/compras/informeDelMes";

/**
 * La lista de informes mensuales.
 *
 * **Los meses no salen de la tabla de informes sino del calendario**, y ésa es
 * la decisión que no se deduce leyendo esto: un mes sin emitir no tiene fila,
 * y si la lista saliera de la tabla, el mes que hay que emitir sería
 * justamente el único que no aparece. Se listan los últimos doce y cada uno
 * dice en qué estado está.
 *
 * Arranca en el mes cerrado —el anterior al actual— porque el mes en curso
 * todavía no tiene nada que informar; igual se lo deja entrar, al final, para
 * poder mirarlo mientras corre.
 */
export const dynamic = "force-dynamic";

const CUANTOS = 12;

function ultimosMeses(desde: Date): string[] {
  const meses: string[] = [];
  for (let k = 0; k < CUANTOS; k++) {
    const d = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth() - k, 1));
    meses.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return meses;
}

export default async function InformesPage() {
  const user = await usuarioActual();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const hoy = new Date();
  const enCurso = `${hoy.getUTCFullYear()}-${String(hoy.getUTCMonth() + 1).padStart(2, "0")}`;
  const meses = ultimosMeses(hoy);

  const { data } = await supabase
    .from("compras_informes_mensuales")
    .select("mes, revision, emitido_el")
    .gt("revision", 0)
    .order("revision", { ascending: false });

  // La revisión vigente de cada mes: la primera que aparece, porque vienen
  // ordenadas de mayor a menor.
  const vigente = new Map<string, { revision: number; emitido_el: string | null }>();
  for (const f of (data ?? []) as { mes: string; revision: number; emitido_el: string | null }[]) {
    const clave = String(f.mes).slice(0, 7);
    if (!vigente.has(clave)) vigente.set(clave, { revision: f.revision, emitido_el: f.emitido_el });
  }

  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto">
      <h1 className="text-lg font-bold mb-1">Informes mensuales de Compras</h1>
      <p className="text-sm text-slate-600 mb-4">
        El sistema arma los números de cada mes. Emitir uno los congela con su número de revisión.
      </p>

      <div className="grid grid-cols-1 gap-2">
        {meses.map((mes) => {
          const v = vigente.get(mes);
          return (
            <Link
              key={mes}
              href={`/compras/informes/${mes}`}
              className="card flex flex-wrap items-center gap-x-3 gap-y-1 hover:bg-slate-50"
            >
              <span className="font-semibold capitalize flex-1">{nombreDelMes(mes)}</span>
              {mes === enCurso && <span className="text-xs text-slate-500">mes en curso</span>}
              {v ? (
                <span className="text-xs text-teal-700 font-semibold">
                  Rev. {String(v.revision).padStart(2, "0")}
                  {v.emitido_el && ` · ${new Date(v.emitido_el).toLocaleDateString("es-AR")}`}
                </span>
              ) : (
                <span className="text-xs text-slate-500">sin emitir</span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
