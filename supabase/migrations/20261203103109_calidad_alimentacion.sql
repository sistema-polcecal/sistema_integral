-- ============================================================
-- SdG — Calidad: la alimentación de los molinos (Filler 1 y Filler 2)
--
-- El laboratorio pasa por doce tamices una muestra de la piedra que entra a
-- cada molino y anota cuántos gramos quedaron en cada uno. Hasta ahora eso
-- vivía sólo en una planilla de Google; el SdG pasa a ser el lugar donde se
-- carga y la planilla se redibuja desde acá.
--
-- DOS DECISIONES QUE NO SE DEDUCEN DEL SQL:
--
-- 1. `molino` es texto con `check` y NO una FK a `produccion_molinos`. Ese
--    catálogo está cerrado con `tiene_acceso_produccion()`: una persona con
--    Calidad y sin Producción recibiría cero molinos, sin error, y la pantalla
--    de carga quedaría sin opciones sin decir por qué. Enlazar al que se le
--    parece es peor que dejar en null, y mostrar cero molinos en silencio es
--    peor que las dos cosas. Son dos molinos y no crecen: el `check` alcanza.
--
-- 2. `unique (molino, fecha)`: un molino tiene UN ensayo de alimentación por
--    día. Con dos filas para el mismo par, los promedios que lee gerencia
--    contarían ese día dos veces y saldrían mal sin avisar.
--
-- En `retenido_g`, `null` es «no se pesó» y `0` es «se tamizó y no quedó nada».
-- Son dos hechos distintos y los promedios dependen de no confundirlos.
--
-- Las policies llaman a sus funciones envueltas en `(select ...)`: Postgres
-- evalúa un `USING` pelado una vez por fila aunque la función sea STABLE, y el
-- subselect lo convierte en un InitPlan que se evalúa una sola vez.
--
-- El archivo es idempotente (`if not exists` / `drop policy if exists`).
-- ============================================================

create table if not exists public.calidad_alimentacion_ensayos (
  id                uuid primary key default gen_random_uuid(),
  -- Texto con check y NO una FK a produccion_molinos: ver el encabezado.
  molino            text not null check (molino in ('Filler 1', 'Filler 2')),
  fecha             date not null,
  muestra_inicial_g numeric not null check (muestra_inicial_g > 0),
  observaciones     text,
  -- Quedó sin escribir en la planilla: la sincronización lo reintenta.
  sheets_pendiente  boolean not null default false,
  unique (molino, fecha),
  cargado_por       uuid references public.usuarios(id),
  cargado_en        timestamptz not null default now(),
  actualizado_por   uuid references public.usuarios(id),
  actualizado_en    timestamptz
);

create table if not exists public.calidad_alimentacion_retenidos (
  ensayo_id   uuid not null
                references public.calidad_alimentacion_ensayos(id) on delete cascade,
  abertura_mm numeric not null,
  -- null = no se pesó. 0 = se tamizó y no quedó nada.
  retenido_g  numeric,
  primary key (ensayo_id, abertura_mm)
);

-- El `unique (molino, fecha)` ya da el índice por (molino, fecha). La clave
-- primaria de retenidos empieza por ensayo_id, pero el índice explícito deja
-- dicho que leer los doce renglones de un ensayo es el acceso esperado.
create index if not exists calidad_alimentacion_retenidos_ensayo_idx
  on public.calidad_alimentacion_retenidos (ensayo_id);

-- ── RLS ──────────────────────────────────────────────────────
-- Leer: quien tiene Calidad. Escribir: quien puede editarla. Mismas funciones
-- que el resto de Calidad (20260916090409), que ya existen.

alter table public.calidad_alimentacion_ensayos   enable row level security;
alter table public.calidad_alimentacion_retenidos enable row level security;

drop policy if exists calidad_alimentacion_ensayos_leer on public.calidad_alimentacion_ensayos;
create policy calidad_alimentacion_ensayos_leer on public.calidad_alimentacion_ensayos
  for select using ((select tiene_acceso_calidad()));

drop policy if exists calidad_alimentacion_ensayos_escribir on public.calidad_alimentacion_ensayos;
create policy calidad_alimentacion_ensayos_escribir on public.calidad_alimentacion_ensayos
  for all using ((select puede_editar_calidad()))
  with check ((select puede_editar_calidad()));

drop policy if exists calidad_alimentacion_retenidos_leer on public.calidad_alimentacion_retenidos;
create policy calidad_alimentacion_retenidos_leer on public.calidad_alimentacion_retenidos
  for select using ((select tiene_acceso_calidad()));

drop policy if exists calidad_alimentacion_retenidos_escribir on public.calidad_alimentacion_retenidos;
create policy calidad_alimentacion_retenidos_escribir on public.calidad_alimentacion_retenidos
  for all using ((select puede_editar_calidad()))
  with check ((select puede_editar_calidad()));
