@echo off
REM Produktfoto-Studio Launcher (Windows)
REM Doppelklick startet einen lokalen Server und oeffnet den Browser.

cd /d "%~dp0"
set PORT=8765

where python >nul 2>nul
if %errorlevel% equ 0 (
  set PY=python
  goto :run
)
where py >nul 2>nul
if %errorlevel% equ 0 (
  set PY=py
  goto :run
)

echo.
echo   Python ist nicht installiert.
echo   Lade es von https://www.python.org/downloads/
echo   und aktiviere im Setup "Add Python to PATH".
echo.
pause
exit /b 1

:run
echo.
echo   Produktfoto-Studio laeuft auf:
echo   http://localhost:%PORT%/index.html
echo.
echo   Dieses Fenster offen lassen, solange du das Studio nutzt.
echo   Zum Beenden: dieses Fenster schliessen oder Ctrl+C druecken.
echo.

start "" "http://localhost:%PORT%/index.html"

%PY% -m http.server %PORT%
