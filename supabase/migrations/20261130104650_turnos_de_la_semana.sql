-- ============================================================
-- SdG — Turnos de la semana
--
-- QUÉ PROBLEMA RESUELVE
--
-- Hoy **el sistema no sabe en qué turno trabaja nadie**. El catálogo de
-- `jornadas` existe desde la 008 y su comentario lo dice con todas las letras:
-- «No se asignan a un empleado: cada día el motor detecta cuál es el más
-- parecido a la marcación real». O sea que el turno se adivina a partir de la
-- fichada (`detectarTurno()` en `lib/rrhh/engine/recalcular-puro.ts`) y ni
-- siquiera se guarda cuál se eligió.
--
-- Quien sí lo sabe es Producción, que lo llevaba en una planilla de Google
-- aparte. Medida el 30/11/2026, esa planilla está abandonada: 979 filas, 902
-- vacías, los lunes etiquetados del 23/2 al 14/12 y **una sola semana
-- cargada**, la del 6/4. No hay histórico que importar; lo que se toma de ahí
-- es la forma.
--
-- QUÉ GUARDA UNA FILA
--
-- Una persona en una semana: su turno y su puesto. Medido sobre las fichadas
-- reales del 01/09 al 30/11/2026 —40 personas de Producción y Cantera, 2.737
-- fichadas, 498 semanas-persona—, **el 82% de las semanas tiene una sola banda
-- horaria y el 93% tiene una dominante**. Por eso la unidad es la semana y no
-- el día: las 37 semanas que se mezclan de verdad se cargan con el turno que
-- más pesa y la excepción de ese día se pierde. Es un costo asumido y está
-- escrito en el spec.
--
-- LAS CUATRO DECISIONES QUE NO SE DEDUCEN DEL DDL
--
--   1. **`jornada_id` y no un texto.** El catálogo ya existe, ya se mantiene en
--      `/rrhh/turnos` y ya es contra lo que compara el motor de liquidación. Un
--      `text` con «4 A 12» sería un tercer vocabulario para la misma cosa.
--      Tampoco se copian las horas a la fila: el catálogo es el vocabulario, y
--      desnormalizarlas daría dos fuentes de verdad para el mismo dato.
--
--   2. **`sector_id` es el puesto de esa semana, y NO el sector de la ficha.**
--      Medido en la planilla: VELAZQUEZ figura en `empleados` como «Producción -
--      Despacho» y en el parte semanal está en CALERA; MARIO AGUSTIN CEJAS es de
--      «Fábrica de Cal» y está en FILLER 1. Puede ser null, que quiere decir «no
--      se dijo» y no «el suyo»: la gente de oficina no tiene puesto que declarar
--      y obligarlo haría que se cargue cualquier cosa.
--
--   3. **El `check` de que `lunes` sea lunes.** Sin él, dos pantallas que
--      redondeen distinto crean dos semanas que no se ven entre sí, y el único
--      síntoma es una grilla a medio llenar — que es indistinguible de una
--      semana que nadie cargó.
--
--   4. **`unique (lunes, empleado_id)` de verdad y no un índice parcial**,
--      porque es el destino del `on conflict do nothing` de «copiar la semana
--      anterior». Es la trampa del README de migraciones que ya pasó dos veces.
--
-- POR QUÉ `ON DELETE RESTRICT` EN LA JORNADA
--
-- `app/api/rrhh/jornadas/[id]` expone un DELETE. Sin la clave, borrar una
-- jornada usada por una semana dejaría filas apuntando a nada; con `cascade`
-- se llevaría las semanas en silencio. Con `restrict` el intento falla, y en el
-- mismo cambio esa ruta pasa a contestar **409 en castellano** diciendo en
-- cuántas semanas se usa, en vez del `23503` crudo de Postgres como un 500.
--
-- LO QUE ESTO NO HACE
--
-- **No toca la liquidación.** Decisión explícita del usuario el 30/11/2026: el
-- turno cargado es para ver y planificar. `detectarTurno()` queda como está y
-- `calculos_diarios` no cambia. Que la liquidación use el turno escrito en vez
-- de adivinarlo es un paso aparte, y recién tiene sentido cuando haya semanas
-- cargadas con las que comparar.
--
-- **No se audita.** Lo que guarda es un plan y no el registro de un hecho, y se
-- corrige volviéndolo a cargar. Por eso tampoco existe la acción «vaciar la
-- semana»: lo único irreversible sería eso, y no está.
--
-- El diseño completo:
-- docs/superpowers/specs/2026-11-30-rrhh-turnos-de-la-semana-design.md
-- ============================================================

create table if not exists rrhh_turnos_semana (
  id              uuid primary key default gen_random_uuid(),
  lunes           date not null,
  empleado_id     uuid not null references empleados(id) on delete cascade,
  jornada_id      uuid not null references jornadas(id) on delete restrict,
  sector_id       uuid references sectores(id),
  observaciones   text,
  cargado_por_id  uuid not null references usuarios(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint rrhh_turnos_semana_es_lunes check (extract(isodow from lunes) = 1),
  constraint rrhh_turnos_semana_una_por_semana unique (lunes, empleado_id)
);

create index if not exists rrhh_turnos_semana_lunes_idx
  on rrhh_turnos_semana (lunes);

comment on table rrhh_turnos_semana is
  'El turno y el puesto de una persona en una semana, cargados a mano desde '
  '/turnos-semanales. Una fila por (lunes, empleado). Es un plan, no el '
  'registro de lo que pasó: la liquidación NO lo mira y sigue deduciendo el '
  'turno de cada día de la fichada real.';

comment on column rrhh_turnos_semana.lunes is
  'El lunes de la semana. Siempre lunes: lo obliga el check, porque dos '
  'pantallas que redondeen distinto crearían dos semanas que no se ven entre sí.';

comment on column rrhh_turnos_semana.sector_id is
  'El PUESTO de esa semana, que no es el sector de la ficha del empleado: en el '
  'parte semanal de Producción alguien de «Despacho» aparece en CALERA. NULL '
  'quiere decir «no se dijo», no «el suyo».';

comment on column rrhh_turnos_semana.jornada_id is
  'Apunta al catálogo de `jornadas`, que es el mismo vocabulario que compara el '
  'motor de liquidación. Las horas NO se copian acá: si el catálogo cambia, '
  'cambia para todas las semanas, que es lo que corresponde para un plan.';

-- ── RLS ──────────────────────────────────────────────────
--
-- **Dos módulos y no uno**, y por eso la policy nombra las dos funciones.
--
-- A esta pantalla entra cualquier nivel de `rrhh` **o** cualquier nivel de
-- `produccion`. Con sólo `tiene_acceso_rrhh()` la tabla quedaría más cerrada
-- que la pantalla: medido el 30/11/2026, cinco personas de Producción no
-- tienen ningún permiso de RR.HH. y son justamente quienes pidieron esto.
-- Darles `rrhh = lectura` para arreglarlo sería peor, porque esa misma función
-- abre `fichadas`, `calculos_diarios`, `ausencias`, `vacaciones`, `francos` y
-- `rrhh_empleados_datos`, que es donde vive el valor hora.
--
-- Las dos funciones son «cualquier nivel en ese módulo» (`es_admin_sistema()`
-- o un grant en `usuario_modulos`), así que esto es exactamente la llave de
-- VER. La de CARGAR —`edicion` o `admin` en alguno de los dos— no se puede
-- escribir con ellas, y la pone la ruta con `puedeCargarLosTurnos`, igual que
-- las otras 108 rutas que usan el cliente admin. O sea: esta policy es el piso
-- exacto para leer y un piso más flojo para escribir.
--
-- Las dos van envueltas en `(select ...)`: peladas se evalúan una vez por fila.
alter table rrhh_turnos_semana enable row level security;

drop policy if exists rrhh_turnos_semana_rrhh on rrhh_turnos_semana;
create policy rrhh_turnos_semana_rrhh on rrhh_turnos_semana
  for all to authenticated
  using ((select tiene_acceso_rrhh()) or (select tiene_acceso_produccion()))
  with check ((select tiene_acceso_rrhh()) or (select tiene_acceso_produccion()));
