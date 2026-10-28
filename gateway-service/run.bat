@echo off
echo [INFO] Loading environment variables from .env...
if exist .env (
    for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
        set "%%A=%%B"
    )
) else (
    echo [WARN] File .env khong ton tai. Vui long tao file .env tu .env.example
)
echo [INFO] Starting gateway-service with JWT_SECRET...
call mvnw.cmd spring-boot:run
