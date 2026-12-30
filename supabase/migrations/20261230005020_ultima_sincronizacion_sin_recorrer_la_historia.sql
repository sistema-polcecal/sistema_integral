-- ============================================================
-- SdG — La última sincronización, sin recorrer la historia
--
-- CONTINÚA LA 20261105092248 Y NO CAMBIA LO QUE LA VISTA DICE: cambia cuánto
-- lee para decirlo. La regla de preferencia —canónico, después producción,
-- después la más reciente— queda igual, y la propia migración lo comprueba
-- contra los datos de verdad antes de reemplazar nada (ver el bloque `do`).
--
-- QUÉ PASABA. La vista devuelve una fila por recurso (33 hoy), pero para
-- elegirla ordenaba TODAS las corridas: un `distinct on` sobre la tabla
-- entera. Medido el 30/12/2026 contra producción:
--
--   sincronizaciones            120.070 filas, desde el 27/08/2026
--   de los últimos 7 días        18.200  (unas 2.600 por día, y no se borran)
--   por recurso                  ~7.200 en cada uno de los doce más cargados
--   compras_sincronizaciones      8.032 importaciones
--
-- O sea que leer «cuándo se sincronizaron los avisos» recorría las 7.237
-- corridas de ese recurso para quedarse con una, y leer la vista entera —la
-- salud del sistema— ordenaba las 128.000. Y la tabla crece sola: cada semana
-- la misma pregunta cuesta un poco más.
--
-- CUÁNTO COSTABA, medido en producción con las métricas de Vercel
-- (16/12 al 30/12/2026, duración del pedido a /rest/v1/ultima_sincronizacion):
--
--   /api/cron/avisos-al-instante   784 lecturas   mediana 2.494 ms
--   /api/home/avisos                68            mediana 2.306 ms   ← la campana
--   /mantenimiento/ordenes          54            mediana 1.352 ms
--   /mantenimiento/avisos           64            mediana 1.041 ms
--
-- En una carga de /mantenimiento/avisos era, dos veces de tres, la consulta
-- más lenta de las trece: el cartel de «Actualizado hace…», que es un dato
-- accesorio, decidía cuánto tardaba la pantalla.
--
-- LO QUE SE SABE Y LO QUE SE INFIERE, porque no es lo mismo. Con la base
-- «caliente» la vista NO es lenta: medida desde afuera con seis repeticiones,
-- un recurso contesta en el piso de la ida y vuelta (~300 ms) y la vista
-- entera en ~590. Lo lento es la PRIMERA lectura después de un rato: 2.253 ms
-- la primera y 260–340 las ocho siguientes, en la misma corrida. Se infiere
-- —no se pudo pedir el plan a producción, PostgREST lo niega con PGRST107—
-- que es lectura en frío: las corridas de un recurso están intercaladas con
-- las de todos los demás, así que juntar 7.200 filas de uno toca casi todas
-- las páginas de la tabla. Las pantallas se abren de a ratos, así que les toca
-- el caso frío seguido. Lo que sí está medido es lo que cambia: en el ensayo
-- la vista pasa de leer todas las filas del grupo a ~35 bajadas por el índice.
--
-- CÓMO SE ENSAYÓ, porque acá no hay otra base donde probar. En un Postgres
-- embebido (PGlite), con el esquema copiado de las migraciones y 128.000 filas
-- inventadas con la forma de las de producción —las cuatro generaciones
-- mezcladas: sin columnas, preview, el otro despliegue y la canónica—. La
-- vista nueva dio EXACTAMENTE lo mismo que la de la 20261105092248 en seis
-- casos: las dos tablas vacías, sólo Compras, una sola fila, 3.000 filas,
-- 120.070 filas, y un compras/planilla presente en las dos tablas a la vez
-- (que hoy no pasa, y tiene que seguir desempatando igual). Corrida dos veces
-- seguidas en cada caso. Tiempos ahí, mediana de 15:
--
--                     antes      ahora
--   un recurso        0,5 ms     1,4 ms    (*)
--   un módulo        27,3 ms     1,4 ms
--   toda la vista    93,5 ms     1,6 ms
--
-- (*) HAY UN CASO QUE QUEDA UN POCO PEOR, y es el más frecuente: pedir un solo
-- recurso. Con el índice nuevo la vista vieja ya lo contestaba con una bajada;
-- la nueva arma las 33 filas y descarta 32, porque el filtro no entra en un
-- CTE recursivo. Es un milisegundo contra una ida y vuelta de noventa, y a
-- cambio el costo deja de depender de cuánta historia haya. Se eligió así.
--
-- LO QUE ESTO NO HACE. No borra historia: la tabla sigue creciendo 2.600 filas
-- por día y decidir cuánto se guarda es de una persona, no de esta migración.
-- Y los tiempos de arriba son de un ensayo con datos inventados: el número de
-- producción se ve recién después de aplicarla, en la misma métrica de Vercel.
--
-- SE PUEDE CORRER DOS VECES. Y si la comprobación falla, el editor revierte
-- todo —el índice incluido— y la base queda como estaba.
-- ============================================================

-- El índice que deja contestar «la preferida de este recurso» con una sola
-- bajada: las dos primeras columnas ubican el grupo y las tres siguientes son,
-- en el mismo orden y sentido, el `order by` con que la vista elige. Las dos
-- expresiones van escritas IGUAL que en la vista: Postgres usa un índice de
-- expresión sólo si la expresión coincide.
create index if not exists sincronizaciones_preferida_idx
  on sincronizaciones (
    modulo,
    recurso,
    ((canonico is true)) desc,
    ((entorno is not distinct from 'production')) desc,
    created_at desc
  );

-- La vista nueva se arma primero con otro nombre, para poder compararla con la
-- que está antes de reemplazarla.
create or replace view ultima_sincronizacion_nueva
with (security_invoker = true) as
  with recursive grupos as (
    -- Los pares (modulo, recurso) que existen, saltando por el índice de uno
    -- al siguiente: tantas bajadas como recursos haya, no como corridas.
    (
      select modulo, recurso
      from sincronizaciones
      order by modulo, recurso
      limit 1
    )
    union all
    select siguiente.modulo, siguiente.recurso
    from grupos g
    cross join lateral (
      select s.modulo, s.recurso
      from sincronizaciones s
      where (s.modulo, s.recurso) > (g.modulo, g.recurso)
      order by s.modulo, s.recurso
      limit 1
    ) siguiente
  )
  select distinct on (modulo, recurso)
    modulo, recurso, ok, error, created_at
  from (
    -- La preferida de cada recurso: la misma regla de la 20261105092248,
    -- aplicada adentro de cada grupo y cortada en la primera.
    select mejor.modulo, mejor.recurso, mejor.ok, mejor.error, mejor.created_at,
           mejor.entorno, mejor.canonico
    from grupos g
    cross join lateral (
      select s.modulo, s.recurso, s.ok, s.error, s.created_at, s.entorno, s.canonico
      from sincronizaciones s
      where s.modulo = g.modulo
        and s.recurso = g.recurso
      order by
        (s.canonico is true) desc,
        (s.entorno is not distinct from 'production') desc,
        s.created_at desc
      limit 1
    ) mejor
    union all
    -- Compras: su última importación. Entra como desconocida, igual que antes.
    (
      select
        'compras'      as modulo,
        'planilla'     as recurso,
        error is null  as ok,
        error,
        created_at,
        null::text     as entorno,
        null::boolean  as canonico
      from compras_sincronizaciones
      where direccion = 'importar'
      order by created_at desc
      limit 1
    )
  ) todas
  -- El mismo `order by` de siempre, ahora sobre una fila por fuente: sólo
  -- decide algo si algún día `sincronizaciones` tuviera también un
  -- compras/planilla, y ahí desempata como desempataba la vista anterior.
  order by
    modulo,
    recurso,
    (canonico is true) desc,
    (entorno is not distinct from 'production') desc,
    created_at desc;

-- La comprobación: si la nueva no dice EXACTAMENTE lo mismo que la que está,
-- se corta acá y el editor revierte todo —el índice incluido—.
do $$
declare
  diferencias integer;
begin
  select count(*) into diferencias
  from (
    (select * from ultima_sincronizacion except select * from ultima_sincronizacion_nueva)
    union all
    (select * from ultima_sincronizacion_nueva except select * from ultima_sincronizacion)
  ) d;

  if diferencias > 0 then
    raise exception
      'La vista nueva no coincide con la anterior en % fila(s). No se cambió nada. '
      'Si justo corrió una sincronización, volver a ejecutar; si se repite, no aplicar.',
      diferencias;
  end if;
end $$;

-- Recién ahora se reemplaza. `create or replace` no sirve para esto —el cuerpo
-- tendría que estar escrito dos veces en el archivo—, así que se saca la vieja
-- y la nueva toma su nombre, las dos cosas dentro de la misma transacción.
drop view ultima_sincronizacion;
alter view ultima_sincronizacion_nueva rename to ultima_sincronizacion;

-- La vista nueva es otro objeto, así que no hereda los permisos de la que se
-- sacó. Los privilegios por omisión de Supabase ya se los dan al crearla; esto
-- los deja escritos para no depender de eso. Quién ve qué fila lo sigue
-- decidiendo RLS sobre las dos tablas, por el `security_invoker`.
grant select on ultima_sincronizacion to authenticated, service_role;

-- PostgREST guarda el esquema en memoria: se le avisa que cambió.
notify pgrst, 'reload schema';

comment on view ultima_sincronizacion is
  'La última sincronización de cada recurso, de todos los módulos. Alimenta el '
  'cartel de "Actualizado hace…" y los pasos caídos de las pantallas que '
  'espejan una planilla. Prefiere la corrida del despliegue canónico y después '
  'la de producción (ver la 20261105092248). Desde la 20261230005020 no ordena '
  'la historia entera: salta de recurso en recurso por el índice '
  'sincronizaciones_preferida_idx y toma una fila de cada uno.';
