Write-Host "[INFO] Loading environment variables from .env..." -ForegroundColor Cyan
if (Test-Path ".env") {
    Get-Content ".env" | Where-Object { $_ -match '^([^#=]+)=(.*)$' } | ForEach-Object {
        $key = $matches[1].Trim()
        $val = $matches[2].Trim().Trim('"').Trim("'")
        [System.Environment]::SetEnvironmentVariable($key, $val, "Process")
    }
} else {
    Write-Host "[WARN] File .env khong ton tai. Vui long tao file .env tu .env.example" -ForegroundColor Yellow
}

Write-Host "[INFO] Starting gateway-service with JWT_SECRET..." -ForegroundColor Green
.\mvnw.cmd spring-boot:run
