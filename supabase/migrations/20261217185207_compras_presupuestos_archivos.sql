-- Compras: el archivo del presupuesto que entra como viene.
--
-- Quien compra recibe la respuesta de un proveedor como un PDF, una foto o un
-- texto pegado de WhatsApp, y hasta ahora tenía que tipearla. Ahora se sube
-- tal cual, un modelo la lee y la persona tilda cuáles renglones son del
-- pedido en el que está parada.
--
-- Esta tabla existe para guardar el ARCHIVO, y se guarda a propósito: es lo
-- que permite contestar «¿qué decía?» meses después, y reconocer al mismo
-- archivo cuando vuelve (el hash). Sin él, lo único que quedaría es lo que
-- alguien tildó, y de lo que no tildó no habría rastro.
--
-- Y justamente por eso hay una regla que esta tabla NO rompe: **no guarda los
-- renglones que la persona no tildó.** Lo leído y descartado no se persiste
-- en ningún lado; el archivo sí, porque ahí está todo y no es una
-- interpretación. Entran a `compras_cotizaciones` sólo los renglones tildados,
-- y cada uno apunta acá con `archivo_id`. No admite excepción por comodidad:
-- guardar los descartados convertiría una lectura del modelo en dato del
-- sistema sin que nadie lo haya confirmado.
--
-- Nada de esto toca Odoo ni las planillas.
--
-- Las tres cosas que se pueden errar al aplicarla están resueltas:
--   · se puede correr dos veces (todo `if not exists` / `drop … if exists`);
--   · el bucket nace acá y no a mano en el panel, porque uno hecho a mano no
--     está en el repo y el próximo entorno no lo tiene;
--   · las policies llaman a su función envuelta —`(select f())`—, que es lo que
--     hace que Postgres la evalúe una vez y no una por fila.

-- ── La tabla ────────────────────────────────────────────────

create table if not exists public.compras_presupuestos_archivos (
  id               uuid primary key default gen_random_uuid(),
  requerimiento_id uuid not null references public.compras_requerimientos(id) on delete cascade,
  hash             text not null,
  ruta             text not null,
  nombre           text not null,
  tipo             text not null,
  subido_por       uuid references public.usuarios(id) on delete set null,
  created_at       timestamptz not null default now()
);

comment on column public.compras_presupuestos_archivos.requerimiento_id is
  'Desde qué pedido se subió. No es «a qué pedido pertenece»: el mismo archivo se sube de nuevo desde cada pedido que le toque, y cada subida es una fila.';
comment on column public.compras_presupuestos_archivos.hash is
  'sha-256 de los bytes. Es lo que reconoce al mismo archivo cuando vuelve a subirse.';
comment on column public.compras_presupuestos_archivos.ruta is
  'Ruta del objeto en el bucket `compras-presupuestos`.';

create index if not exists compras_presupuestos_archivos_hash_idx
  on public.compras_presupuestos_archivos (hash);

create index if not exists compras_presupuestos_archivos_req_idx
  on public.compras_presupuestos_archivos (requerimiento_id);

-- De qué archivo salió un renglón. Null en todo lo cargado a mano o leído de
-- la planilla; `set null` porque borrar el archivo no debe llevarse la oferta.
alter table public.compras_cotizaciones
  add column if not exists archivo_id uuid
    references public.compras_presupuestos_archivos(id) on delete set null;

-- ── RLS ─────────────────────────────────────────────────────
-- Misma vara que `compras_cotizaciones` (018): lee quien entra a Compras,
-- escribe quien puede editarla.

alter table public.compras_presupuestos_archivos enable row level security;

drop policy if exists compras_presup_arch_select on public.compras_presupuestos_archivos;
create policy compras_presup_arch_select on public.compras_presupuestos_archivos
  for select to authenticated
  using ((select public.tiene_acceso_compras()));

drop policy if exists compras_presup_arch_write on public.compras_presupuestos_archivos;
create policy compras_presup_arch_write on public.compras_presupuestos_archivos
  for all to authenticated
  using ((select public.puede_editar_compras()))
  with check ((select public.puede_editar_compras()));

-- ── Storage: el archivo ─────────────────────────────────────
--
-- Privado, acotado a quien tenga el módulo. 10 MB: un PDF de presupuesto o una
-- foto de celular entran de sobra. La lista de tipos es la que acepta la ruta
-- de lectura, y un test las compara: si se toca una, va la otra.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'compras-presupuestos',
  'compras-presupuestos',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'text/plain']
)
on conflict (id) do nothing;

drop policy if exists compras_presupuestos_insert on storage.objects;
create policy compras_presupuestos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'compras-presupuestos' and (select public.puede_editar_compras()));

drop policy if exists compras_presupuestos_select on storage.objects;
create policy compras_presupuestos_select on storage.objects for select to authenticated
  using (bucket_id = 'compras-presupuestos' and (select public.tiene_acceso_compras()));
