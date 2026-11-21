$services = @('identity', 'movie', 'interaction', 'ticket', 'payment', 'recommendation', 'ai')
foreach ($s in $services) {
    try {
        $spec = Invoke-RestMethod -Uri "http://localhost:8080/v3/api-docs/$s" -Method Get -TimeoutSec 10
        Write-Host "`n=== SERVICE: $s ==="
        foreach ($p in $spec.paths.PSObject.Properties) {
            $pathName = $p.Name
            foreach ($m in $p.Value.PSObject.Properties) {
                $method = $m.Name.ToUpper()
                if ($method -in @('GET','POST','PUT','DELETE','PATCH')) {
                    $summary = $m.Value.summary
                    $desc = $m.Value.description
                    Write-Host "  [$method] $pathName"
                    Write-Host "      summary: $summary"
                    Write-Host "      desc   : $desc"
                }
            }
        }
    } catch {
        Write-Host "[FAIL] Spec $s : $($_.Exception.Message)"
    }
}
