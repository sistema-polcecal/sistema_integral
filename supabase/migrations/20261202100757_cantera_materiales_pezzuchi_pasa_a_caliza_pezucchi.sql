-- ============================================================
-- SdG — Cantera: "Materiales Pezzuchi" pasa a ser "Caliza (Pezucchi)"
--
-- En el Resumen anual y en cada fletero había dos líneas para lo mismo: la carga
-- manual "Materiales Pezzuchi" y, desde el 02/12/2026, "Caliza (Pezucchi)", que
-- sale de las pesadas de balanza con origen PEZUCCHI. El usuario pidió una sola:
-- la de caliza, con los valores de la otra adentro.
--
-- Es el mismo material con la misma tarifa, así que el tipo "materiales_pezzuchi"
-- deja de existir en la app y todo lo que tenía pasa a "pezucchi":
--   - las cargas manuales de `cantera_acarreos` (6 filas: feb, mar y oct 2026);
--   - las vigencias de tarifa de `cantera_tarifas_acarreo` (5 filas).
-- No se pierde ni se suma nada: es renombrar el tipo. `cantera_pesadas` no tiene
-- filas de este tipo (medido: 0).
--
-- Se puede correr más de una vez: la segunda no encuentra nada que renombrar.
-- Choques posibles: `unique (tipo, desde)` en tarifas y `unique (fletero_id,
-- tipo, fecha)` en acarreos. No hay filas de "pezucchi" en ninguna de las dos
-- (medido el 02/12/2026), así que no chocan; el `not exists` protege el caso de
-- que alguien cargue una antes de correr esto, y esa fila de "materiales" queda
-- sin renombrar a la vista en vez de hacer fallar el script entero.
-- ============================================================

update cantera_tarifas_acarreo t
set tipo = 'pezucchi'
where t.tipo = 'materiales_pezzuchi'
  and not exists (
    select 1 from cantera_tarifas_acarreo o where o.tipo = 'pezucchi' and o.desde = t.desde
  );

update cantera_acarreos a
set tipo = 'pezucchi'
where a.tipo = 'materiales_pezzuchi'
  and not exists (
    select 1 from cantera_acarreos o
    where o.tipo = 'pezucchi' and o.fletero_id = a.fletero_id and o.fecha = a.fecha
  );
