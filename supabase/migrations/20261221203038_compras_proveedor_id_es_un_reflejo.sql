-- ============================================================
-- Un pedido a varios proveedores — segundo tiempo: invertir el dueño
-- ============================================================
-- El primer tiempo (20261019110519) creó `compras_requerimiento_proveedores`
-- y la llenó, sin tocar `compras_requerimientos.proveedor_id`. Esto es el
-- paso que se nota: esa columna deja de ser un dato y pasa a ser un REFLEJO
-- de la tabla hija.
--
--   una sola fila hija  →  proveedor_id = ese proveedor
--   varias filas hijas  →  proveedor_id = NULL
--
-- Por qué así y no migrando a los que leen: la columna la leen 119 archivos.
-- Migrarlos a todos es un cambio enorme; dejarlos leyendo una columna que
-- miente es peor. Con el reflejo siguen andando sin tocarse y NUNCA mienten:
-- muestran el proveedor cuando hay uno y nada cuando son varios. Es la regla
-- de siempre — mejor null que un enlace equivocado, porque un enlace
-- equivocado no se nota nunca.
--
-- Lo que esto arregla, medido el 21/12/2026:
--
--   22 "proveedores" que son en realidad una lista, los 22 sin CUIT y
--      los 22 activos — eran 19 el 19/10, y NADIE los cargó a mano:
--      los creaba la sincronización al ver una combinación nueva
--   23 RI comprados a una de esas listas, por $190.575.727
--    0 de ellos llegó nunca a tener una orden en Odoo
--
-- Si alguien pregunta cuánto se le compró a TORRACO, la respuesta está
-- $58 millones corta, porque esa plata figura a nombre de combinaciones.
--
-- ─────────────────────────────────────────────────────────────
-- ANTES DE APLICAR: la tabla hija tiene que estar completa
-- ─────────────────────────────────────────────────────────────
-- Esto es lo único que puede salir mal, y sale mal en silencio. Un reflejo
-- calculado sobre una tabla incompleta le BORRA el proveedor a todo pedido
-- que no tenga fila hija.
--
-- Y la tabla estuvo incompleta dos meses: su `insert` del 19/10 fue la única
-- escritura que hubo nunca, así que era una foto de ese día, con 378 pedidos
-- afuera. `scripts/filas-hijas-al-dia.mts` los puso al día el 21/12/2026
-- (379 filas) y dejó 2.339 de 2.339. Correrlo en seco antes de aplicar esto:
-- tiene que decir **0 pedidos sin fila hija**. Si dice otra cosa, aplicarlo
-- primero.
--
-- Desde el mismo día el código llena la tabla solo, por las tres puntas que
-- escribían la columna a mano: la sincronización de la planilla (el alta y el
-- relleno de huecos) y elegir una cotización de la comparativa.
--
-- ─────────────────────────────────────────────────────────────
-- QUÉ VA A HACER, simulado contra producción el 21/12/2026
-- ─────────────────────────────────────────────────────────────
-- Las dos escrituras de abajo se corrieron como SELECT antes de escribir
-- esto. Si al aplicarla el editor dice otros números, algo se movió y
-- conviene mirarlo antes de seguir:
--
--   25 requerimientos cambian de `proveedor_id`
--      22 pasan a NULL — son los repartidos, y es el cambio que se busca
--       3 pasan a tener un proveedor: su columna NO coincidía con la tabla
--         hija. Son divergencias que existían y que nadie podía ver,
--         porque hasta hoy las dos formas no se comparaban nunca
--   21 proveedores-lista se dan de baja
--    1 queda activo: «TORRACO, CT PROYECTOS»

-- ── El reflejo ───────────────────────────────────────────────
create or replace function public.compras_reflejar_proveedor(p_requerimiento uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuantos int;
  v_unico   uuid;
  v_nuevo   uuid;
begin
  select count(*), (array_agg(proveedor_id))[1]
    into v_cuantos, v_unico
    from public.compras_requerimiento_proveedores
   where requerimiento_id = p_requerimiento;

  -- Con una sola fila, el primer elemento del array ES esa fila. Con varias
  -- o ninguna, null.
  --
  -- Va `(array_agg(...))[1]` y no `min()`: **Postgres no tiene `min(uuid)`**,
  -- y eso no lo atrapa nada de este repo —ni `tsc`, ni los tests, ni el
  -- build—, porque el SQL sólo lo ve el servidor. Acá además lo tapaba que
  -- plpgsql no valida el cuerpo de una función hasta ejecutarla: las dos
  -- funciones se habrían creado sin chistar y habrían reventado recién al
  -- correr un trigger. El que lo delató fue el `update` del final, que sí se
  -- compila al aplicarse, con un `42883: function min(uuid) does not exist`.
  v_nuevo := case when v_cuantos = 1 then v_unico else null end;

  -- El `is distinct from` no es optimización: sin él este update se dispara
  -- aunque no cambie nada, y como el trigger de abajo vuelve a entrar acá,
  -- eso sería una vuelta de más en cada escritura.
  update public.compras_requerimientos
     set proveedor_id = v_nuevo
   where id = p_requerimiento
     and proveedor_id is distinct from v_nuevo;
end;
$$;

comment on function public.compras_reflejar_proveedor(uuid) is
  'Recalcula compras_requerimientos.proveedor_id desde la tabla hija: el único proveedor si hay uno, null si hay varios o ninguno.';

-- ── Cuando cambia la tabla hija, el reflejo se actualiza ─────
create or replace function public.compras_hija_de_proveedores_cambio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    perform public.compras_reflejar_proveedor(old.requerimiento_id);
    return old;
  end if;

  -- Un UPDATE puede mudar la fila de pedido: hay que refrescar los dos.
  if tg_op = 'UPDATE' and old.requerimiento_id is distinct from new.requerimiento_id then
    perform public.compras_reflejar_proveedor(old.requerimiento_id);
  end if;

  perform public.compras_reflejar_proveedor(new.requerimiento_id);
  return new;
end;
$$;

drop trigger if exists compras_hija_de_proveedores_cambio on public.compras_requerimiento_proveedores;
create trigger compras_hija_de_proveedores_cambio
  after insert or update or delete on public.compras_requerimiento_proveedores
  for each row execute function public.compras_hija_de_proveedores_cambio();

-- ── Y nadie puede escribir la columna a mano ─────────────────
-- Esto es lo que vuelve reflejo a la columna DE VERDAD. Un reflejo que se
-- puede escribir no es un reflejo: hasta hoy la escribían tres lugares, y el
-- día que un cuarto la escriba sin tocar la tabla hija, las dos formas dirían
-- cosas distintas y ganaría la que corrió última, sin que nada avise.
--
-- Sólo pisa el valor cuando el pedido TIENE filas hijas. Un pedido sin
-- ninguna —los que nunca llegaron a tener proveedor— no se toca, así que
-- esto no puede borrar nada que la tabla hija no sepa.
--
-- El que parece que esto rompe y no rompe es **fusionar dos proveedores
-- duplicados**, que re-apunta en masa. Se comprobó antes de escribirlo:
-- `compras_requerimiento_proveedores` ya está en `TABLAS_QUE_APUNTAN`
-- (`lib/core/fusionDeProveedores.ts`) y, por el orden alfabético de esa
-- lista, se mueve ANTES que `compras_requerimientos`. O sea que cuando la
-- fusión llega a la columna, el reflejo ya la dejó en el proveedor nuevo y el
-- trigger recalcula el mismo valor.
--
-- Lo que sí cambia, y es un costo asumido: el `.eq("proveedor_id", viejo)`
-- de ese paso ya no encuentra filas, así que el informe de la fusión va a
-- decir 0 movidas en `compras_requerimientos` donde antes decía N. El dato
-- quedó bien igual; lo que miente es el conteo.
create or replace function public.compras_proveedor_id_es_un_reflejo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuantos int;
  v_unico   uuid;
begin
  select count(*), (array_agg(proveedor_id))[1]
    into v_cuantos, v_unico
    from public.compras_requerimiento_proveedores
   where requerimiento_id = new.id;

  if v_cuantos > 0 then
    new.proveedor_id := case when v_cuantos = 1 then v_unico else null end;
  end if;

  return new;
end;
$$;

drop trigger if exists compras_proveedor_id_es_un_reflejo on public.compras_requerimientos;
create trigger compras_proveedor_id_es_un_reflejo
  before update of proveedor_id on public.compras_requerimientos
  for each row execute function public.compras_proveedor_id_es_un_reflejo();

-- ── Poner la columna al día ──────────────────────────────────
-- Un pedido sin filas hijas NO entra: el `from` no le da fila para cruzar,
-- así que conserva lo que tenga. Es la misma forma que usa el enlace de
-- sectores de Seguridad e Higiene, y por el mismo motivo: con un subselect
-- escalar, un pedido sin filas quedaría en null sin que nada lo distinga de
-- un éxito.
update public.compras_requerimientos r
   set proveedor_id = h.unico
  from (
    select requerimiento_id,
           case when count(*) = 1 then (array_agg(proveedor_id))[1] end as unico
      from public.compras_requerimiento_proveedores
     group by requerimiento_id
  ) h
 where r.id = h.requerimiento_id
   and r.proveedor_id is distinct from h.unico;

-- ── Y los proveedores que eran una lista se dan de baja ──────
-- Para que dejen de aparecer en los desplegables: su razón de existir era que
-- la columna no sabía expresar una compra repartida, y ya la sabe.
--
-- El `not exists` deja activo al que todavía hace falta. Hoy es uno:
-- «TORRACO, CT PROYECTOS», que no se parte porque CT PROYECTOS no figura en
-- el catálogo, así que su pedido sigue apuntándole. Darlo de baja dejaría ese
-- pedido sin nada que mostrar. El día que alguien cree ese proveedor, la
-- sincronización parte el nombre sola y esto se puede volver a correr.
update public.proveedores p
   set activo = false
 where p.nombre like '%,%'
   and p.activo
   and not exists (
     select 1
       from public.compras_requerimiento_proveedores h
      where h.proveedor_id = p.id
   );
