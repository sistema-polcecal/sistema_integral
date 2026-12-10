-- ============================================================
-- SdG — Agenda: hasta qué día se repite un evento
--
-- Una OT con `fecha_fin` posterior a su inicio dura varios días, y el evento
-- de la Agenda tiene que aparecer cada uno de ellos (menos los domingos).
-- Esta columna guarda **el último día en que el evento aparece**.
--
-- `null` quiere decir «no se repite»: es lo que son todas las filas de hoy
-- (101 al escribir esto), así que no hace falta ningún backfill.
--
-- Es una fecha y no una cuenta de apariciones porque los dos filtros que la
-- consumen (los eventos «de hoy en adelante» y los que ya terminaron) son SQL,
-- y necesitan algo comparable contra la fecha de hoy. Una cuenta habría que
-- convertirla a día en cada consulta, salteando domingos.
--
-- Idempotente: se puede correr dos veces sin efecto. Es DDL, así que la corre
-- una persona a mano en el editor SQL de Supabase.
-- ============================================================

alter table public.agenda_eventos
  add column if not exists repite_hasta date;
