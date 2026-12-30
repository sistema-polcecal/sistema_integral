import type { Modulo } from "./types";

export interface NavItem {
  label: string;
  href: string;
  // Módulo requerido para ver el item (undefined = siempre visible si hay sesión).
  modulo?: Modulo;
  // Restringe a usuarios con nivel "admin" en `modulo` (ej. Turnos/Feriados/
  // Configuración de RRHH: cualquier admin del módulo, no hace falta ser
  // admin_sistema/admin global).
  soloAdmin?: boolean;
  /**
   * Sólo para quien está en la lista de aprobadores de Compras.
   *
   * Aprobar no depende del nivel: administrar el módulo y autorizar un gasto son
   * cosas distintas y las hacen personas distintas.
   */
  soloAprobadorCompras?: boolean;
  /**
   * Para quien esté en **alguna** de las dos listas de aprobación.
   *
   * Aprobaciones muestra dos cosas que no las decide la misma gente: los
   * requerimientos, que aprueba `compras_aprobadores`, y las órdenes de
   * servicio, que aprueba `os_aprobadores`. Una pantalla que se ve sólo con la
   * primera dejaría afuera a quien fue puesto justamente para la segunda.
   *
   * Adentro, cada sección habilita sus botones según la lista que le toca:
   * entrar y poder decidir no son lo mismo.
   */
  soloAprobadorDeAlgo?: boolean;
  // Restringe a admin_sistema/admin global, sin importar el módulo (ej.
  // Usuarios: gestiona permisos de todos los módulos, no es RRHH-específico).
  soloAdminGlobal?: boolean;
  /**
   * La sección a la que pertenece la hoja. Si el permiso de lectura del usuario
   * se limitó a algunas secciones del módulo, sólo ve las hojas cuya sección
   * figure en la lista; una hoja sin `seccion` queda afuera.
   */
  seccion?: string;
  /** La hoja no se ofrece como sección; un permiso limitado no la ve. */
  sinSeccion?: true;
  children?: NavItem[];
}

/*
 * Estructura de navegación del SdG. La visibilidad real se filtra por permisos.
 *
 * **Cada grupo lleva su propia raíz como primer hijo**, y eso no es una
 * repetición de más: desde el 04/11/2026 el encabezado de un grupo sólo
 * despliega y no navega, así que ese hijo es el **único** camino a la portada
 * del módulo desde el menú. Un grupo nuevo sin él deja su página huérfana, y
 * nada lo avisa — por eso hay un test en `nav.test.ts` que lo exige.
 */
export const NAV: NavItem[] = [
  { label: "Inicio", href: "/" },
  // Sin `modulo`, como Inicio, y es deliberado: la Agenda no es un módulo con
  // permisos sino una sección que ven los catorce usuarios, y cada uno ve sólo
  // lo que creó o a lo que lo invitaron (eso lo resuelve RLS, no el menú).
  // Ponerle un `modulo` la escondería de quien no tiene ninguno de los doce.
  { label: "Agenda", href: "/agenda" },
  {
    label: "RRHH",
    href: "/rrhh",
    modulo: "rrhh",
    children: [
      { label: "Tablero", href: "/rrhh", modulo: "rrhh" },
      {
        label: "Administración",
        href: "/rrhh/empleados",
        modulo: "rrhh",
        children: [
          { label: "Empleados", href: "/rrhh/empleados", modulo: "rrhh" },
          { label: "Turnos", href: "/rrhh/turnos", modulo: "rrhh", soloAdmin: true },
          { label: "Feriados", href: "/rrhh/feriados", modulo: "rrhh", soloAdmin: true },
        ],
      },
      {
        label: "Control",
        href: "/rrhh/fichadas",
        modulo: "rrhh",
        children: [
          { label: "Marcaciones", href: "/rrhh/fichadas", modulo: "rrhh" },
          { label: "Licencias", href: "/rrhh/ausencias?tab=licencias", modulo: "rrhh" },
          { label: "Ausencias", href: "/rrhh/ausencias?tab=injustificadas", modulo: "rrhh" },
        ],
      },
      {
        label: "Asistencia",
        href: "/rrhh/asistencia",
        modulo: "rrhh",
        children: [
          { label: "Por período", href: "/rrhh/asistencia?tab=periodo", modulo: "rrhh" },
          { label: "Por día", href: "/rrhh/asistencia?tab=dia", modulo: "rrhh" },
        ],
      },
      {
        label: "Vacaciones",
        href: "/rrhh/vacaciones",
        modulo: "rrhh",
        children: [
          { label: "Por empleado", href: "/rrhh/vacaciones?tab=balance", modulo: "rrhh" },
          { label: "Historial", href: "/rrhh/vacaciones?tab=historial", modulo: "rrhh" },
        ],
      },
      { label: "Francos", href: "/rrhh/francos", modulo: "rrhh" },
      { label: "Liquidaciones", href: "/rrhh/liquidaciones", modulo: "rrhh" },
      { label: "Configuración", href: "/rrhh/configuracion", modulo: "rrhh", soloAdmin: true },
      { label: "Analítico", href: "/rrhh/analitico", modulo: "rrhh" },
    ],
  },
  {
    label: "Remises",
    href: "/remises",
    modulo: "remises",
    children: [
      { label: "Tablero", href: "/remises", modulo: "remises" },
      { label: "Hoy", href: "/remises/hoy", modulo: "remises" },
      { label: "Semana", href: "/remises/semana", modulo: "remises" },
      { label: "Empleados", href: "/remises/empleados", modulo: "remises" },
      { label: "Vehículos", href: "/remises/vehiculos", modulo: "remises" },
      { label: "Historial", href: "/remises/historial", modulo: "remises" },
      { label: "Configuración", href: "/remises/configuracion", modulo: "remises" },
    ],
  },
  {
    label: "Mantenimiento",
    href: "/mantenimiento",
    modulo: "mantenimiento",
    // El mismo orden que la app de Mantenimiento: se entra por el tablero, se
    // mira una máquina, y de ahí para abajo el trabajo — lo que se avisa, lo
    // que se hace y lo que se planifica.
    children: [
      { label: "Tablero", href: "/mantenimiento", modulo: "mantenimiento" },
      { label: "Equipos", href: "/mantenimiento/equipos", modulo: "mantenimiento", seccion: "equipos" },
      { label: "MTBF", href: "/mantenimiento/mtbf", modulo: "mantenimiento", seccion: "mtbf" },
      // Al lado de MTBF porque son el par: cada cuánto falla una máquina y
      // cuánto cuesta. Las dos se miran por equipo y se leen juntas.
      { label: "Costos", href: "/mantenimiento/costos", modulo: "mantenimiento", seccion: "costos" },
      { label: "Avisos", href: "/mantenimiento/avisos", modulo: "mantenimiento", seccion: "avisos" },
      { label: "Órdenes de trabajo", href: "/mantenimiento/ordenes", modulo: "mantenimiento", seccion: "ordenes" },
      // Debajo de las órdenes porque sale de ellas: el catálogo se propone con
      // lo que esas órdenes dicen que ya se viene haciendo.
      { label: "Tareas preventivas", href: "/mantenimiento/tareas-preventivas", modulo: "mantenimiento", seccion: "tareas-preventivas" },
      /*
       * «Mantenimientos programados» VUELVE AL MENÚ EL 25/11/2026.
       *
       * Esa pantalla configura el motor `periodicas`, que es la otra mitad de
       * lo que crea órdenes solo, y **nada en la aplicación la enlazaba**: se
       * llegaba tipeando la URL. Una pantalla a la que sólo se llega tipeando
       * la URL es una que no existe, y los números lo dicen — medido el
       * 24/11/2026: **1** programado en toda la base y **cero** OT nacidas de
       * uno en toda la historia.
       *
       * Va debajo de «Tareas preventivas» porque es lo que sigue: el catálogo
       * dice qué tareas tiene un equipo y esto dice cada cuánto se generan
       * solas. La sección «Lo que crea órdenes solo» de la Configuración
       * también la enlaza, pero esa pantalla es de administradores y ésta la
       * ve cualquiera con el módulo.
       */
      { label: "Mantenimientos programados", href: "/mantenimiento/mantenimientos", modulo: "mantenimiento", seccion: "mantenimientos" },
      /*
       * ACÁ VIVÍA «Cargar sin señal», Y SE SACÓ EL 02/11/2026.
       *
       * `/cargar` sigue existiendo y no se tocó: es donde se ve y se corrige
       * lo que quedó esperando, y se llega por la barra que el layout monta
       * sola cuando hay algo pendiente. Lo que dejó de tener sentido es que
       * fuera un **destino de menú**, porque eso obligaba a acordarse de ir
       * ahí *antes* de quedarse sin red, que es justo lo que nadie hace.
       *
       * Ahora los botones de siempre —«Avisar de una falla», «Nueva orden de
       * trabajo» y «Nueva condición»— caen solos a la cola cuando el envío no
       * sale. El camino sin señal dejó de ser algo que se elige.
       *
       * Y de paso se arregló un efecto que nadie había mirado: esta entrada
       * estaba bajo `modulo: "mantenimiento"`, así que quien tenía Seguridad e
       * Higiene y no Mantenimiento **no veía ningún link** a la única pantalla
       * desde la que se podía cargar una condición insegura.
       */
      { label: "Órdenes de servicio", href: "/mantenimiento/ordenes-servicio", modulo: "mantenimiento", seccion: "ordenes-servicio" },
      // Debajo de las órdenes de servicio porque es lo mismo visto por el otro
      // lado: allá se le pide un trabajo a un tercero, acá se carga el papel
      // con el que un tercero dice qué hizo cada día.
      { label: "Partes de contratista", href: "/mantenimiento/partes-contratista", modulo: "mantenimiento", seccion: "partes-contratista" },
      /*
       * LOS DOS RÓTULOS DE ABAJO NO COINCIDEN CON SU RUTA, Y ES A PROPÓSITO.
       *
       * Se pidió el 17/11/2026: en la planta «programar» es decidir el trabajo
       * del día —que es lo que vive en `/planificacion`—, y la semana de turnos
       * del taller es repartir gente, no trabajo. Así que los nombres se
       * cruzaron y **las urls no se tocaron**: cambiarlas rompería los enlaces
       * que ya circulan por correo, los `href` de media docena de pantallas y
       * no le cambiaría el nombre a ninguna tabla (`planificacion_diaria`,
       * `mant_programacion_referencia`), que siguen diciendo lo de antes.
       *
       * O sea: «Programación» es `/mantenimiento/planificacion` y «Asignación
       * RR.HH» es `/mantenimiento/programacion`. Cuando un texto de pantalla
       * nombre una de las dos, el nombre que vale es el de acá y no el de la
       * ruta — que es justamente lo que hace fácil escribir el nombre viejo sin
       * darse cuenta.
       */
      { label: "Programación", href: "/mantenimiento/planificacion", modulo: "mantenimiento", seccion: "planificacion" },
      // La ve sólo el admin de Mantenimiento, que es el encargado del taller: la
      // semana de turnos y quién falta. No es una pantalla de consulta general.
      { label: "Asignación RR.HH", href: "/mantenimiento/programacion", modulo: "mantenimiento", soloAdmin: true, sinSeccion: true },
      { label: "Análisis", href: "/mantenimiento/analisis", modulo: "mantenimiento", seccion: "analisis" },
      { label: "Producción", href: "/mantenimiento/produccion", modulo: "mantenimiento", seccion: "produccion" },
      { label: "Historial", href: "/mantenimiento/historial", modulo: "mantenimiento", seccion: "historial" },
      {
        label: "Configuración",
        href: "/mantenimiento/configuracion",
        modulo: "mantenimiento",
        soloAdmin: true,
        sinSeccion: true,
      },
    ],
  },
  {
    label: "Compras",
    href: "/compras",
    modulo: "compras",
    // "Gráficos" y no "Tablero" como en los otros trece: esa raíz es el
    // dashboard de gráficos, y acá "Tablero" ya es otra pantalla —la de las
    // cinco etapas del circuito con sus montos—. Dos ítems con el mismo
    // nombre y distinto destino es peor que una etiqueta despareja.
    //
    // Después del tablero va el trabajo del día a día, que es el orden del
    // circuito: se piden, se aprueban, se compran, se reciben.
    children: [
      { label: "Gráficos", href: "/compras", modulo: "compras" },
      { label: "Tablero", href: "/compras/tablero", modulo: "compras", seccion: "tablero" },
      { label: "Requerimientos", href: "/compras/requerimientos", modulo: "compras", seccion: "requerimientos" },
      // Después de Requerimientos, que es el orden del circuito: se piden, se
      // aprueban, se compran, se reciben.
      { label: "Seguimiento", href: "/compras/seguimiento", modulo: "compras", sinSeccion: true },
      /**
       * Atajo a la sección de Mantenimiento, no una copia.
       *
       * La gestión de las órdenes de servicio va a pasar a Compras: es el mismo
       * trabajo que un requerimiento —se piden presupuestos y se baja una
       * comparativa— sólo que se pide un servicio en vez de un material. Por
       * ahora las gestionan los dos, así que el atajo apunta a la pantalla que
       * ya existe. Duplicarla dejaría dos copias diciendo cosas distintas de la
       * misma OS.
       *
       * Va gateado por `mantenimiento` y no por `compras` aunque viva en este
       * menú: el destino es una ruta de Mantenimiento y su layout manda a `/` a
       * quien no tenga el módulo. Mostrar un ítem que rebota es peor que no
       * mostrarlo. Y como el grupo Compras ya se filtra por su propio módulo,
       * el atajo pide las dos cosas: entrar a Compras y poder abrir la OS.
       */
      {
        label: "Órdenes de servicio",
        href: "/mantenimiento/ordenes-servicio",
        modulo: "mantenimiento",
        seccion: "ordenes-servicio",
      },
      { label: "Aprobaciones", href: "/compras/aprobaciones", modulo: "compras", soloAprobadorDeAlgo: true, sinSeccion: true },
      { label: "Para aprobar", href: "/compras/para-aprobar", modulo: "compras", soloAprobadorCompras: true, sinSeccion: true },
      /*
       * Lo que Mantenimiento preguntó por un repuesto, y dónde se contesta.
       *
       * Al lado de las otras dos bandejas de trabajo, que es lo que es. **No lleva
       * ningún `solo…`**, y no es un olvido: contestar pide acceso a Compras y nada
       * más —lo dice `puedeResponderConsulta`—, a propósito, para que una licencia
       * del encargado no deje las preguntas sin contestar. `compras_consultados`
       * decide a quién se le **avisa**, no quién puede entrar; gatear el ítem por
       * esa lista escondería la pantalla justo al que la tiene que cubrir.
       *
       * Y va en el menú aunque el push lleve derecho acá: una pantalla a la que sólo
       * se llega desde una notificación es una pantalla que no existe el día que la
       * notificación no sale —fuera de 7:00 a 21:00 no sale—.
       */
      { label: "Consultas de repuestos", href: "/compras/consultas", modulo: "compras", seccion: "consultas" },
      /*
       * Acá empieza lo que se consulta, después de las bandejas de trabajo.
       * Comparativas es la primera de las tres porque es la que se abre para
       * decidir algo —qué salió este repuesto la vez pasada— y no para
       * mantener un dato.
       */
      { label: "Comparativas", href: "/compras/comparativas", modulo: "compras", seccion: "comparativas" },
      { label: "Proveedores", href: "/compras/proveedores", modulo: "compras", seccion: "proveedores" },
      { label: "Ubicaciones", href: "/compras/ubicaciones", modulo: "compras", seccion: "ubicaciones" },
      /*
       * Último de los que se consultan y pegado a Configuración: es lo que se
       * mira una vez por mes, no algo del día a día. Se llama igual y tiene la
       * misma forma de URL que los de Cantera, Taller Vial y Trituración, que
       * ya estaban.
       *
       * Va acá y no sólo como tarjeta del tablero porque el menú es por donde
       * se entra a todo lo demás: tenerlo en una sola de las dos puntas lo dejó
       * invisible para quien navega por la barra, que es casi todo el mundo.
       */
      { label: "Informe mensual", href: "/compras/informes", modulo: "compras", seccion: "informes" },
      { label: "Configuración", href: "/compras/configuracion", modulo: "compras", soloAdmin: true, sinSeccion: true },
    ],
  },
  {
    label: "Inventario",
    href: "/inventario",
    modulo: "inventario",
    // El stock primero: es la pantalla que se abre en el celular parado en el
    // pañol, y la que reemplaza abrir el Sheets para ver si hay algo. La raíz
    // del módulo (`href` de arriba) es el dashboard — no está en esta lista a
    // propósito, mismo caso que Cantera: así clickear el nombre del módulo en
    // la barra lateral entra directo, en vez de sólo desplegar.
    children: [
      { label: "Tablero", href: "/inventario", modulo: "inventario" },
      { label: "Stock", href: "/inventario/stock", modulo: "inventario", seccion: "stock" },
      // Después del stock y no al final: es la lista corta que sale del stock
      // —los que faltan **y** se usan— y quien entra a mirar si hay algo es el
      // mismo que después pide. No lleva `soloAdmin`: pedir un material lo puede
      // hacer cualquier usuario activo, que es como lo dejó la 018 a propósito,
      // y quien nota que algo se acabó es el que está parado en el pañol.
      { label: "Para reponer", href: "/inventario/reponer", modulo: "inventario", sinSeccion: true },
      { label: "Cargar movimiento", href: "/inventario/movimientos/nuevo", modulo: "inventario", sinSeccion: true },
      { label: "Movimientos", href: "/inventario/movimientos", modulo: "inventario", sinSeccion: true },
      { label: "Artículos", href: "/inventario/articulos", modulo: "inventario", soloAdmin: true, sinSeccion: true },
      // La lista del pañol no es soloAdmin: quien nota que falta un nombre es
      // quien está cargando el movimiento, y hacerlo esperar termina en que lo
      // carga con otro nombre parecido.
      { label: "La lista del pañol", href: "/inventario/lista", modulo: "inventario", sinSeccion: true },
      { label: "Reservas de Taller Vial", href: "/inventario/reservas-taller-vial", modulo: "inventario", sinSeccion: true },
    ],
  },
  {
    label: "Producción",
    href: "/produccion",
    modulo: "produccion",
    // El día primero: es la pantalla que se abre para cargar el parte del
    // turno que acaba de terminar, que es el 95% de lo que se hace acá. La
    // raíz del módulo es el dashboard, fuera de esta lista — mismo caso que
    // Cantera e Inventario.
    children: [
      { label: "Tablero", href: "/produccion", modulo: "produccion" },
      { label: "El día", href: "/produccion/dia", modulo: "produccion", seccion: "dia" },
      { label: "Resúmenes", href: "/produccion/resumenes", modulo: "produccion", seccion: "resumenes" },
      // Lo que midió el PC Robot en los molinos: no es el parte de fábrica de las
      // dos de arriba (aquel cuenta producto terminado, éste lo que se muele).
      { label: "Molinos", href: "/produccion/molinos", modulo: "produccion", seccion: "molinos" },
      { label: "Molinos del mes", href: "/produccion/molinos/mes", modulo: "produccion", seccion: "molinos-mes" },
      { label: "Paradas sin explicar", href: "/produccion/molinos/sin-explicar", modulo: "produccion", seccion: "sin-explicar" },
      { label: "Renglones del parte", href: "/produccion/productos", modulo: "produccion", soloAdmin: true, sinSeccion: true },
    ],
  },
  {
    label: "Calidad",
    href: "/calidad",
    modulo: "calidad",
    // Las dos planillas del sector, y **van para lados distintos**. En envases
    // manda la planilla —el stock es una fórmula que vive allá y el SdG la
    // lee—; en carbonilla la planilla se va, porque las entradas salen de Odoo
    // y de la balanza y acá manda el sistema.
    //
    // Por eso van como subgrupos y no como hijos planos: con catorce el menú
    // deja de leerse, y dos mitades que funcionan al revés puestas una al lado
    // de la otra invitan a suponer que funcionan igual.
    //
    // La raíz del módulo es el tablero y queda fuera de esta lista — mismo caso
    // que Cantera y Facturación. Antes la raíz era directamente el stock de
    // carbonilla, así que quien entraba por el menú caía en uno de los tres
    // frentes y los otros dos sólo existían si se desplegaba el submenú.
    //
    // Ver docs/CALIDAD.md, docs/CALIDAD-ENVASES.md y docs/CALIDAD-ENSAYOS.md.
    children: [
      { label: "Tablero", href: "/calidad", modulo: "calidad", sinSeccion: true },
      {
        label: "Carbonilla",
        href: "/calidad/carbonilla",
        modulo: "calidad",
        // El stock primero: es la pantalla que se abre a la tarde para cargar
        // el consumo del día, que es lo que se hace 224 de 256 días. El libro
        // entero y los catálogos se miran después, no durante.
        children: [
          { label: "El stock", href: "/calidad/carbonilla", modulo: "calidad", seccion: "carbonilla" },
          { label: "Movimientos", href: "/calidad/movimientos", modulo: "calidad", seccion: "carbonilla-movimientos" },
          // Desde el 13/10/2026 Odoo no mueve el stock: controla. Ésta es la
          // única pantalla que dice que un camión entró sin orden de compra.
          { label: "Conciliación", href: "/calidad/conciliacion", modulo: "calidad", seccion: "conciliacion" },
          { label: "Carbonilleros", href: "/calidad/carbonilleros", modulo: "calidad", soloAdmin: true, sinSeccion: true },
          { label: "Productos", href: "/calidad/productos", modulo: "calidad", soloAdmin: true, sinSeccion: true },
        ],
      },
      {
        label: "Envases",
        href: "/calidad/envases",
        modulo: "calidad",
        children: [
          { label: "Stock", href: "/calidad/envases", modulo: "calidad", seccion: "envases" },
          { label: "Movimientos", href: "/calidad/envases/movimientos", modulo: "calidad", seccion: "envases-movimientos" },
          { label: "Por período", href: "/calidad/envases/periodo", modulo: "calidad", seccion: "envases-periodo" },
          { label: "Proveedores", href: "/calidad/envases/proveedores", modulo: "calidad", seccion: "envases-proveedores" },
        ],
      },
      {
        label: "Ensayos",
        href: "/calidad/ensayos",
        modulo: "calidad",
        // El tercer frente. Las muestras no tienen planilla —ahí el SdG es el
        // único lugar—, pero «Alimentación F1 y F2» **sí escribe una**: la que
        // lee gerencia, que el sistema redibuja entera y nunca vuelve a leer
        // para cargar (manda el sistema, como Producción). Conviene saberlo antes
        // de tocar una ruta: no es el único frente sin planilla, y los otros dos
        // espejan a Sheets para lados contrarios.
        //
        // Las muestras primero: es la pantalla que se abre para ver si algo se
        // fue de límite. Los productos y los límites son configuración y se
        // miran una vez cada tanto, no durante.
        //
        // Ver docs/CALIDAD-ENSAYOS.md.
        children: [
          { label: "Las muestras", href: "/calidad/ensayos", modulo: "calidad", seccion: "ensayos" },
          { label: "Cargar muestra", href: "/calidad/ensayos/nueva", modulo: "calidad", sinSeccion: true },
          { label: "Alimentación F1 y F2", href: "/calidad/ensayos/alimentacion", modulo: "calidad", seccion: "alimentacion" },
          { label: "Indicadores", href: "/calidad/ensayos/indicadores", modulo: "calidad", seccion: "indicadores" },
          { label: "Curva granulométrica", href: "/calidad/ensayos/curva", modulo: "calidad", seccion: "curva" },
          { label: "Reporte del día", href: "/calidad/ensayos/reporte", modulo: "calidad", seccion: "reporte" },
          { label: "Productos", href: "/calidad/ensayos/productos", modulo: "calidad", soloAdmin: true, sinSeccion: true },
          { label: "Límites", href: "/calidad/ensayos/limites", modulo: "calidad", soloAdmin: true, sinSeccion: true },
        ],
      },
      // Las no conformidades son las dos puntas de lo mismo: la interna, que
      // es una muestra que superó un límite y se registra sola al cargarla, y
      // la queja de un cliente, que la carga una persona. No cuelga de Ensayos
      // porque la mitad externa no sale del laboratorio: la puede anotar quien
      // atiende al cliente, y por eso su carga pide acceso a Calidad y no
      // edición. Ver docs/CALIDAD-NO-CONFORMIDADES.md.
      { label: "No conformidades", href: "/calidad/no-conformidades", modulo: "calidad", sinSeccion: true },
      // Lo de antes del SdG: los tres años que vivían en el Excel del
      // laboratorio. De sólo lectura, y la búsqueda encuentra también lo que
      // Ensayos carga hoy — quien atiende un reclamo no tiene por qué saber de
      // qué año es el dato antes de buscarlo. Ver docs/CALIDAD-HISTORICO.md.
      { label: "Histórico", href: "/calidad/historico", modulo: "calidad", seccion: "historico" },
    ],
  },
  {
    label: "Despacho",
    href: "/despacho",
    modulo: "despacho",
    // Los movimientos del día primero, y por lejos: es la pantalla que queda
    // abierta todo el día en la PC de la balanza y donde se cargan los cuatro
    // horarios de cada camión. El histórico se mira después, no durante. La
    // raíz del módulo es el dashboard, fuera de esta lista — mismo caso que
    // Cantera.
    children: [
      { label: "Tablero", href: "/despacho", modulo: "despacho", sinSeccion: true },
      { label: "Movimientos diarios", href: "/despacho/movimientos", modulo: "despacho", seccion: "movimientos" },
      { label: "Órdenes de carga", href: "/despacho/ordenes", modulo: "despacho", seccion: "ordenes" },
      { label: "Recepción de material", href: "/despacho/recepciones", modulo: "despacho", seccion: "recepciones" },
      { label: "Productos", href: "/despacho/productos", modulo: "despacho", soloAdmin: true, sinSeccion: true },
    ],
  },
  {
    label: "Facturación",
    href: "/facturacion",
    modulo: "facturacion",
    // El buzón primero, y por ahora es casi todo: es la pantalla donde se sube
    // la factura que acaba de llegar por mail, en papel o por WhatsApp. Lo que
    // queda por vincular se mira después, no durante. La raíz del módulo es
    // el dashboard, fuera de esta lista — mismo caso que Cantera.
    children: [
      { label: "Tablero", href: "/facturacion", modulo: "facturacion" },
      { label: "El buzón", href: "/facturacion/buzon", modulo: "facturacion" },
      { label: "Sin vincular", href: "/facturacion/buzon?estado=recibida", modulo: "facturacion" },
    ],
  },
  {
    label: "Cantera",
    href: "/cantera",
    modulo: "cantera",
    children: [
      { label: "Tablero", href: "/cantera", modulo: "cantera", sinSeccion: true },
      { label: "Registros", href: "/cantera/registros", modulo: "cantera", seccion: "registros" },
      { label: "Acarreo", href: "/cantera/acarreo", modulo: "cantera", seccion: "acarreo" },
      { label: "Destape", href: "/cantera/destape", modulo: "cantera", seccion: "destape" },
      { label: "Cubicación", href: "/cantera/cubicacion", modulo: "cantera", seccion: "cubicacion" },
      { label: "Informe mensual", href: "/cantera/informes", modulo: "cantera", seccion: "informes" },
      { label: "Canteras", href: "/cantera/yacimientos", modulo: "cantera", soloAdmin: true, sinSeccion: true },
      { label: "Insumos", href: "/cantera/insumos", modulo: "cantera", soloAdmin: true, sinSeccion: true },
      { label: "Fleteros", href: "/cantera/fleteros", modulo: "cantera", soloAdmin: true, sinSeccion: true },
      { label: "Tarifas de acarreo", href: "/cantera/tarifas-acarreo", modulo: "cantera", soloAdmin: true, sinSeccion: true },
    ],
  },
  {
    label: "Taller Vial",
    href: "/taller-vial",
    modulo: "taller_vial",
    children: [
      { label: "Tablero", href: "/taller-vial", modulo: "taller_vial", sinSeccion: true },
      { label: "Cargas", href: "/taller-vial/cargas", modulo: "taller_vial", seccion: "cargas" },
      { label: "Estados", href: "/taller-vial/estados", modulo: "taller_vial", seccion: "estados" },
      { label: "Services", href: "/taller-vial/services", modulo: "taller_vial", seccion: "services" },
      { label: "Reparaciones", href: "/taller-vial/reparaciones", modulo: "taller_vial", seccion: "reparaciones" },
      { label: "Partes diarios", href: "/taller-vial/partes", modulo: "taller_vial", seccion: "partes" },
      { label: "Informe mensual", href: "/taller-vial/informes", modulo: "taller_vial", seccion: "informes" },
    ],
  },
  {
    label: "Trituración",
    href: "/trituracion",
    modulo: "trituracion",
    children: [
      { label: "Tablero", href: "/trituracion", modulo: "trituracion", sinSeccion: true },
      { label: "Partes", href: "/trituracion/partes", modulo: "trituracion", seccion: "partes" },
      { label: "Informe mensual", href: "/trituracion/informes", modulo: "trituracion", seccion: "informes" },
      { label: "Plantas", href: "/trituracion/plantas", modulo: "trituracion", soloAdmin: true, sinSeccion: true },
    ],
  },
  {
    label: "Seguridad e Higiene",
    href: "/seguridad-higiene",
    modulo: "seguridad_higiene",
    // La raíz del módulo es un tablero con una tarjeta por frente, y hoy hay
    // uno solo; queda fuera de esta lista — mismo caso que Calidad y Cantera.
    // Cuando llegue el segundo frente (accidentes, capacitaciones…) se agrega
    // acá junto con su tarjeta, sin mudar el primero.
    children: [
      { label: "Tablero", href: "/seguridad-higiene", modulo: "seguridad_higiene" },
      { label: "Condiciones inseguras", href: "/seguridad-higiene/condiciones", modulo: "seguridad_higiene" },
    ],
  },
  {
    label: "Ventas",
    href: "/ventas",
    modulo: "ventas",
    // La raíz es un tablero con una tarjeta por frente, y hoy hay uno solo: el
    // CRM. Queda fuera de esta lista como en Calidad y Seguridad e Higiene.
    //
    // **Seguimiento va primero y antes que Clientes**, al revés de lo que
    // parece: es la pantalla que se abre a la mañana para ver qué hay que hacer
    // hoy, y la lista de clientes se busca durante, no al entrar. Un CRM cuya
    // puerta es el padrón de clientes se convierte en una agenda de teléfonos.
    children: [
      { label: "Tablero", href: "/ventas", modulo: "ventas", sinSeccion: true },
      { label: "Seguimiento", href: "/ventas/crm/seguimiento", modulo: "ventas", seccion: "seguimiento" },
      { label: "Clientes", href: "/ventas/crm/clientes", modulo: "ventas", seccion: "clientes" },
      { label: "Oportunidades", href: "/ventas/crm/oportunidades", modulo: "ventas", seccion: "oportunidades" },
    ],
  },
  // Sin `modulo`: cualquier usuario del SdG puede pedir un material y seguir
  // sus propios pedidos, aunque no trabaje en Compras. Pedir no compromete
  // nada; aprobar y comprar sí, y eso queda dentro del módulo.
  { label: "Mis pedidos", href: "/mis-pedidos" },
  // Sin `modulo`, por lo mismo: quien ve una máquina rota trabaja en Producción,
  // en Cantera o en el laboratorio y no tiene Mantenimiento. Contar que algo anda
  // mal no compromete nada; decidir qué se hace con eso —generar la OT,
  // desestimarlo— sí, y eso queda adentro del módulo.
  { label: "Mis avisos", href: "/mis-avisos" },
  // Sin `modulo`, por lo mismo: a alguien lo mencionan en una condición insegura
  // o en un requerimiento sin tener ese módulo, y la bandeja no puede depender
  // de uno. **No se llama «Avisos»** por la razón de «Disponibilidad» (abajo):
  // esa palabra ya tiene dos significados.
  { label: "Mis menciones", href: "/mis-menciones" },
  // Sin `modulo`, por lo mismo: quién no viene y qué día lo necesita saber quien
  // arma un turno o pide un camión, tenga o no RRHH. El motivo no sale en
  // ninguna de las dos pestañas; qué se ve del ausentismo lo decide la ruta.
  //
  // **Se llama «Disponibilidad» y nunca «Avisos»**: esa palabra ya está
  // ocupada dos veces —los avisos de Mantenimiento y la campana de
  // notificaciones— y un tercer significado es el tipo de confusión que ya
  // costó caro acá.
  { label: "Disponibilidad", href: "/disponibilidad" },
  // Sin `modulo`, pero no por el motivo de los de arriba: acá la llave no es
  // «ninguno» sino **dos**. Entra cualquier nivel de `rrhh` **o** de
  // `produccion`, con el módulo entero —la regla vive en `lib/rrhh/turnosDeLaSemana/permisos.ts`— y
  // un ítem sólo sabe nombrar un módulo. Con `modulo: "rrhh"` quedarían afuera
  // del menú las cinco personas de Producción que el permiso habilita, que son
  // justo las que pidieron la pantalla; con `modulo: "produccion"`, la oficina
  // de RR.HH.
  //
  // El costo, dicho: **lo ve todo el mundo**, y a quien no tenga ninguno de los
  // dos la página lo manda al inicio (`redirect("/")` en
  // `app/(app)/turnos-semanales/page.tsx`). Se eligió eso antes que no
  // mostrárselo a quien sí puede entrar. Si algún día molesta, lo que falta es
  // un `modulos?: Modulo[]` —«alguno de éstos»— en `NavItem` y su línea en
  // `puedeVerItem`; no se hizo ahora porque este es el único ítem que lo
  // necesita.
  { label: "Turnos de la semana", href: "/turnos-semanales" },
  // Los usuarios y las empresas son de todo el SdG, no de un módulo: se
  // administran acá y no repetidos dentro de cada uno. Estaban colgados de RRHH
  // y de Mantenimiento, que es donde alguien los fue necesitando primero.
  {
    label: "Administración",
    href: "/administracion",
    soloAdminGlobal: true,
    children: [
      { label: "Tablero", href: "/administracion", soloAdminGlobal: true },
      { label: "Usuarios", href: "/administracion/usuarios", soloAdminGlobal: true },
      { label: "Empresas", href: "/administracion/empresas", soloAdminGlobal: true },
    ],
  },
];

export interface ContextoNav {
  modulos: Set<Modulo>;
  adminModulos: Set<Modulo>;
  esAdminGlobal: boolean;
  esAprobadorCompras: boolean;
  /** Está en `os_aprobadores`: puede aprobar o denegar una orden de servicio. */
  esAprobadorOS: boolean;
  /**
   * Módulos donde la lectura está limitada a algunas secciones (ver
   * `seccionesLimitadas()`). Sin entrada, el módulo se ve entero.
   */
  secciones?: Partial<Record<Modulo, string[]>>;
}

/**
 * Si un ítem se ve o no.
 *
 * Vive acá y no en el Sidebar porque el test lo estaba reimplementando: dos
 * copias de una regla de permisos es una copia de más, y la que se testea no era
 * la que corre.
 *
 * El módulo se comprueba primero: quien no tiene Compras no ve "Para aprobar"
 * aunque esté en la lista.
 */
export function puedeVerItem(item: NavItem, ctx: ContextoNav): boolean {
  if (item.modulo && !ctx.modulos.has(item.modulo)) return false;
  // Un permiso de lectura limitado a secciones: la hoja pasa sólo si su sección
  // está en la lista. Un grupo pasa si le queda algún hijo visible, para que no
  // aparezca vacío.
  const limitadas = item.modulo ? ctx.secciones?.[item.modulo] : undefined;
  if (limitadas) {
    if (item.children) return item.children.some((c) => puedeVerItem(c, ctx));
    if (!item.seccion || !limitadas.includes(item.seccion)) return false;
  }
  if (item.soloAdminGlobal) return ctx.esAdminGlobal;
  if (item.soloAprobadorDeAlgo) return ctx.esAprobadorCompras || ctx.esAprobadorOS;
  if (item.soloAprobadorCompras) return ctx.esAprobadorCompras;
  if (item.soloAdmin) return item.modulo ? ctx.adminModulos.has(item.modulo) : ctx.esAdminGlobal;
  return true;
}

/**
 * Si una ruta cae **dentro** de un sector: su propia página o cualquiera
 * debajo. Es lo que decide qué grupo del menú lateral se despliega solo.
 *
 * Mira el prefijo y no la igualdad porque las dos formas de entrar a un módulo
 * la necesitan, y con igualdad las dos dejaban el menú cerrado: la tarjeta del
 * Inicio lleva a la raíz (`/compras`), que no es el href de ningún hijo —los
 * trece grupos tienen esa forma—, y una página de detalle como
 * `/cantera/voladuras/ABC` no figura en el menú.
 *
 * La barra del final no es de adorno, y tiene dos trabajos. Sin ella
 * `/remises` daría verdadero para `/remisesX`; hoy ningún módulo es prefijo de
 * otro, pero eso es una propiedad de la lista de hoy y no una garantía. Y hace
 * que la raíz `/` del Inicio no contenga a todo el sistema, que es lo que
 * pasaría con un `startsWith` pelado.
 *
 * El query no cuenta: `/rrhh/ausencias?tab=licencias` y
 * `/rrhh/ausencias?tab=injustificadas` están las dos dentro de RRHH.
 */
export function estaDentroDe(href: string, pathname: string): boolean {
  const raiz = href.split("?")[0];
  return pathname === raiz || pathname.startsWith(`${raiz}/`);
}
