-- Observaciones de Compras sobre el pedido, y por qué no hay fecha estimada.
--
-- ── Por qué son dos columnas y no una ──────────────────────
--
-- «Sin fecha porque nadie la cargó» y «sin fecha, y acá está el motivo» son
-- dos estados distintos, y la bandeja de /compras/seguimiento necesita
-- separarlos: el primero es trabajo pendiente y el segundo es una respuesta.
-- Metidos en el mismo campo de texto no se distinguen, y la bandeja contaría
-- como resuelto todo lo que tenga algo escrito.
--
-- `observaciones_compra` lleva ese nombre y no `observaciones` para decir de
-- quién es: la escribe Compras sobre el pedido —«el proveedor dijo que entra
-- la semana que viene»— y no el solicitante sobre el requerimiento. La ve el
-- solicitante en /mis-pedidos, que es todo su valor: hoy esa pantalla le dice
-- que su pedido está en PEDIDO y nada más.
--
-- No se reusó ninguna columna existente. `detalle_extra` y `motivo_rechazo`
-- están y dicen otra cosa; reusar una por estar vacía es cómo un campo termina
-- significando dos cosas y nadie puede volver a filtrarlo.
--
-- ── Por qué NO lleva un check ──────────────────────────────
--
-- La regla «o la fecha o el motivo, nunca las dos vacías» la pone el modal y
-- la ruta, no la base. Medido el 17/12/2026: de los 413 requerimientos en
-- PEDIDO, 407 no tienen ni fecha estimada ni —obviamente— motivo. Un check
-- las dejaría sin poder actualizarse por ningún camino: ni para cargarles la
-- fecha, que es justamente lo que esto viene a habilitar.
--
-- Las dos son `text` y no `varchar(n)`: es texto libre a propósito. De las 413
-- en PEDIDO, seis tienen fecha estimada y ninguna tiene un motivo escrito en
-- ningún lado, así que no hay con qué armar una lista de opciones — y la que
-- falte se contesta con «Otro», que no dice nada.

alter table public.compras_requerimientos
  add column if not exists observaciones_compra text,
  add column if not exists fecha_estimada_omitida_motivo text;

comment on column public.compras_requerimientos.observaciones_compra is
  'Lo que Compras tiene para decir sobre la entrega de este pedido. Lo ve el solicitante en /mis-pedidos.';

comment on column public.compras_requerimientos.fecha_estimada_omitida_motivo is
  'Por qué este pedido no tiene fecha estimada de recepción. Se exige al registrar el pedido cuando la fecha va vacía.';
