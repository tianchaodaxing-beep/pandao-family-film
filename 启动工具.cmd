@echo off
rem 双击打开「那时候」：在本机起一个只给自己用的小服务器，再打开浏览器。需要已经装好 Node.js。
cd /d "%~dp0"
start "" cmd /c "timeout /t 1 >nul & start http://127.0.0.1:8640/"
node serve.cjs 8640
