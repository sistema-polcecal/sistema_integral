@echo off
REM Abre la ventana del configurador.
REM
REM Existe para que sea un doble clic y nada mas. Las dos cosas que resuelve y
REM que no son obvias:
REM
REM   -ExecutionPolicy Bypass   en una PC sin tocar, Windows se niega a correr
REM                             un .ps1 bajado de otro lado. El Bypass vale
REM                             solo para este proceso: no cambia nada de la
REM                             maquina.
REM   -STA                      WinForms necesita el modelo de hilos STA. Sin
REM                             esto la ventana puede abrirse y portarse raro
REM                             con los dialogos de archivo.
REM
REM Y el `cd /d "%~dp0"` hace que funcione desde cualquier carpeta: todo lo
REM demas se resuelve contra el lugar de este archivo.

cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0Configurador.ps1"
if errorlevel 1 (
  echo.
  echo La ventana se cerro con un error. Si no llego a abrirse, proba:
  echo   powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Configurador.ps1" -Diagnostico
  echo.
  pause
)
