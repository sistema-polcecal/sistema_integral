"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import FormularioDeMuestra, { type ValoresDeLaMuestra } from "../FormularioDeMuestra";
import type { Limite, Muestra, ProductoDeEnsayo, Retenido } from "@/lib/calidad/ensayos/types";

/** Un número de la base al campo de texto del formulario. */
function t(n: number | null): string {
  return n === null || n === undefined ? "" : String(n);
}

function comoSeLee(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

/**
 * Ver y corregir una muestra.
 *
 * Es el mismo formulario que la carga, con los valores puestos: transcribir se
 * equivoca, así que corregir tiene que costar lo mismo que cargar. Y como las
 * mediciones están guardadas —y no el resultado—, se puede auditar un número
 * raro sin volver al cuaderno del laboratorio.
 */
export default function MuestraClient({
  muestra,
  retenidos,
  productos,
  limites,
  puedeEditar,
  cargadoPor,
  actualizadoPor,
}: {
  muestra: Muestra;
  retenidos: Retenido[];
  productos: ProductoDeEnsayo[];
  limites: Limite[];
  puedeEditar: boolean;
  cargadoPor: string | null;
  actualizadoPor: string | null;
}) {
  const router = useRouter();
  // El aviso llega por dos caminos: en el `?aviso=` con el que la carga
  // navega hasta acá, y en la respuesta del PATCH. Es el mismo texto y se
  // muestra en el mismo lugar.
  const avisoDeLaCarga = useSearchParams().get("aviso");
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorDeBorrado, setErrorDeBorrado] = useState<string | null>(null);
  const loQueHayQueAvisar = aviso ?? avisoDeLaCarga;
  const producto = productos.find((p) => p.id === muestra.producto_id);

  const inicial: ValoresDeLaMuestra = {
    fecha: muestra.fecha,
    producto_id: muestra.producto_id,
    materia_prima: muestra.materia_prima ?? "",
    observaciones: muestra.observaciones ?? "",
    humedad_p_recipiente: t(muestra.humedad_p_recipiente),
    humedad_p_inicial: t(muestra.humedad_p_inicial),
    humedad_p_final: t(muestra.humedad_p_final),
    peso_vol_gramos: t(muestra.peso_vol_gramos),
    peso_vol_volumen_cc: t(muestra.peso_vol_volumen_cc),
    cal_util_ml_acido: t(muestra.cal_util_ml_acido),
    cal_util_peso_muestra_g: t(muestra.cal_util_peso_muestra_g),
    granulometria_peso_muestra_g: t(muestra.granulometria_peso_muestra_g),
    retenidos: retenidos.map((r) => ({ malla: String(r.malla), retenido_g: String(r.retenido_g) })),
  };

  async function guardar(v: ValoresDeLaMuestra): Promise<string | null> {
    const res = await fetch(`/api/calidad/ensayos/muestras/${muestra.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(v),
    });
    if (!res.ok) return (await res.json()).error ?? "No se pudo guardar.";
    // La muestra se guardó pero el registro de su no conformidad puede haber
    // fallado. No es un error del guardado, así que no se devuelve como tal:
    // se muestra arriba, donde se ve.
    const { aviso } = await res.json();
    setAviso(aviso ?? null);
    router.refresh();
    return null;
  }

  async function borrar() {
    const res = await fetch(`/api/calidad/ensayos/muestras/${muestra.id}`, { method: "DELETE" });
    if (!res.ok) {
      // El 409 del `on delete restrict` trae el número de la no conformidad
      // adentro, que es lo único que deja encontrarla para borrarla primero.
      // Navegar igual dejaba al usuario creyendo que borró, viendo la fila en
      // el listado, y concluyendo que el listado está desactualizado.
      setErrorDeBorrado((await res.json()).error ?? "No se pudo borrar la muestra.");
      return;
    }
    router.push("/calidad/ensayos");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          {producto?.nombre ?? "Muestra"}
          {muestra.materia_prima && (
            <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 align-middle text-sm font-normal text-slate-600">
              {muestra.materia_prima}
            </span>
          )}{" "}
          · {comoSeLee(muestra.fecha)}
        </h1>
        <p className="text-sm text-slate-500">
          {cargadoPor && <>Cargada por {cargadoPor}. </>}
          {actualizadoPor && <>Modificada por última vez por {actualizadoPor}.</>}
        </p>
      </div>

      {loQueHayQueAvisar && (
        <div
          className="card text-sm"
          style={{ borderColor: "#fcd34d", color: "#b45309" }}
        >
          {loQueHayQueAvisar}
        </div>
      )}

      {errorDeBorrado && (
        <div className="card text-sm" style={{ borderColor: "#fca5a5", color: "#b91c1c" }}>
          {errorDeBorrado}
        </div>
      )}

      {puedeEditar ? (
        <FormularioDeMuestra
          productos={productos}
          limites={limites}
          inicial={inicial}
          textoDelBoton="Guardar cambios"
          onGuardar={guardar}
          onBorrar={borrar}
        />
      ) : (
        <FormularioDeMuestra
          productos={productos}
          limites={limites}
          inicial={inicial}
          textoDelBoton="Sin permiso para editar"
          onGuardar={async () => "No tenés permiso para corregir muestras."}
        />
      )}
    </div>
  );
}
