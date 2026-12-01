@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo [1/5] Проверка PostgreSQL 16...
"C:\PostgreSQL\16\bin\pg_isready.exe" -h 127.0.0.1 -p 5432 >nul 2>&1
if errorlevel 1 (
  echo Запускаю PostgreSQL 16...
  start "" /B "C:\PostgreSQL\16\bin\postgres.exe" -D "C:\PostgreSQL\16\data"
  timeout /t 3 /nobreak >nul
)

echo [2/5] Проверка сервера Greyhawk (порт 3001, единый вход для сайта и API)...
netstat -ano | findstr ":3001 " | findstr "LISTENING" >nul 2>&1
if errorlevel 1 (
  set NODE_ENV=production
  set SERVE_WEB=true
  start "Greyhawk API+Web" /MIN cmd /c "node apps\api\dist\server.js"
  echo [3/5] Ожидание готовности сервера...
  timeout /t 2 /nobreak >nul
) else (
  echo [3/5] Сервер уже запущен на порту 3001.
)

echo [4/5] Запуск фонового анти-засыпания (пинг каждые 25 мин)...
start "" /B powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0keepalive-tunnel.ps1"

echo [5/5] Подключение постоянного HTTPS-туннеля (tunnl.gg)...
echo Постоянная ссылка: https://wild-river-4a122acf.tunnl.gg
echo Пароль мастера: qwerty
echo Туннель сам не засыпает и автоматически переподключается при обрыве или раз в 24 часа.
echo (Не закрывайте это окно, пока работает сайт.)
echo.
:tunnel_loop
ssh -T -o ConnectTimeout=10 -o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes -R 80:127.0.0.1:3001 stable@proxy.tunnl.gg
echo.
echo [Туннель разорван или сработал суточный лимит. Переподключение через 5 секунд...]
timeout /t 5 /nobreak >nul
goto tunnel_loop
