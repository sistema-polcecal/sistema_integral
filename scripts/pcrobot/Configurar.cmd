@echo off
REM Abre la ventana del configurador. Doble clic y nada mas.
REM
REM Tres cosas que resuelve y que no son obvias:
REM
REM   -ExecutionPolicy Bypass   en una PC sin tocar, Windows se niega a correr
REM                             un .ps1 que vino de otro lado. El Bypass vale
REM                             solo para este proceso: no cambia nada de la
REM                             maquina.
REM   -STA                      WinForms necesita el modelo de hilos STA. Sin
REM                             esto los dialogos se portan raro.
REM   start + exit              sin esto queda una consola negra ABIERTA
REM                             detras de la ventana todo el tiempo que la app
REM                             este corriendo, porque el .cmd no termina
REM                             hasta que powershell termina. Con `start` la
REM                             ventana se independiza y el .cmd se va: queda
REM                             un parpadeo de consola y nada mas.
REM
REM La contra de ocultar la consola, dicha: si Configurador.ps1 reventara al
REM arrancar, el error se iria con ella. Por eso se comprueba antes que el
REM archivo exista, que es la unica forma de romperse que tiene un paquete mal
REM descomprimido; para cualquier otra cosa esta el modo sin ventana, que
REM imprime todo:
REM
REM   powershell -NoProfile -ExecutionPolicy Bypass -File Configurador.ps1 -Diagnostico

cd /d "%~dp0"

if not exist "%~dp0Configurador.ps1" (
  echo.
  echo No esta Configurador.ps1 en esta carpeta.
  echo Descomprimi el paquete COMPLETO, no solo este archivo.
  echo.
  pause
  exit /b 1
)

start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "%~dp0Configurador.ps1"
exit /b 0
