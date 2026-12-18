import { estaVigente, type PersonaDelTaller } from "@/lib/mantenimiento/disponibilidad";
import type { Turno } from "@/lib/mantenimiento/programacion";
import {
  comoReferencia,
  laQueRige,
  turnoDeLaPersona,
  type FilaDeReferencia,
} from "@/lib/mantenimiento/referenciaDelTaller";

/**
 * El turno de la gente del taller, para mostrarlo en «Turnos de la semana».
 *
 * ## ACÁ SE LEE Y NO SE ESCRIBE
 *
 * El taller se carga en `/mantenimiento/programacion` y en ningún otro lado.
 * Si se pudiera cargar por las dos puntas, en dos semanas dirían cosas
 * distintas y nada avisaría. Por eso estos renglones salen bloqueados.
 *
 * ## POR QUÉ NO SE LLAMA A LA RUTA DE MANTENIMIENTO
 *
 * `/api/mantenimiento/programacion` exige **admin de Mantenimiento**, y quien
 * carga los turnos en RR.HH. no lo es. Así que se leen las dos tablas por acá,
 * con el permiso de esta pantalla. No es duplicar la lógica: la lógica son
 * `laQueRige()`, `comoReferencia()` y `turnoDeLaPersona()`, que son puras y se
 * importan tal cual.
 *
 * ## LO QUE NO SE TRAE
 *
 * **Las pisadas por día no entran.** Allá una pisada mueve a alguien un día
 * puntual; acá la unidad es la semana entera, y aplanar siete días en uno
 * inventaría. La grilla muestra el turno del ciclo y dice que el detalle por
 * día está en Mantenimiento.
 */

/** Una fila de `jornadas`, tal como la devuelve la base. */
export interface JornadaCruda {
  id: string;
  nombre: string;
  hora_inicio: string;
  hora_fin: string;
}

export interface TurnoDelTaller {
  empleadoId: string;
  /** Lo que da el ciclo: "4-12" | "8-16" | "12-20", o null si no sabe. */
  turno: Turno | null;
  /** Para mostrar: el nombre de la jornada que coincide, o el turno crudo. */
  etiqueta: string | null;
}

/** "4" → "04:00", "04:00" → "04:00". El ciclo escribe las horas sin cero. */
function comoHora(parte: string): string {
  const [h, m = "0"] = parte.split(":");
  return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
}

/**
 * La jornada del catálogo que corresponde a un turno del taller, cruzando
 * **por hora de inicio y de fin** y nunca por nombre.
 *
 * Las dos puntas importan: «Oficina» (08-16) y «Pasantes» (08-12) arrancan a
 * la misma hora, así que mirar sólo el inicio las confundiría. Sin coincidencia
 * devuelve null y quien llama muestra el turno crudo, que es mejor que nada.
 */
export function jornadaDelTurnoDelTaller(
  turno: Turno,
  jornadas: JornadaCruda[],
): JornadaCruda | null {
  const [inicio, fin] = turno.split("-").map(comoHora);
  return (
    jornadas.find(
      (j) => comoHora(j.hora_inicio) === inicio && comoHora(j.hora_fin) === fin,
    ) ?? null
  );
}

/**
 * El turno de cada persona del taller **vigente** esa semana.
 *
 * La vigencia se mide contra el lunes: alguien que dejó el taller el viernes
 * anterior no sale, y si saliera quedaría bloqueado para siempre, sin poder
 * cargársele el turno que sí le toca ahora.
 *
 * Sin ninguna referencia cargada, todos salen con `turno: null`: el ciclo no
 * tiene de dónde arrancar y decirlo es mejor que inventar un turno.
 */
export function turnosDelTaller(
  padron: PersonaDelTaller[],
  referencias: FilaDeReferencia[],
  lunes: string,
  jornadas: JornadaCruda[],
): TurnoDelTaller[] {
  const fila = laQueRige(referencias, lunes);
  const ref = fila ? comoReferencia(fila) : null;

  return padron
    .filter((persona) => estaVigente(persona, lunes))
    .map((persona) => {
      const turno = ref ? turnoDeLaPersona(ref, lunes, persona) : null;
      const jornada = turno ? jornadaDelTurnoDelTaller(turno, jornadas) : null;
      return {
        empleadoId: persona.empleadoId,
        turno,
        etiqueta: turno ? (jornada?.nombre ?? turno) : null,
      };
    });
}
