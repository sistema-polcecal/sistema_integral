-- ============================================================
-- SdG — Permisos por sección
--
-- Hasta hoy un permiso de Lectura abre el módulo entero. Hay gente que
-- necesita ver el stock de Inventario antes de cargar un movimiento y no
-- tiene por qué ver las demás secciones (movimientos, reponer, la lista del
-- pañol, artículos, reservas de Taller Vial, tablero). Esconderlo en el menú
-- no alcanza: el corte tiene que estar en la base, donde RLS lo hace valer
-- aunque alguien llame a la API a mano.
--
-- Decisión (ver docs/superpowers/specs/2026-12-17-permisos-por-seccion-design.md):
--   * `usuario_modulos.secciones text[]`: null = módulo entero (todo lo que
--     existe hoy sigue igual); un arreglo no vacío = sólo esas secciones.
--   * Un permiso limitado es siempre de Lectura: el `check` lo impide para
--     Edición y Admin. Por eso `puede_editar_inventario()` y
--     `es_admin_inventario()` NO se tocan: un limitado nunca cumple su nivel.
--   * `tiene_acceso_inventario()` pasa a significar «módulo entero»
--     (`secciones is null`), así que todas las policies que la usan se cierran
--     solas para un limitado, sin editarlas una por una. Cerrado por defecto.
--   * `tiene_seccion(modulo, seccion)` reabre sólo lo que una sección necesita;
--     hoy, `inventario_articulos` para la sección `stock`.
--
-- Taller Vial no cambia para quien tiene Taller Vial: la policy de
-- `taller_vial_repuestos_asignados` es
-- `tiene_acceso_taller_vial() or tiene_acceso_inventario()`. Un limitado en
-- Inventario que no tenga Taller Vial deja de ver las reservas, y es lo
-- correcto: esa sección no es la suya.
--
-- Esta migración la corre una persona a mano en el editor SQL. El código que
-- nombra `secciones` en un select() NO puede desplegarse antes: hasta que la
-- columna exista, esos select fallan y ningún módulo lee permisos.
-- ============================================================

alter table public.usuario_modulos
  add column if not exists secciones text[];

-- Sólo Lectura puede limitarse, y un arreglo vacío no significa nada
-- (¿ninguna sección?): null es «todo», y quitar el acceso es borrar la fila.
alter table public.usuario_modulos
  drop constraint if exists usuario_modulos_secciones_solo_lectura;
alter table public.usuario_modulos
  add constraint usuario_modulos_secciones_solo_lectura
  check (secciones is null or (nivel = 'lectura' and cardinality(secciones) > 0));

-- «Módulo entero»: igual que la de 20260908083338 más `secciones is null`.
create or replace function public.tiene_acceso_inventario()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo = 'inventario'
        and secciones is null
    ),
    false
  )
$$;

-- «Esta sección»: módulo entero o una lista que la incluya.
-- `modulo` es un enum, de ahí el `::text` para compararlo con el parámetro.
create or replace function public.tiene_seccion(p_modulo text, p_seccion text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    es_admin_sistema() or exists (
      select 1 from usuario_modulos
      where usuario_id = auth.uid()
        and modulo::text = p_modulo
        and (secciones is null or p_seccion = any(secciones))
    ),
    false
  )
$$;

-- El stock sale de `inventario_articulos`: es lo único que se reabre.
-- Función envuelta en select: se evalúa una vez y no por fila.
drop policy if exists inventario_articulos_select on public.inventario_articulos;
create policy inventario_articulos_select on public.inventario_articulos
  for select to authenticated
  using ((select tiene_seccion('inventario', 'stock')));
