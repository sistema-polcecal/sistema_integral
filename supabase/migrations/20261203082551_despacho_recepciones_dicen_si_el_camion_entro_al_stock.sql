-- ============================================================
-- UNA RECEPCIÓN DICE SI EL CAMIÓN ENTRÓ AL STOCK DE CARBONILLA
--
-- Desde el 16/09/2026 cerrar una recepción de Despacho anota el camión en el
-- libro de Calidad: `anotarLaRecepcionEnElStock()` escribe el movimiento y lo
-- exporta a la planilla en el mismo paso. Ese camino no cambia. Lo que faltaba
-- es qué pasa cuando NO entra.
--
-- POR QUÉ HACE FALTA AHORA, Y NO EN SEPTIEMBRE
--
-- Aquella función se escribió con un paracaídas: si el stock no se movía, el
-- aviso se mostraba y «lo iba a levantar la sincronización». Era cierto hasta el
-- 13/10/2026, cuando `sincronizarCarbonillaConOdoo` se reemplazó por
-- `controlarContraOdoo`, que compara contra Odoo y -- en sus propias palabras --
-- «no inserta ni borra nada». Desde entonces NO HAY NADIE QUE LEVANTE un camión
-- que no entró, y el fallo tampoco dejaba rastro: el aviso vivía en un
-- `useState` de la pantalla de la balanza y se iba con el refresh.
--
-- Mientras el sector cargaba igual esas entradas a mano en la planilla, eso no
-- se notaba: el camión entraba por la otra puerta. El 02/12/2026 se decidió que
-- para los diez proveedores de `despacho_recepcion_proveedores` LA RECEPCIÓN SEA
-- LA ÚNICA ENTRADA, y ahí la planilla dejó de ser el colchón: un camión que no
-- entra deja el saldo corto y nada avisa.
--
-- Medido el 02/12/2026 contra producción, que es lo que vuelve urgente esto:
-- `despacho_recepciones` tenía 0 filas -- el circuito nunca había corrido -- y de
-- los 1.248 movimientos de carbonilla, 1.246 venían de la planilla y 2 eran
-- manuales. Ninguno tenía `despacho_recepcion_id`.
--
-- QUÉ SIGNIFICA CADA VALOR
--
-- `stock_error` en null quiere decir **el camión entró**. Cualquier texto quiere
-- decir que no entró, y ese texto es el motivo SIN TRADUCIR -- lo que dijo Odoo,
-- o lo que dijo Google al escribir la planilla, o «este proveedor no está
-- declarado como carbonillero» --. Es la misma decisión que `odoo_error` y que
-- `sheets_pendiente`, y por el mismo motivo: un diagnóstico que no se distingue
-- de otro no es un diagnóstico, y eso ya costó una tarde entera en Compras.
--
-- El par con `_en` existe para poder preguntar «¿desde cuándo?» sin mirar
-- `actualizado_en`, que se mueve por cualquier otra cosa.
--
-- EL ÍNDICE ES PARCIAL, como el de `sheets_pendiente` de esta misma tabla: lo
-- normal es que no haya ninguno, así que un índice sobre toda la tabla sería
-- casi entero nulos. OJO para quien venga: un índice parcial NO SIRVE como
-- destino de un `ON CONFLICT` (trampa del README de migraciones). Acá no se usa
-- para eso -- sólo para listar los pendientes --, y no hay que empezar a usarlo.
-- ============================================================

alter table despacho_recepciones
  add column if not exists stock_error    text,
  add column if not exists stock_error_en timestamptz;

comment on column despacho_recepciones.stock_error is
  'Por qué este camión no entró al stock de carbonilla de Calidad, sin traducir. '
  'En null quiere decir que entró. Lo escribe `anotarYRecordar()` al cerrar y al '
  'reintentar desde la pantalla de recepciones.';

comment on column despacho_recepciones.stock_error_en is
  'Cuándo se anotó ese motivo. Aparte de `actualizado_en`, que se mueve por '
  'cualquier otro cambio de la recepción.';

create index if not exists despacho_recepciones_stock_error_idx
  on despacho_recepciones (stock_error_en)
  where stock_error is not null;

notify pgrst, 'reload schema';
