-- ============================================================
-- SdG — Cantera: el "Resumen anual" separa lo traído de Pezucchi
--
-- Desde el 02/12/2026 las pesadas con origen PEZUCCHI (hoy, caliza) van a su
-- propio renglón, "Pezucchi", con tarifa propia: en la pantalla de Acarreo y en
-- el inicio de Cantera lo resuelve la app (`tipoDeLaPesada` en
-- `lib/cantera/acarreo.ts`). Esta función es la tercera que agrupa pesadas por
-- fletero+tipo+mes —alimenta el "Resumen anual"— y suma en la base, donde la app
-- no puede reetiquetar: sin este cambio el Resumen anual seguiría contando esas
-- toneladas como "Caliza" y pagándolas a su tarifa.
--
-- Mismo criterio que la app: el origen se compara sin espacios ni mayúsculas, y
-- vale tanto PEZUCCHI (como lo escribe la balanza) como PEZZUCCHI (como lo
-- nombra el resto del sistema). Una pesada de Pezucchi entra aunque no tenga
-- tipo; el resto sigue necesitando tipo, como antes.
--
-- No cambia la firma ni lo que devuelve (fletero_id, tipo, mes, toneladas): es un
-- `create or replace` sobre la misma función, así que se puede correr de nuevo
-- sin problema, y la app anda igual con o sin esta migración — la diferencia es
-- sólo si el Resumen anual separa Pezucchi.
--
-- A propósito NO es `security definer`: corre con el rol de quien llama y la
-- política `cantera_pesadas_select` se sigue aplicando sola.
-- ============================================================

create or replace function public.cantera_pesadas_por_fletero_tipo_mes(p_anio text)
returns table (fletero_id uuid, tipo text, mes date, toneladas numeric)
language sql
stable
as $$
  select
    fletero_id,
    case when upper(regexp_replace(coalesce(origen, ''), '\s', '', 'g')) in ('PEZUCCHI', 'PEZZUCCHI')
         then 'pezucchi' else tipo end as tipo,
    date_trunc('month', fecha::timestamp)::date as mes,
    sum(toneladas) as toneladas
  from cantera_pesadas
  where (tipo is not null
         or upper(regexp_replace(coalesce(origen, ''), '\s', '', 'g')) in ('PEZUCCHI', 'PEZZUCCHI'))
    and fecha >= (p_anio || '-01-01')::date
    and fecha <= (p_anio || '-12-31')::date
  group by
    fletero_id,
    case when upper(regexp_replace(coalesce(origen, ''), '\s', '', 'g')) in ('PEZUCCHI', 'PEZZUCCHI')
         then 'pezucchi' else tipo end,
    date_trunc('month', fecha::timestamp);
$$;

comment on function public.cantera_pesadas_por_fletero_tipo_mes(text) is
  'Toneladas de pesadas de un año, sumadas por fletero+tipo+mes (fletero_id puede venir null) — para el "Resumen anual" de Cantera. Lo que viene con origen PEZUCCHI sale como tipo "pezucchi", igual que en la app. Respeta RLS: no es security definer.';

notify pgrst, 'reload schema';
