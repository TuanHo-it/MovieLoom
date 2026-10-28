Write-Host "[INFO] Loading environment variables from .env..."
if (Test-Path ".env") {
    Get-Content ".env" | ForEach-Object {
        if ($_ -match '^\s*([^#=]+)=(.*)$') {
            [System.Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim())
        }
    }
}
Write-Host "[INFO] Starting interaction-service on port 8083..."
.\mvnw.cmd spring-boot:run

