@echo off
rem Double-click to open Told in Photos: starts a local-only server, then opens the browser. Needs Node.js.
cd /d "%~dp0"
start "" cmd /c "timeout /t 1 >nul & start http://127.0.0.1:8640/"
node serve.cjs 8640
