param([switch]$VerifyOnly,[switch]$RunBrowser)
$ErrorActionPreference='Stop'
$name='nguoitrunggian-obs-'+[guid]::NewGuid().ToString('N')
$pw=[guid]::NewGuid().ToString('N')
$admin=[guid]::NewGuid().ToString('N')
$started=$false
Push-Location $PSScriptRoot
try {
    node -e "require('pg'); if(Number(process.versions.node.split('.')[0])<20)process.exit(1)"
    if($LASTEXITCODE -ne 0){throw 'Requires Node 20+ and installed apps/api dependencies.'}
    docker run --rm -d --name $name -p '127.0.0.1::5432' -e "POSTGRES_PASSWORD=$admin" postgres:18
    if($LASTEXITCODE -ne 0){throw 'Cannot start disposable PostgreSQL.'}
    $started=$true
    $ready=$false
    for($i=0;$i -lt 60;$i++){
        docker exec $name pg_isready -h 127.0.0.1 -U postgres -q
        if($LASTEXITCODE -eq 0){$ready=$true;break}
        Start-Sleep -Seconds 1
    }
    if(!$ready){throw 'PostgreSQL timeout'}
    $binding=docker port $name 5432/tcp
    if($LASTEXITCODE -ne 0 -or "$binding" -notmatch '^127\.0\.0\.1:([0-9]+)$'){throw 'Unexpected test port'}
    $portNumber=$Matches[1]
    "CREATE ROLE observer_demo LOGIN PASSWORD '$pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;" | docker exec -i $name psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
    if($LASTEXITCODE -ne 0){throw 'Cannot set up demo role'}
    $flags=@()
    if($VerifyOnly){$flags+='--verify-only'}
    if($RunBrowser){$flags+='--browser'}
    $pw | node ./run.cjs $portNumber @flags
    if($LASTEXITCODE -ne 0){throw 'Observer process stopped with an error.'}
} finally {
    if($started){docker stop $name}
    Pop-Location
}
