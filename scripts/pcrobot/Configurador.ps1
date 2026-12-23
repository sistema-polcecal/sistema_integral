# Ventana para configurar y mirar la subida de zips del PC Robot.
#
# ───────────────────────────────────────────────────────────────────────────
# POR QUE EXISTE, Y POR QUE NO REEMPLAZA AL INSTALADOR
#
# `instalar.ps1` siempre anduvo. Lo que no habia era forma de MIRAR: en la PC
# de planta estuvo semanas corriendo una copia vieja del subidor y nadie podia
# saberlo sin abrir los archivos. El 17/12/2026 se midio contra Drive y esa
# maquina venia subiendo los cuatro origenes todos los dias desde el 22:00,
# pero sin la balanza y sin el guardia de fechas — y la unica prueba de la
# version fue un archivo llamado `Porteria 1971-10-26.zip` que aparecio en
# Drive.
#
# Asi que esto NO reimplementa la instalacion: el boton "Instalar o
# actualizar" llama a `instalar.ps1`, que sigue siendo el unico lugar donde
# se decide como se instala. Lo que agrega esta ventana es lo que faltaba:
# decir en una pantalla que version hay puesta, si la credencial sirve, si se
# ven las carpetas, y cuando corrio la tarea y como le fue.
#
# ───────────────────────────────────────────────────────────────────────────
# DOS COSAS QUE HAY QUE SABER SI SE TOCA
#
# - **Todo lo que necesita la red lo hace node, no PowerShell.** Firmar un
#   JWT RS256 con la clave de la cuenta de servicio desde Windows PowerShell
#   5.1 es pelearse con PEM sin `ImportFromPem`. El subidor ya autentica y lo
#   dice en su primera linea, asi que el boton "Probar sin subir" alcanza
#   para comprobar la credencial: si esa linea sale, la credencial sirve.
# - **La version instalada se detecta por archivo y no por un numero.** No hay
#   version escrita en ningun lado y poner una obligaria a acordarse de
#   subirla. `fusionar.mjs` llego el 25/11/2026 y `fechas.mjs` el 02/12/2026,
#   asi que que existan es la respuesta, y es una que no se puede olvidar de
#   actualizar.
#
# ───────────────────────────────────────────────────────────────────────────
# ESTE ARCHIVO SE GUARDA CON BOM, Y NO ES UN DESCUIDO
#
# Windows PowerShell 5.1 —el que viene con Windows— lee un .ps1 sin BOM como
# ANSI, no como UTF-8. Un guion largo `—` es E2 80 94 en UTF-8 y leido asi se
# convierte en `â€”`, donde el 0x94 es `”`: una comilla tipografica, que
# PowerShell acepta como cierre de cadena. O sea que un guion largo adentro de
# un string CORTA el string y el archivo deja de parsear, con un error que
# señala otra linea. Paso al escribir esto.
#
# `instalar.ps1` no tiene BOM y anda porque sus acentos (`ó` = C3 B3 = `Ã³`)
# no decodifican a ninguna comilla. Es suerte, no diseño. Si alguien guarda
# este archivo sin BOM, vuelve a romperse.
#
# Uso:
#   Configurar.cmd                       la ventana (doble clic)
#   powershell -File Configurador.ps1 -Diagnostico    el mismo informe, en texto
#
# `-Diagnostico` existe para poder probar esto sin abrir la ventana, y para
# una maquina donde no haya escritorio.

param(
  [switch]$Diagnostico,
  [string]$Servidor = "server",
  [string]$Hora = "22:00"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$Aca = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
$NOMBRE_TAREA = "SdG - Subir zips del PC Robot"
$RutaConfig = Join-Path $Aca "subir-zips.config.json"
$RutaInstalador = Join-Path $Aca "instalar.ps1"

# Los seis origenes y sus opciones. Es la MISMA lista que instalar.ps1, y esta
# repetida a proposito: aca solo se usa para mostrar y comparar, no para
# escribir la configuracion. El dia que haya que agregar uno, se agrega en los
# dos y el diagnostico avisa si no coinciden.
$ORIGENES = @(
  @{ nombre = "Filler 1";        sub = "Filler1";         lee = $true  },
  @{ nombre = "Filler 2";        sub = "Filler2";         lee = $true  },
  @{ nombre = "Planta 02";       sub = "Planta 02";       lee = $false },
  @{ nombre = "Hornos";          sub = "Hornos";          lee = $false },
  @{ nombre = "Porteria";        sub = "Porteria";        lee = $false },
  @{ nombre = "Pesadas Balanza"; sub = "Pesadas Balanza"; lee = $false }
)

# ── El diagnostico, que es el corazon de todo esto ─────────────────────────
# Devuelve una lista de renglones { estado; texto }. `estado` es OK, MAL o
# NOTA, y es lo unico que la ventana usa para pintar: asi la logica se puede
# correr y leer sin ventana ninguna.

function Nuevo-Renglon($estado, $texto) {
  return [pscustomobject]@{ Estado = $estado; Texto = $texto }
}

# De que carpeta corre la instalacion DE VERDAD, segun la tarea programada.
#
# Esta es la pregunta que no se podia contestar desde la ventana, y el
# 22/12/2026 costo una vuelta entera: el informe decia "no hay
# subir-zips.config.json" mirando SU carpeta, mientras la instalacion que
# viene subiendo todos los dias vivia en otra. Las dos cosas eran ciertas al
# mismo tiempo y juntas no se entendian.
#
# La tarea es la respuesta autoritativa porque es lo que de verdad corre a
# las 22:00: su XML trae la ruta del .mjs y del .json que usa. Se lee de ahi
# y no de una suposicion sobre donde "deberia" estar.
function Get-CarpetaDeLaTarea {
  try {
    $crudo = & schtasks /query /tn $NOMBRE_TAREA /xml ONE 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $crudo) { return $null }
    $x = [xml]($crudo -join "`n")
    $ex = $x.Task.Actions.Exec
    if ($ex.WorkingDirectory) { return $ex.WorkingDirectory.TrimEnd('\') }
    # Sin WorkingDirectory, la carpeta sale del primer argumento, que es el
    # .mjs: `"C:\...\subir-zips.mjs" "C:\...\subir-zips.config.json"`.
    if ($ex.Arguments -match '"([^"]+\.mjs)"') { return (Split-Path $Matches[1] -Parent).TrimEnd('\') }
    return $null
  } catch { return $null }
}
$CarpetaDeLaTarea = $null   # se completa al empezar el diagnostico

function Read-JsonSinBom($ruta) {
  # El BOM se saca siempre: la credencial es justo el archivo que alguien
  # copia a mano a una maquina nueva y abre con el Bloc de notas, que se lo
  # agrega al guardar. Mismo motivo que en subir-zips.mjs.
  $texto = [System.IO.File]::ReadAllText($ruta)
  return ($texto -replace "^\uFEFF", "") | ConvertFrom-Json
}

function Get-DiagnosticoNode {
  $r = @()
  # Lo mismo que en Get-DiagnosticoTarea: un nativo que escriba en stderr no
  # puede tumbar el informe. Local a la funcion, se restaura al salir.
  $ErrorActionPreference = "Continue"
  $node = Get-Command node -ErrorAction SilentlyContinue
  if ($node) {
    # Mismo motivo que en Get-DiagnosticoTarea: nada de `2>&1` sobre un nativo.
    $v = (& node --version) 2>$null
    $r += Nuevo-Renglon "OK" "Node $v en $($node.Source)"
  } else {
    $r += Nuevo-Renglon "MAL" "No hay Node instalado. Sin Node no corre nada: instalarlo de nodejs.org (LTS)."
  }
  return $r
}

function Get-DiagnosticoVersion {
  # Que version del subidor hay en esta carpeta. Por archivo y no por numero:
  # ver el encabezado.
  $r = @()
  $piezas = @(
    @{ archivo = "subir-zips.mjs"; desde = "siempre";     que = "el subidor" },
    @{ archivo = "fusionar.mjs";   desde = "25/11/2026";  que = "la union de los CSV de la balanza" },
    @{ archivo = "fechas.mjs";     desde = "02/12/2026";  que = "el guardia de fechas imposibles" },
    @{ archivo = "historial.mjs";  desde = "—";           que = "el informe de que llego a Drive" }
  )
  $faltan = @()
  foreach ($p in $piezas) {
    if (Test-Path -LiteralPath (Join-Path $Aca $p.archivo)) {
      $r += Nuevo-Renglon "OK" ("{0,-16} esta — {1}" -f $p.archivo, $p.que)
    } else {
      $r += Nuevo-Renglon "MAL" ("{0,-16} FALTA — {1} (es del {2})" -f $p.archivo, $p.que, $p.desde)
      $faltan += $p.archivo
    }
  }
  if ($faltan.Count -gt 0) {
    $r += Nuevo-Renglon "MAL" "Esta carpeta tiene una version vieja. Descomprimi el paquete nuevo encima y volve a Instalar o actualizar."
  }
  return $r
}

function Get-DiagnosticoConfig {
  $r = @()
  if (-not (Test-Path -LiteralPath $RutaConfig)) {
    $r += Nuevo-Renglon "MAL" "No hay subir-zips.config.json en esta carpeta ($Aca)."
    if ($script:CarpetaDeLaTarea -and $script:CarpetaDeLaTarea -ne $Aca.TrimEnd('\')) {
      # Las dos cosas son ciertas a la vez y por separado no se entienden:
      # aca no hay configuracion Y hay una instalacion andando en otro lado.
      $r += Nuevo-Renglon "MAL" "Pero la tarea programada corre desde OTRA carpeta: $($script:CarpetaDeLaTarea)"
      $r += Nuevo-Renglon "NOTA" "O sea que descomprimiste el paquete aca y la instalacion de verdad esta alla."
      $r += Nuevo-Renglon "NOTA" "Dos salidas: copiar estos archivos a esa carpeta y abrir la ventana desde ahi,"
      $r += Nuevo-Renglon "NOTA" "o apretar Instalar o actualizar aca, que deja todo en esta carpeta y repunta la tarea."
    } else {
      $r += Nuevo-Renglon "NOTA" "Nunca se instalo aca, o se borro. Apreta Instalar o actualizar."
    }
    return $r
  }
  try { $c = Read-JsonSinBom $RutaConfig }
  catch { $r += Nuevo-Renglon "MAL" "subir-zips.config.json no se puede leer: $($_.Exception.Message)"; return $r }

  if ($c.credencial -and (Test-Path -LiteralPath $c.credencial)) {
    try {
      $cta = Read-JsonSinBom $c.credencial
      $r += Nuevo-Renglon "OK" "Credencial: $($cta.client_email)"
    } catch {
      $r += Nuevo-Renglon "MAL" "La credencial esta pero no es un JSON valido. Si la abriste con el Bloc de notas, puede haberse guardado como .json.txt o con BOM."
    }
  } else {
    $r += Nuevo-Renglon "MAL" "Falta el JSON de la cuenta de servicio en config\cuenta-de-servicio.json"
  }

  $r += Nuevo-Renglon "NOTA" "Carpeta de Drive: $($c.carpetaDrive)"
  $enConfig = @()
  foreach ($o in $c.origenes) {
    $extras = @()
    if ($o.carpetaEntera) { $extras += "carpetaEntera" }
    if ($o.fusionar)      { $extras += "fusionar" }
    if ($o.ignorar)       { $extras += "ignorar" }
    $cola = ""
    if ($extras.Count -gt 0) { $cola = "  (" + ($extras -join ", ") + ")" }
    $r += Nuevo-Renglon "OK" ("origen  {0,-16}{1}" -f $o.nombre, $cola)
    $enConfig += $o.nombre
  }

  # La trampa que esto existe para atrapar: la balanza configurada SIN
  # fusionar sube la ventana corrida del equipo y el guardia de encogimiento
  # la frena para siempre. Es lo que paso del 19 al 25/11/2026.
  $bal = $c.origenes | Where-Object { $_.nombre -eq "Pesadas Balanza" }
  if ($bal -and -not $bal.fusionar) {
    $r += Nuevo-Renglon "MAL" "Pesadas Balanza esta sin 'fusionar': sus CSV no acumulan, asi que sin eso no se suben nunca. Volve a Instalar o actualizar."
  }
  foreach ($o in $ORIGENES) {
    if ($enConfig -notcontains $o.nombre) {
      $estado = "NOTA"
      if ($o.lee) { $estado = "MAL" }
      $r += Nuevo-Renglon $estado "$($o.nombre) no esta en la configuracion (no se sube)."
    }
  }
  return $r
}

function Get-DiagnosticoCarpetas {
  $r = @()
  $vistas = 0
  foreach ($o in $ORIGENES) {
    $ruta = "\\$Servidor\EXTERIOR\$($o.sub)"
    if (-not (Test-Path -LiteralPath $ruta)) {
      $estado = "NOTA"
      if ($o.lee) { $estado = "MAL" }
      $r += Nuevo-Renglon $estado ("{0,-16} no se ve  {1}" -f $o.nombre, $ruta)
      continue
    }
    $hay = @(Get-ChildItem -LiteralPath $ruta -File -ErrorAction SilentlyContinue)
    $ult = $hay | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    $cuando = "vacia"
    if ($ult) { $cuando = $ult.LastWriteTime.ToString("yyyy-MM-dd HH:mm") }
    $r += Nuevo-Renglon "OK" ("{0,-16} {1,5} archivos, el ultimo {2}" -f $o.nombre, $hay.Count, $cuando)
    $vistas++
  }
  # Que no se vea NINGUNA es un diagnostico distinto de que falte una, y es el
  # caso mas comun: la maquina no esta en la red de la planta. Decirlo evita
  # salir a buscar un permiso o un nombre de carpeta que estan bien.
  if ($vistas -eq 0) {
    $ping = Test-Connection -ComputerName $Servidor -Count 1 -Quiet -ErrorAction SilentlyContinue
    if ($ping) {
      $r += Nuevo-Renglon "MAL" "No se ve ninguna carpeta pero $Servidor si responde: es un tema de permisos o cambiaron los nombres."
    } else {
      $r += Nuevo-Renglon "MAL" "No se ve ninguna carpeta y $Servidor no responde: esta PC no esta en la red de la planta. No es la configuracion."
    }
  }
  return $r
}

function Get-DiagnosticoTarea {
  $r = @()
  # Esta asignacion es la que hace que la funcion pueda contestar "no hay
  # tarea" en vez de matar el informe entero.
  #
  # Con $ErrorActionPreference = "Stop" —que vale para todo este archivo— que
  # un ejecutable nativo escriba en stderr levanta un NativeCommandError
  # TERMINANTE, y `2>$null` no lo evita: probado el 22/12/2026, sigue
  # saltando. Y schtasks escribe en stderr justo en el caso que esta funcion
  # existe para contar: que la tarea no este. O sea que en una PC sin
  # instalar —el estado normal la primera vez que alguien abre la ventana—
  # el informe moria antes de llegar a decirlo. El `if` de abajo estaba
  # escrito desde el primer dia y nunca se habia ejecutado ni una vez; lo
  # ejercito borrar la tarea de la notebook.
  #
  # Asignar la preferencia DENTRO de la funcion crea una copia de alcance
  # local, asi que se restaura sola al salir y el resto del archivo sigue en
  # "Stop". No hace falta guardarla ni devolverla.
  $ErrorActionPreference = "Continue"
  $q = $null
  try { $q = & schtasks /query /tn $NOMBRE_TAREA /fo LIST /v 2>$null } catch { $q = $null }
  if (-not $q -or $LASTEXITCODE -ne 0) {
    $r += Nuevo-Renglon "MAL" "La tarea programada no existe. Nada va a subir solo: apreta Instalar o actualizar."
    return $r
  }
  # schtasks escribe con la codepage de la consola, asi que los nombres de
  # campo cambian con el idioma de Windows. Se buscan los dos.
  function Campo($q, $es, $en) {
    $l = $q | Where-Object { $_ -match "^\s*($es|$en)\s*:" } | Select-Object -First 1
    if (-not $l) { return $null }
    return ($l -split ":", 2)[1].Trim()
  }
  $prox  = Campo $q "Hora pr.xima ejecuci.n" "Next Run Time"
  $ult   = Campo $q ".ltima hora de ejecuci.n" "Last Run Time"
  $res   = Campo $q ".ltimo resultado" "Last Result"
  $estado= Campo $q "Estado" "Status"

  $r += Nuevo-Renglon "OK" "La tarea existe. Estado: $estado"
  if ($script:CarpetaDeLaTarea) {
    if ($script:CarpetaDeLaTarea -eq $Aca.TrimEnd('\')) {
      $r += Nuevo-Renglon "OK" "Corre desde esta misma carpeta."
    } else {
      $r += Nuevo-Renglon "MAL" "Corre desde OTRA carpeta: $($script:CarpetaDeLaTarea)"
      $r += Nuevo-Renglon "NOTA" "Lo que ves arriba es de ESTA carpeta, no de la que corre todos los dias."
    }
  }
  if ($prox) { $r += Nuevo-Renglon "NOTA" "Proxima corrida:  $prox" }
  if ($ult)  { $r += Nuevo-Renglon "NOTA" "Ultima corrida:   $ult" }
  if ($null -ne $res) {
    if ($res -eq "0") {
      $r += Nuevo-Renglon "OK" "Ultimo resultado: 0 (anduvo)"
    } else {
      $r += Nuevo-Renglon "MAL" "Ultimo resultado: $res — algo fallo. Mira el log con el boton de abajo."
    }
  }
  return $r
}

function Get-DiagnosticoLog {
  $r = @()
  $log = Join-Path $Aca "subir-zips.log"
  if (-not (Test-Path -LiteralPath $log)) {
    $r += Nuevo-Renglon "NOTA" "Todavia no hay log: nunca corrio en esta carpeta."
    return $r
  }
  # `-Encoding utf8` no es opcional: el log lo escribe node en UTF-8 y
  # PowerShell 5.1 lee en la codepage ANSI si no se le dice. Sin esto un
  # "sólo" sale "sÃ³lo" y un mensaje de error en castellano se lee como si
  # el archivo estuviera corrupto, que es un susto encima del susto.
  $lineas = @(Get-Content -LiteralPath $log -Tail 400 -Encoding utf8 -ErrorAction SilentlyContinue)
  # Se mira SOLO la ultima corrida, no las ultimas 400 lineas.
  #
  # Esto costo dos vueltas el 22/12/2026, las dos iguales: el informe mostro
  # en rojo cinco errores de la balanza que ya estaban arreglados, el usuario
  # los leyo como el estado de ahora —con razon, porque decian MAL— y
  # volvimos a diagnosticar un problema resuelto. Ponerles la fecha ayudo y
  # no alcanzo: un renglon rojo se lee como "esto esta mal", y la fecha hay
  # que ir a buscarla.
  #
  # Lo viejo no se tira, se baja de rango: los errores de corridas anteriores
  # se cuentan en una sola linea gris. Cuantos hubo sigue siendo util; cuales
  # fueron, cuando ya no estan pasando, es ruido que tapa lo que importa.
  #
  # Cada corrida empieza con la linea de la cuenta, asi que lo que va despues
  # de la ultima de esas es la corrida mas reciente.
  $iUltima = -1
  for ($i = $lineas.Count - 1; $i -ge 0; $i--) {
    if ($lineas[$i] -match "Cuenta ") { $iUltima = $i; break }
  }
  if ($iUltima -lt 0) {
    $r += Nuevo-Renglon "NOTA" "El log no tiene ninguna corrida completa."
    return $r
  }
  $ultima = $lineas[$iUltima]
  $deLaUltima = @($lineas[$iUltima..($lineas.Count - 1)])
  $erroresAhora = @($deLaUltima | Where-Object { $_ -match "ERROR " })
  $subidasAhora = @($deLaUltima | Where-Object { $_ -match "^\S+ \+ " })
  $erroresAntes = @($lineas[0..$iUltima] | Where-Object { $_ -match "ERROR " })

  $r += Nuevo-Renglon "NOTA" ("Ultima corrida: " + $ultima.Substring(0, [Math]::Min(19, $ultima.Length)).Replace("T", " "))
  if ($erroresAhora.Count -eq 0) {
    $r += Nuevo-Renglon "OK" "Esa corrida: $($subidasAhora.Count) subidas y ningun error."
  } else {
    $r += Nuevo-Renglon "NOTA" "Esa corrida: $($subidasAhora.Count) subidas y $($erroresAhora.Count) errores."
    foreach ($e in ($erroresAhora | Select-Object -First 5)) {
      $texto = if ($e.Length -gt 25) { $e.Substring(25) } else { $e }
      $r += Nuevo-Renglon "MAL" ("  " + $texto)
    }
    if ($erroresAhora.Count -gt 5) {
      $r += Nuevo-Renglon "NOTA" "  (y $($erroresAhora.Count - 5) mas, estan en el log)"
    }
  }
  if ($erroresAntes.Count -gt 0) {
    $r += Nuevo-Renglon "NOTA" "De corridas anteriores hay $($erroresAntes.Count) errores en el log. Ya pasaron: mirar el log si interesa."
  }
  return $r
}

function Get-DiagnosticoCompleto {
  # Se resuelve una sola vez y antes que nada, porque la seccion de la
  # configuracion ya la necesita y corre antes que la de la tarea.
  $script:CarpetaDeLaTarea = Get-CarpetaDeLaTarea
  $todo = @()
  $todo += Nuevo-Renglon "TITULO" "Node"
  $todo += Get-DiagnosticoNode
  $todo += Nuevo-Renglon "TITULO" "Que version hay en esta carpeta"
  $todo += Get-DiagnosticoVersion
  $todo += Nuevo-Renglon "TITULO" "La configuracion"
  $todo += Get-DiagnosticoConfig
  $todo += Nuevo-Renglon "TITULO" "Las carpetas del servidor (\\$Servidor\EXTERIOR)"
  $todo += Get-DiagnosticoCarpetas
  $todo += Nuevo-Renglon "TITULO" "La tarea programada"
  $todo += Get-DiagnosticoTarea
  $todo += Nuevo-Renglon "TITULO" "El log"
  $todo += Get-DiagnosticoLog
  return $todo
}

# ── Sin ventana ────────────────────────────────────────────────────────────
if ($Diagnostico) {
  $mal = 0
  foreach ($r in Get-DiagnosticoCompleto) {
    switch ($r.Estado) {
      "TITULO" { Write-Host ""; Write-Host "== $($r.Texto)" -ForegroundColor Cyan }
      "OK"     { Write-Host "   OK   $($r.Texto)" -ForegroundColor Green }
      "MAL"    { Write-Host "   MAL  $($r.Texto)" -ForegroundColor Red; $mal++ }
      default  { Write-Host "        $($r.Texto)" -ForegroundColor Gray }
    }
  }
  Write-Host ""
  if ($mal -eq 0) { Write-Host "Sin problemas." -ForegroundColor Green } else { Write-Host "$mal cosa(s) para mirar." -ForegroundColor Red }
  exit ([Math]::Min($mal, 1))
}

# ── La ventana ─────────────────────────────────────────────────────────────
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$f = New-Object System.Windows.Forms.Form
$f.Text = "SdG - Subida de zips del PC Robot"
$f.Size = New-Object System.Drawing.Size(900, 680)
$f.StartPosition = "CenterScreen"
$f.MinimumSize = New-Object System.Drawing.Size(760, 520)

$panel = New-Object System.Windows.Forms.Panel
$panel.Dock = "Top"
$panel.Height = 96
$f.Controls.Add($panel)

function Nueva-Etiqueta($texto, $x, $y, $ancho) {
  $l = New-Object System.Windows.Forms.Label
  $l.Text = $texto; $l.Left = $x; $l.Top = $y; $l.Width = $ancho; $l.Height = 20
  $panel.Controls.Add($l); return $l
}
function Nuevo-Campo($valor, $x, $y, $ancho) {
  $t = New-Object System.Windows.Forms.TextBox
  $t.Text = $valor; $t.Left = $x; $t.Top = $y; $t.Width = $ancho
  $panel.Controls.Add($t); return $t
}

Nueva-Etiqueta "Servidor:" 12 14 60 | Out-Null
$cServidor = Nuevo-Campo $Servidor 76 11 140
Nueva-Etiqueta "Hora de la subida:" 232 14 110 | Out-Null
$cHora = Nuevo-Campo $Hora 346 11 60
Nueva-Etiqueta "(la tarea corre todos los dias a esa hora)" 416 14 300 | Out-Null

$botones = @()
function Nuevo-Boton($texto, $x, $ancho, $accion) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = $texto; $b.Left = $x; $b.Top = 46; $b.Width = $ancho; $b.Height = 34
  $b.Add_Click($accion)
  $panel.Controls.Add($b)
  $script:botones += $b
  return $b
}

$salida = New-Object System.Windows.Forms.RichTextBox
$salida.Dock = "Fill"
$salida.ReadOnly = $true
$salida.Font = New-Object System.Drawing.Font("Consolas", 9.5)
$salida.BackColor = [System.Drawing.Color]::White
$salida.WordWrap = $false
# Sin esto, un RichTextBox subraya en azul todo lo que le parece una URL, y
# `\\server\EXTERIOR\Filler1` le parece una. Quedaba medio informe pintado de
# enlace, invitando a hacer clic en algo que no lleva a ningun lado — y
# compitiendo justo con el rojo, que es lo unico que aca tiene que llamar la
# atencion.
$salida.DetectUrls = $false
$f.Controls.Add($salida)
$salida.BringToFront()

$estadoBarra = New-Object System.Windows.Forms.StatusStrip
$etEstado = New-Object System.Windows.Forms.ToolStripStatusLabel
$etEstado.Text = "Listo."
$estadoBarra.Items.Add($etEstado) | Out-Null
$f.Controls.Add($estadoBarra)

function Escribir($texto, $color) {
  $salida.SelectionStart = $salida.TextLength
  $salida.SelectionColor = $color
  $salida.AppendText($texto + "`r`n")
  $salida.SelectionStart = $salida.TextLength
  $salida.ScrollToCaret()
  [System.Windows.Forms.Application]::DoEvents()
}
$GRIS   = [System.Drawing.Color]::FromArgb(90, 90, 90)
$VERDE  = [System.Drawing.Color]::FromArgb(0, 128, 0)
$ROJO   = [System.Drawing.Color]::FromArgb(190, 30, 30)
$AZUL   = [System.Drawing.Color]::FromArgb(0, 70, 160)
$NEGRO  = [System.Drawing.Color]::Black

function Trabajando($si, $que) {
  foreach ($b in $script:botones) { $b.Enabled = -not $si }
  if ($si) { $etEstado.Text = "$que..." } else { $etEstado.Text = "Listo." }
  [System.Windows.Forms.Application]::DoEvents()
}

function Correr-YMostrar($exe, $argumentos, $titulo) {
  # Se lee linea por linea y se pinta mientras corre: una subida de Porteria
  # son 10 MB y sin esto la ventana parece colgada.
  Escribir "" $NEGRO
  Escribir "===== $titulo" $AZUL
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $exe
  $psi.Arguments = $argumentos
  $psi.WorkingDirectory = $Aca
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  $p.Start() | Out-Null
  while (-not $p.StandardOutput.EndOfStream) {
    $linea = $p.StandardOutput.ReadLine()
    $color = $NEGRO
    if ($linea -match "ERROR|ROMPE|MAL ") { $color = $ROJO }
    elseif ($linea -match "^\S+ \+ |OK ") { $color = $VERDE }
    elseif ($linea -match "^\S+ = |AVISO") { $color = $GRIS }
    Escribir $linea $color
  }
  $resto = $p.StandardError.ReadToEnd()
  $p.WaitForExit()
  if ($resto.Trim()) { Escribir $resto.Trim() $ROJO }
  if ($p.ExitCode -ne 0) { Escribir "(termino con codigo $($p.ExitCode))" $ROJO }
  return $p.ExitCode
}

$accionRevisar = {
  Trabajando $true "Revisando"
  $salida.Clear()
  $script:Servidor = $cServidor.Text.Trim()
  $mal = 0
  foreach ($r in Get-DiagnosticoCompleto) {
    switch ($r.Estado) {
      "TITULO" { Escribir "" $NEGRO; Escribir ("== " + $r.Texto) $AZUL }
      "OK"     { Escribir ("   OK   " + $r.Texto) $VERDE }
      "MAL"    { Escribir ("   MAL  " + $r.Texto) $ROJO; $mal++ }
      default  { Escribir ("        " + $r.Texto) $GRIS }
    }
  }
  Escribir "" $NEGRO
  if ($mal -eq 0) { Escribir "Sin problemas." $VERDE } else { Escribir "$mal cosa(s) para mirar, en rojo." $ROJO }
  # El informe se escribe de arriba para abajo y cada renglon arrastra el
  # scroll, asi que al terminar queda mostrando el final. Eso esta bien
  # mientras algo CORRE —se quiere ver la ultima linea— y mal cuando termina:
  # el informe se lee desde arriba, y abrir la ventana para caer en la mitad
  # del log es empezar por el final.
  $salida.SelectionStart = 0
  $salida.ScrollToCaret()
  Trabajando $false ""
}

$accionInstalar = {
  $rta = [System.Windows.Forms.MessageBox]::Show(
    "Esto reescribe subir-zips.config.json y vuelve a crear la tarea programada de las $($cHora.Text).`n`nLos archivos que ya estan en Drive no se tocan.`n`nSeguimos?",
    "Instalar o actualizar", "YesNo", "Question")
  if ($rta -ne "Yes") { return }
  Trabajando $true "Instalando"
  if (-not (Test-Path -LiteralPath $RutaInstalador)) {
    Escribir "No esta instalar.ps1 en esta carpeta. Descomprimi el paquete completo." $ROJO
    Trabajando $false ""
    return
  }
  # `$argumentos` y no `$args`: en PowerShell `$args` es una variable
  # automatica y asignarla adentro de un scriptblock no hace lo que parece.
  $argumentos = "-NoProfile -ExecutionPolicy Bypass -File `"$RutaInstalador`" -SinPausa -Servidor `"$($cServidor.Text.Trim())`" -Hora `"$($cHora.Text.Trim())`""
  Correr-YMostrar "powershell.exe" $argumentos "Instalar o actualizar" | Out-Null
  Trabajando $false ""
  & $accionRevisar
}

$accionSeco = {
  Trabajando $true "Probando"
  Correr-YMostrar "node" "subir-zips.mjs --seco" "Probar sin subir (no toca Drive)" | Out-Null
  Escribir "" $NEGRO
  Escribir "Si arriba dice 'Cuenta ...@...', la credencial sirve y Drive contesta." $GRIS
  Trabajando $false ""
}

$accionSubir = {
  $rta = [System.Windows.Forms.MessageBox]::Show(
    "Esto sube de verdad a Drive lo que falte.`n`nSeguimos?", "Subir ahora", "YesNo", "Warning")
  if ($rta -ne "Yes") { return }
  Trabajando $true "Subiendo"
  Correr-YMostrar "node" "subir-zips.mjs" "Subir ahora" | Out-Null
  Trabajando $false ""
}

$accionDrive = {
  Trabajando $true "Mirando Drive"
  Correr-YMostrar "node" "historial.mjs" "Que llego a Drive" | Out-Null
  Trabajando $false ""
}

$accionLog = {
  $log = Join-Path $Aca "subir-zips.log"
  if (Test-Path -LiteralPath $log) { Start-Process notepad.exe $log }
  else { [System.Windows.Forms.MessageBox]::Show("Todavia no hay log.", "Log", "OK", "Information") | Out-Null }
}

Nuevo-Boton "Revisar todo"        12  130 $accionRevisar  | Out-Null
Nuevo-Boton "Instalar o actualizar" 150 150 $accionInstalar | Out-Null
Nuevo-Boton "Probar sin subir"    308 130 $accionSeco     | Out-Null
Nuevo-Boton "Subir ahora"         446 110 $accionSubir    | Out-Null
Nuevo-Boton "Que llego a Drive"   564 140 $accionDrive    | Out-Null
Nuevo-Boton "Ver el log"          712 100 $accionLog      | Out-Null

$f.Add_Shown({ $f.Activate(); & $accionRevisar })
[System.Windows.Forms.Application]::Run($f)
