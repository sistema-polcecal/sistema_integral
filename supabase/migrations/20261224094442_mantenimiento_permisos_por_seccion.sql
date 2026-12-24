-- ============================================================
-- SdG — Mantenimiento: un permiso limitado no lee el módulo por la base
--
-- Desde la 20261217190121 un permiso de Lectura se puede limitar a secciones.
-- En Mantenimiento la pantalla y la API ya lo cortan, pero la base no:
-- 30 tablas están cerradas con `mant_puede_ver()`, que sale de `mant_nivel()`,
-- y `mant_nivel()` no mira `secciones`. Un limitado, con su propia sesión,
-- leería por PostgREST todas las OT, los partes de contratista y las órdenes de
-- servicio.
--
-- Son DOS funciones y no una:
--   * `mant_nivel()` gobierna la lectura de las 30 tablas, los hilos de las OT
--     y el bucket de los cuadernos.
--   * `tiene_acceso_mantenimiento()` gobierna dos ESCRITURAS que alcanzan con
--     Lectura —`mp_update` y `me_insert`— y el bucket `execution-photos`.
-- Las dos pasan a significar «módulo entero» (`secciones is null`). El resto del
-- cuerpo es el vigente: el de la 029 y el de la 20260908083338, que es lo que el
-- relevamiento del 24/12/2026 leyó de producción.
--
-- `mant_puede_ver()`, `mant_puede_editar()` y `mant_es_admin()` no se tocan:
-- derivan de `mant_nivel()`. `puede_editar_mantenimiento()` tampoco: el check de
-- `usuario_modulos` sólo admite `secciones` con nivel Lectura.
--
-- POR QUÉ NO SE REABREN LAS TABLAS POR SECCIÓN, como se hizo con el stock de
-- Inventario: `ordenes_trabajo` la necesitan nueve secciones y RLS no recorta
-- columnas, así que dar MTBF dejaría leer todas las OT enteras, con su costo y
-- su descripción. Eso es justo lo que no tienen que ver. Además una tabla
-- olvidada en la lista no da error: se ve como una pantalla vacía. Para el
-- limitado lee el servidor, con el cliente admin y después de comprobar la
-- sección (`lecturaDeMantenimiento()` en lib/mantenimiento/auth.ts). El riesgo
-- que se acepta: el recorte dentro de una pantalla lo hace el servidor y no RLS.
--
-- La única reapertura es la de las fotos del cuaderno de contratista: se firman
-- desde el navegador con la sesión, así que ahí no hay servidor en el medio.
--
-- ORDEN: corre ANTES de desplegar las secciones de Mantenimiento en el catálogo
-- (`SECCIONES` en lib/core/access.ts). Al revés, la pantalla de usuarios deja
-- crear un limitado que por la base lee todo. A quien hoy tiene el módulo no le
-- cambia nada: al 24/12/2026 hay 0 permisos de Mantenimiento con `secciones`.
--
-- Se puede correr dos veces.
--
-- COMPROBACIÓN, después de correrla: tiene que dar tres filas con `true`.
--
--   select 'mant_nivel' as que,
--          pg_get_functiondef('public.mant_nivel(uuid)'::regprocedure)
--            ilike '%um.secciones is null%' as ok
--   union all
--   select 'tiene_acceso_mantenimiento',
--          pg_get_functiondef('public.tiene_acceso_mantenimiento()'::regprocedure)
--            ilike '%secciones is null%'
--   union all
--   select 'fotos del cuaderno',
--          exists (select 1 from pg_policies
--                   where schemaname = 'storage' and tablename = 'objects'
--                     and policyname = 'cuaderno_contratista_storage_select_seccion');
--
-- Y que cada uno conserve su nivel. `segun_la_base` tiene que ser igual a
-- `nivel` donde `secciones` es null, y null donde no lo es (salvo un
-- admin_sistema, que da `admin` siempre):
--
--   select u.nombre, u.apellido, u.rol, um.nivel, um.secciones,
--          public.mant_nivel(u.id) as segun_la_base
--     from public.usuario_modulos um
--     join public.usuarios u on u.id = um.usuario_id
--    where um.modulo = 'mantenimiento'
--    order by u.nombre;
-- ============================================================

-- ── 1. La lectura ────────────────────────────────────────────
create or replace function public.mant_nivel(uid uuid default auth.uid())
returns nivel_acceso
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from usuarios u where u.id = uid and u.rol = 'admin_sistema')
      then 'admin'::nivel_acceso
    else (
      select um.nivel
      from usuario_modulos um
      where um.usuario_id = uid and um.modulo = 'mantenimiento'
        and um.secciones is null
      order by um.nivel desc
      limit 1
    )
  end
$$;

comment on function public.mant_nivel(uuid) is
  'Nivel del usuario en el módulo mantenimiento ENTERO: un permiso limitado a '
  'secciones da null. Un admin_sistema tiene admin en todos los módulos, igual '
  'que nivelEnModulo() en el código.';

-- ── 2. Las dos escrituras de nivel Lectura ───────────────────
create or replace function public.tiene_acceso_mantenimiento()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'mantenimiento'
        and secciones is null
    ),
    false
  )
$$;

-- ── 3. Las fotos del cuaderno, para la sección que las muestra ─
--
-- Una policy más y no un cambio de la que está: las de SELECT son permisivas y
-- se suman. Sólo lectura; subir y borrar siguen pidiendo edición.
drop policy if exists cuaderno_contratista_storage_select_seccion on storage.objects;
create policy cuaderno_contratista_storage_select_seccion on storage.objects
  for select to authenticated
  using (
    bucket_id = 'cuaderno-contratista'
    and (select public.tiene_seccion('mantenimiento', 'partes-contratista'))
  );
