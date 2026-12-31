$ErrorActionPreference='Stop'
$name='nguoitrunggian-observer-'+[guid]::NewGuid().ToString('N')
$created=$false
try {
    $sql="BEGIN;`n"+[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'schema.sql'))+"`n"+[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'verify.sql'))+"`nROLLBACK;"
    docker run --rm -d --network none --name $name -e "POSTGRES_PASSWORD=$([guid]::NewGuid().ToString('N'))" postgres:18
    if ($LASTEXITCODE -ne 0) { throw 'Cannot start disposable Docker instance.' }
    $created=$true
    $ready=$false
    for($i=0;$i -lt 60;$i++){
        docker exec $name pg_isready -h 127.0.0.1 -U postgres -q
        if ($LASTEXITCODE -eq 0) { $ready=$true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'Database did not become ready.' }
    $sql | docker exec -i $name psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres
    if ($LASTEXITCODE -ne 0) { throw 'Observer SQL assertions failed.' }
    Write-Host 'PASS: FE-4E.2 Observer SQL demo. Transaction rolled back.'
} finally {
    if ($created) {
        docker stop $name
        if ($LASTEXITCODE -ne 0) { Write-Warning "Check temporary container $name" }
    }
}
