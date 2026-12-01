import { diaDeLaSemana, semanaDe } from "@/lib/core/fechas";
import {
  TIPOS_QUE_NO_SON_FALTA,
  estaDeFranco,
  type AusenciaCruda,
  type FrancoCrudo,
} from "@/lib/mantenimiento/disponibilidad";
import type { TurnoDelTaller } from "./taller";

/**
 * La semana de turnos armada: un renglón por empleado, con quién no viene.
 *
 * ## UN RENGLÓN POR EMPLEADO, NO POR ASIGNACIÓN
 *
 * Lo que se carga es el turno de cada uno, así que la grilla tiene que mostrar
 * también a los que **no** tienen nada cargado: una lista de los que faltan no
 * se puede armar desde las filas que existen. Por eso la entrada son los
 * empleados y las filas cargadas se buscan contra ellos, y no al revés.
 *
 * ## POR QUÉ SE LEEN TRES TABLAS Y NO DOS
 *
 * «Quién no viene» acá sale de `ausencias`, `vacaciones` **y** `francos`. La
 * cuenta natural serían las dos primeras: las vacaciones hacen falta porque
 * hay períodos **sin ausencia**, los cargados por la puerta que no la creaba.
 * Medido el 30/11/2026: **de 44 períodos, 23 no tienen ausencia**, y tres
 * estaban en curso ese mismo día. El arreglo de esa puerta ya está en
 * `main` y el relleno de los viejos todavía no se corrió, así que **el número
 * baja cuando alguien corra `scripts/vacaciones-huerfanas-a-ausencias.mts`**;
 * leer las dos tablas sigue haciendo falta igual mientras quede uno. Los francos entran por otra razón: la
 * programación del taller usa `noViene(ausencias, francos, …)` y **nunca lee
 * `vacaciones`**. Sobre las **mismas nueve personas del taller** que esta
 * pantalla muestra de sólo lectura, quedarse en dos tablas las haría discrepar
 * **en las dos direcciones**: un franco sería un hueco allá e invisible acá.
 * Leyendo las tres, todo lo que Mantenimiento marca, esto también lo marca.
 *
 * **Lo que queda divergiendo, dicho:** una vacación sin ausencia se ve acá y no
 * allá. Arreglarlo es tocar la ruta de Mantenimiento —otro módulo, otro
 * permiso— y no entra en esto. La dirección que queda es la inocua: esta
 * pantalla sabe de más, no de menos.
 *
 * ## EL FRANCO ENTRA POR `fecha_descanso` Y NUNCA POR `fecha_tomado`
 *
 * No se compara a mano: se llama a `estaDeFranco()`, que es donde esa decisión
 * ya está escrita. `fecha_tomado` es el día en que alguien apretó el botón —los
 * 56 francos anteriores al 26/10/2026 caen en tres fechas y pintarían 35 huecos
 * un lunes cualquiera—, mientras que `fecha_descanso` es el día que la persona
 * no viene. Confundirlas ya fue un bug una vez.
 */

/** Una fila de `empleados` con el nombre de su sector ya resuelto. */
export interface EmpleadoCrudo {
  id: string;
  nombre: string;
  apellido: string;
  legajo: string | null;
  activo: boolean;
  sector_id: string | null;
  sector_nombre: string | null;
}

/** Una fila de `rrhh_turnos_semana` de la semana que se está mirando. */
export interface FilaDeTurno {
  empleado_id: string;
  jornada_id: string;
  sector_id: string | null;
  observaciones: string | null;
}

/** Una fila de `vacaciones`, tal como la devuelve la base. */
export interface VacacionCruda {
  empleado_id: string;
  fecha_desde: string;
  fecha_hasta: string;
}

/** Un día que la persona no viene, con el porqué (que no siempre se muestra). */
export interface NoVieneEseDia {
  dia: string;
  motivo: string | null;
}

export interface RenglonDeLaSemana {
  empleadoId: string;
  nombre: string;
  legajo: string | null;
  sectorDeLaFicha: string | null;
  /**
   * El id del sector de la ficha. Va además del nombre porque el filtro por
   * puesto lo necesita: `sectorId` es el puesto **cargado** y está null justo
   * en los renglones que falta cargar, que son los que ese filtro busca.
   */
  sectorDeLaFichaId: string | null;
  /** La jornada cargada a mano, o null si no se cargó. */
  jornadaId: string | null;
  /** La etiqueta del turno que calcula Mantenimiento, o null. */
  turnoDelTaller: string | null;
  /** True ⇒ lo manda Mantenimiento y acá no se edita. */
  bloqueado: boolean;
  /**
   * True ⇒ hay una fila cargada a mano que el taller le está tapando.
   *
   * Gana el taller **y se dice**: una fila descartada en silencio queda viva en
   * la base, invisible, y reaparece como el turno de esa persona el día que
   * sale del padrón. Verla es lo único que permite borrarla.
   */
  pisadoPorElTaller: boolean;
  sectorId: string | null;
  observaciones: string | null;
  noViene: NoVieneEseDia[];
}

interface Entrada {
  lunes: string;
  empleados: EmpleadoCrudo[];
  cargadas: FilaDeTurno[];
  taller: TurnoDelTaller[];
  ausencias: AusenciaCruda[];
  vacaciones: VacacionCruda[];
  francos: FrancoCrudo[];
}

/** El motivo por el que no viene ese día, o null si viene. */
function porQueNoViene(
  entrada: Entrada,
  empleadoId: string,
  dia: string,
): string | null {
  const ausencia = entrada.ausencias.find(
    (a) =>
      a.empleado_id === empleadoId &&
      !TIPOS_QUE_NO_SON_FALTA.includes(a.tipo) &&
      a.fecha_desde <= dia &&
      dia <= a.fecha_hasta,
  );
  if (ausencia) return ausencia.tipo;

  const vacacion = entrada.vacaciones.find(
    (v) => v.empleado_id === empleadoId && v.fecha_desde <= dia && dia <= v.fecha_hasta,
  );
  if (vacacion) return "VACACIONES";

  return estaDeFranco(entrada.francos, empleadoId, dia) ? "FRANCO" : null;
}

const comoSeOrdena = (r: RenglonDeLaSemana) =>
  `${r.sectorDeLaFicha ?? "￿"}|${r.nombre}`;

export function armarLaSemana(entrada: Entrada): RenglonDeLaSemana[] {
  if (diaDeLaSemana(entrada.lunes) !== 1) {
    throw new Error(`«${entrada.lunes}» no es un lunes`);
  }
  const dias = semanaDe(entrada.lunes);

  const conFila = new Set(entrada.cargadas.map((c) => c.empleado_id));
  const delTaller = new Map(entrada.taller.map((t) => [t.empleadoId, t]));

  return entrada.empleados
    // Quien se fue en agosto igual tuvo turno en marzo: si esa semana tiene
    // una fila cargada, el renglón sigue estando al mirarla.
    .filter((e) => e.activo || conFila.has(e.id))
    .map((e): RenglonDeLaSemana => {
      const taller = delTaller.get(e.id);
      const cargada = entrada.cargadas.find((c) => c.empleado_id === e.id);
      const fila = taller ? undefined : cargada;
      return {
        empleadoId: e.id,
        nombre: [e.apellido, e.nombre].filter(Boolean).join(", "),
        legajo: e.legajo,
        sectorDeLaFicha: e.sector_nombre,
        sectorDeLaFichaId: e.sector_id,
        jornadaId: fila?.jornada_id ?? null,
        turnoDelTaller: taller?.etiqueta ?? null,
        bloqueado: taller !== undefined,
        pisadoPorElTaller: taller !== undefined && cargada !== undefined,
        sectorId: fila?.sector_id ?? null,
        observaciones: fila?.observaciones ?? null,
        noViene: dias
          .map((dia) => ({ dia, motivo: porQueNoViene(entrada, e.id, dia) }))
          .filter((n): n is NoVieneEseDia => n.motivo !== null),
      };
    })
    .sort((a, b) => comoSeOrdena(a).localeCompare(comoSeOrdena(b), "es"));
}

/**
 * Cuántos de los renglones que se están mirando tienen turno cargado.
 *
 * **Los bloqueados del taller no entran en el denominador**, porque nunca
 * pueden tener una fila: con ellos adentro el contador no llegaría nunca a
 * completarse, y un indicador que no se pone en verde se deja de mirar.
 *
 * Se llama sobre los renglones **ya filtrados** por la pantalla, no sobre los
 * 69: quien carga Producción filtra por Producción y ve su propia cuenta.
 */
export function contarCargados(
  renglones: RenglonDeLaSemana[],
): { cargados: number; total: number } {
  const cuentan = renglones.filter((r) => !r.bloqueado);
  return {
    cargados: cuentan.filter((r) => r.jornadaId !== null).length,
    total: cuentan.length,
  };
}
