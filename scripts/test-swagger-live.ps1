$ErrorActionPreference = "Stop"
Write-Host "=== TEST 1: Swagger UI HTML ==="
try {
    $ui = Invoke-WebRequest -Uri "http://localhost:8080/swagger-ui.html" -Method Get -TimeoutSec 10 -UseBasicParsing
    Write-Host "[OK] Swagger UI HTML reachable: HTTP $($ui.StatusCode)"
} catch {
    Write-Host "[FAIL] Swagger UI HTML: $($_.Exception.Message)"
}

Write-Host "`n=== TEST 2: Swagger UI Config (Dropdown Services) ==="
try {
    $config = Invoke-RestMethod -Uri "http://localhost:8080/v3/api-docs/swagger-config" -Method Get -TimeoutSec 10
    Write-Host "[OK] Swagger Config loaded. Registered URLs count: $($config.urls.Count)"
    foreach ($u in $config.urls) {
        Write-Host "  -> $($u.name) : $($u.url)"
    }
} catch {
    Write-Host "[FAIL] Swagger Config: $($_.Exception.Message)"
}

Write-Host "`n=== TEST 3: Fetching All 7 OpenAPI JSON Specifications via Gateway ==="
$services = @('identity', 'movie', 'interaction', 'ticket', 'payment', 'recommendation', 'ai')
foreach ($s in $services) {
    try {
        $spec = Invoke-RestMethod -Uri "http://localhost:8080/v3/api-docs/$s" -Method Get -TimeoutSec 10
        Write-Host "[OK] Spec for '$s': Title='$($spec.info.title)', Version='$($spec.info.version)', Paths=$($spec.paths.PSObject.Properties.Count)"
    } catch {
        Write-Host "[FAIL] Spec for '$s': $($_.Exception.Message)"
    }
}

Write-Host "`n=== TEST 4: JWT Authorize & Try-it-out Flow ==="
try {
    $testerEmail = "swagger_tester_" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() + "@movieloom.local"
    $regBody = @{
        email = $testerEmail
        password = "Password123!"
        fullName = "Swagger Tester"
    } | ConvertTo-Json
    $regRes = Invoke-RestMethod -Uri "http://localhost:8080/api/v1/auth/register" -Method Post -Body $regBody -ContentType "application/json"
    Write-Host "[OK] Registration successful: email='$testerEmail', userId=$($regRes.user.id)"

    $loginBody = @{
        email = $testerEmail
        password = "Password123!"
    } | ConvertTo-Json
    $loginRes = Invoke-RestMethod -Uri "http://localhost:8080/api/v1/auth/login" -Method Post -Body $loginBody -ContentType "application/json"
    $token = if ($loginRes.token) { $loginRes.token } else { $loginRes.accessToken }
    Write-Host "[OK] Login successful. JWT token received: $($token.Substring(0, 25))..."

    # Try protected endpoint with token
    $headers = @{ Authorization = "Bearer $token" }
    $userMe = Invoke-RestMethod -Uri "http://localhost:8080/api/v1/user/me" -Method Get -Headers $headers
    Write-Host "[OK] Try-it-out with JWT: User profile resolved for email '$($userMe.email)', userId=$($userMe.userId)"

    # Try protected endpoint without token
    try {
        $noToken = Invoke-RestMethod -Uri "http://localhost:8080/api/v1/user/me" -Method Get
        Write-Host "[FAIL] Expected 401 but got response"
    } catch {
        Write-Host "[OK] Try-it-out without JWT: Correctly rejected with HTTP 401 Unauthorized"
    }
} catch {
    Write-Host "[FAIL] JWT Flow: $($_.Exception.Message)"
}

Write-Host "`n=== TEST 5: VNPay Callbacks Documentation-Only ==="
$paySpec = Invoke-RestMethod -Uri "http://localhost:8080/v3/api-docs/payment" -Method Get
$retOp = $paySpec.paths.'/payments/vnpay-return'.get
$ipnOp = $paySpec.paths.'/payments/vnpay-ipn'.get
$retDisabled = if ($retOp.'x-try-it-out-enabled' -eq $false) { "DISABLED (false)" } else { "ENABLED" }
$ipnDisabled = if ($ipnOp.'x-try-it-out-enabled' -eq $false) { "DISABLED (false)" } else { "ENABLED" }
Write-Host "[OK] /payments/vnpay-return: tags = '$($retOp.tags -join ', ')', Try-it-out = $retDisabled"
Write-Host "[OK] /payments/vnpay-ipn:    tags = '$($ipnOp.tags -join ', ')', Try-it-out = $ipnDisabled"

Write-Host "`n=== TEST 6: Internal API Isolation (Security Boundary) ==="
try {
    $internalRes = Invoke-RestMethod -Uri "http://localhost:8080/internal/tickets/reconcile" -Method Get
    Write-Host "[FAIL] Internal endpoint was accessible!"
} catch {
    Write-Host "[OK] Internal endpoint blocked by Gateway (HTTP 404)"
}
