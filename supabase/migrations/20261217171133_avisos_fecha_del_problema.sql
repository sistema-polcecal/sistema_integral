-- ============================================================
-- UN AVISO DICE CUÁNDO EMPEZÓ A FALLAR LA MÁQUINA
--
-- Agrega `avisos.fecha_del_problema` (date, nullable): el día en que el equipo
-- empezó a fallar, según lo que escribe quien carga el aviso en la planilla
-- (columna M, `FECHA DEL PROBLEMA`).
--
-- POR QUÉ HACE FALTA, QUE NO SE DEDUCE DEL CÓDIGO
--
-- Un aviso ya tiene dos fechas y ninguna contesta esta pregunta:
--
--   * `created_at`         cuándo entró el registro a la base.
--   * `fecha`              cuándo se avisó, o sea cuándo alguien lo cargó.
--   * `fecha_del_problema` cuándo empezó a fallar la máquina.
--
-- Son tres cosas distintas y se confunden fácil, porque en un aviso común
-- caen el mismo día. Dejan de coincidir justo cuando importa: una falla que se
-- notó el lunes y se cargó el jueves, o un aviso que se carga después de un fin
-- de semana. Cuánto estuvo parada o fallando una máquina se mide desde la
-- tercera, y las otras dos la acortan sin avisar.
--
-- POR QUÉ EL NOMBRE ES LARGO
--
-- `fecha_aviso` habría sido más corto y es la trampa: al lado de `fecha` son el
-- mismo par que `fecha_tomado` y `fecha_descanso` en los francos del taller,
-- dos nombres que parecen sinónimos y no lo son. Confundirlos fue un bug de
-- verdad en este mismo módulo: `fecha_tomado` es el día en que alguien apretó
-- el botón, `fecha_descanso` el día que la persona no viene. Acá `fecha` ya es
-- cuándo se avisó, así que el nombre nuevo tiene que decir de qué cosa es la
-- fecha y no de quién.
--
-- POR QUÉ ES NULLABLE, Y SIN DEFAULT
--
-- Los avisos que ya existen no la traen y el sistema no sabe cuándo empezó cada
-- falla: decirlo sería inventarlo. Queda en null y la pantalla lo dirá así.
-- Tampoco se rellena con `fecha`, que es justo la confusión que esto evita.
--
-- ES UN ALTER SIMPLE Y SE PUEDE CORRER DOS VECES
--
-- `if not exists`, como el resto del repo: aplicarla una segunda vez no hace
-- nada. No toca policies ni crea tablas, así que no hay embeds nuevos que
-- ambiguar.
--
-- ORDEN CON EL DEPLOY
--
-- Esto se corre ANTES de pushear el código que nombra la columna: el deploy sale
-- solo con el push y, entre los dos, un `select("*")` o un `upsert` que la
-- nombrara contra una base sin ella rompería pantallas que hoy andan.
-- ============================================================

alter table public.avisos
  add column if not exists fecha_del_problema date;

comment on column public.avisos.fecha_del_problema is
  'Cuándo empezó a fallar la máquina, según la planilla (columna M). No es `fecha` (cuándo se avisó) ni `created_at` (cuándo entró el registro). Null: no se sabe.';
