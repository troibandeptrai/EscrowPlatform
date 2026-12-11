[CmdletBinding()]
param(
    [string]$ApiBaseUrl = "http://127.0.0.1:4000/api/v1"
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

function Assert-Test {
    param(
        [bool]$Condition,
        [string]$Name
    )

    if (-not $Condition) {
        throw "FAIL: $Name"
    }

    Write-Host "PASS: $Name" -ForegroundColor Green
}

function New-TestIdentity {
    param([string]$Label)

    $Session = New-Object Microsoft.PowerShell.Commands.WebRequestSession

    $Identity = Invoke-RestMethod `
        -Uri "$ApiBaseUrl/identity" `
        -Method Post `
        -WebSession $Session `
        -TimeoutSec 15

    if ([string]::IsNullOrWhiteSpace([string]$Identity.principalId)) {
        throw "Identity creation failed for $Label."
    }

    $CurrentIdentity = Invoke-RestMethod `
        -Uri "$ApiBaseUrl/identity" `
        -Method Get `
        -WebSession $Session `
        -TimeoutSec 15

    if ([string]$CurrentIdentity.principalId -ne [string]$Identity.principalId) {
        throw "Original session authentication failed for $Label."
    }

    $Cookies = @($Session.Cookies.GetCookies([Uri]$ApiBaseUrl))
    $SessionCookies = @(
        $Cookies | Where-Object {
            $_.Name -in @("escrow_session", "__Host-escrow_session")
        }
    )

    if ($SessionCookies.Count -ne 1) {
        throw "Expected exactly one API session cookie for $Label."
    }

    $SessionCookie = $SessionCookies[0]

    $CookieData = @(
        [pscustomobject]@{
            Name = [string]$SessionCookie.Name
            Value = [string]$SessionCookie.Value
            Secure = [bool]$SessionCookie.Secure
            HttpOnly = [bool]$SessionCookie.HttpOnly
        }
    )

    $CookieDataJson = ConvertTo-Json -InputObject $CookieData -Compress

    return [pscustomobject]@{
        Label = $Label
        PrincipalId = [string]$Identity.principalId
        Session = $Session
        CookieDataJson = [string]$CookieDataJson
    }
}

function Get-ExpectedStatus {
    param([scriptblock]$Request)

    try {
        & $Request | Out-Null
        return 0
    }
    catch {
        $Response = $_.Exception.Response

        if ($null -ne $Response -and $null -ne $Response.StatusCode) {
            return [int]$Response.StatusCode
        }

        throw
    }
}

# This worktree test must only target a local API.
$ApiUri = [Uri]$ApiBaseUrl

if (
    $ApiUri.Scheme -ne "http" -or
    $ApiUri.Host -notin @("127.0.0.1", "localhost", "::1")
) {
    throw "Only a local HTTP API endpoint is permitted."
}

if ($env:NODE_ENV -eq "production") {
    throw "Concurrent test is forbidden in production."
}

Write-Host "`n===== 1. API HEALTH =====" -ForegroundColor Cyan

$Health = Invoke-RestMethod `
    -Uri "$ApiBaseUrl/health" `
    -Method Get `
    -TimeoutSec 5

Assert-Test ($Health.status -eq "ok") "Local API is healthy"

Write-Host "`n===== 2. CREATE THREE INDEPENDENT IDENTITIES =====" -ForegroundColor Cyan

$Creator = New-TestIdentity -Label "Creator"
$ClaimantA = New-TestIdentity -Label "Claimant A"
$ClaimantB = New-TestIdentity -Label "Claimant B"

Assert-Test (
    $Creator.PrincipalId -ne $ClaimantA.PrincipalId -and
    $Creator.PrincipalId -ne $ClaimantB.PrincipalId -and
    $ClaimantA.PrincipalId -ne $ClaimantB.PrincipalId
) "All three principals are independent"

Write-Host "`n===== 3. CREATOR CREATES A ROOM =====" -ForegroundColor Cyan

$CreatorAccount = "123456789012"
$CreatorHolder = "NGUYEN VAN SELLER TEST"

$CreateBody = @{
    role = "SELLER"
    amount = 125000
    title = "FE4A concurrent claim test"
    description = "Synthetic local concurrency test."
    deliveryConditions = "Test-only conditions."
    deliveryPeriodHours = 48
    inspectionPeriodHours = 24
    additionalTerms = ""
    displayName = "FE4A Race Creator"
    phoneNumber = "0901234567"
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = "TEST-BANK-01"
        bankName = "Test Bank Sandbox"
        accountNumber = $CreatorAccount
        accountHolderName = $CreatorHolder
    }
} | ConvertTo-Json -Depth 8 -Compress

$Created = Invoke-RestMethod `
    -Uri "$ApiBaseUrl/rooms" `
    -Method Post `
    -ContentType "application/json" `
    -Body $CreateBody `
    -WebSession $Creator.Session `
    -TimeoutSec 20

Assert-Test (
    -not [string]::IsNullOrWhiteSpace([string]$Created.roomId)
) "Creator creates room"

Assert-Test (
    [string]$Created.roomCode -match "^LP-[A-Za-z0-9]{5}$"
) "Server issues valid Room Code"

$RoomId = [string]$Created.roomId
$RawRoomId = $RoomId -replace "^room_", ""

if ($RawRoomId -notmatch "^[0-9a-fA-F-]{36}$") {
    throw "Unexpected public Room ID format."
}

Write-Host "Room ID: $RoomId"
Write-Host "Room Code: $($Created.roomCode)"

# Both claimants use the same synthetic Buyer data so the existing
# strict database crypto helper can validate whichever claimant wins.
$BuyerDestination = @{
    bankCode = "TEST-BANK-02"
    bankName = "Second Test Bank"
    accountNumber = "987654321098"
    accountHolderName = "TRAN THI BUYER TEST"
}

$ClaimBodyA = @{
    roomCode = [string]$Created.roomCode
    displayName = "FE4A Concurrent Claimant A"
    phoneNumber = "0912345001"
    phoneShareConsent = $false
    termsAccepted = $true
    bankDestination = $BuyerDestination
} | ConvertTo-Json -Depth 8 -Compress

$ClaimBodyB = @{
    roomCode = [string]$Created.roomCode
    displayName = "FE4A Concurrent Claimant B"
    phoneNumber = "0912345002"
    phoneShareConsent = $false
    termsAccepted = $true
    bankDestination = $BuyerDestination
} | ConvertTo-Json -Depth 8 -Compress

Write-Host "`n===== 4. PREPARE CONCURRENT CLAIM REQUESTS =====" -ForegroundColor Cyan

$GateDirectory = Join-Path $env:TEMP (
    "FE4A-Claim-Race-" + [guid]::NewGuid().ToString("N")
)

New-Item -ItemType Directory -Path $GateDirectory | Out-Null

$ReadyA = Join-Path $GateDirectory "claim-a-ready"
$ReadyB = Join-Path $GateDirectory "claim-b-ready"
$ReleaseGate = Join-Path $GateDirectory "release"

$ClaimJob = {
    param(
        [string]$ApiBaseUrl,
        [string]$CookieDataJson,
        [string]$ExpectedPrincipalId,
        [string]$Body,
        [string]$ReadyPath,
        [string]$GatePath,
        [string]$Label
    )

    $WorkerSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $RequestUri = [Uri]$ApiBaseUrl
    $CookieItems = @($CookieDataJson | ConvertFrom-Json)

    if ($CookieItems.Count -ne 1) {
        throw "Worker received an invalid session cookie payload."
    }

    foreach ($CookieItem in $CookieItems) {
        $Cookie = New-Object System.Net.Cookie(
            [string]$CookieItem.Name,
            [string]$CookieItem.Value,
            "/",
            $RequestUri.Host
        )

        $Cookie.HttpOnly = [bool]$CookieItem.HttpOnly
        $Cookie.Secure = [bool]$CookieItem.Secure

        $WorkerSession.Cookies.Add($RequestUri, $Cookie)
    }

    # Verify the restored cookie belongs to the intended principal.
    $WorkerIdentity = Invoke-RestMethod `
        -Uri "$ApiBaseUrl/identity" `
        -Method Get `
        -WebSession $WorkerSession `
        -TimeoutSec 10

    $AuthenticatedPrincipalId = [string]$WorkerIdentity.principalId

    if ($AuthenticatedPrincipalId -ne $ExpectedPrincipalId) {
        throw "Worker session principal mismatch."
    }

    [System.IO.File]::WriteAllText($ReadyPath, "READY")

    $Deadline = [DateTime]::UtcNow.AddSeconds(30)

    while (-not (Test-Path -LiteralPath $GatePath)) {
        if ([DateTime]::UtcNow -gt $Deadline) {
            throw "Concurrency gate timed out for $Label."
        }

        Start-Sleep -Milliseconds 20
    }

    $StatusCode = 0
    $ResponseBody = ""
    $ErrorMessage = ""

    try {
        $Response = Invoke-WebRequest `
            -Uri "$ApiBaseUrl/rooms/claim" `
            -Method Post `
            -ContentType "application/json" `
            -WebSession $WorkerSession `
            -Body $Body `
            -UseBasicParsing `
            -TimeoutSec 30

        $StatusCode = [int]$Response.StatusCode
        $ResponseBody = [string]$Response.Content
    }
    catch {
        $ErrorMessage = $_.Exception.Message
        $WebResponse = $_.Exception.Response

        if ($null -ne $WebResponse) {
            try {
                $StatusCode = [int]$WebResponse.StatusCode
            }
            catch {
                $StatusCode = 0
            }

            try {
                $Stream = $WebResponse.GetResponseStream()

                if ($null -ne $Stream) {
                    $Reader = New-Object System.IO.StreamReader($Stream)

                    try {
                        $ResponseBody = $Reader.ReadToEnd()
                    }
                    finally {
                        $Reader.Dispose()
                    }
                }
            }
            catch {
                # Status code remains the primary result.
            }
        }
    }

    [pscustomobject]@{
        Label = $Label
        AuthenticatedPrincipalId = $AuthenticatedPrincipalId
        StatusCode = $StatusCode
        ResponseBody = $ResponseBody
        ErrorMessage = $ErrorMessage
    }
}

$JobA = $null
$JobB = $null

try {
    $JobA = Start-Job `
        -Name "FE4A-Claim-A" `
        -ScriptBlock $ClaimJob `
        -ArgumentList @(
            $ApiBaseUrl,
            $ClaimantA.CookieDataJson,
            $ClaimantA.PrincipalId,
            $ClaimBodyA,
            $ReadyA,
            $ReleaseGate,
            "Claimant A"
        )

    $JobB = Start-Job `
        -Name "FE4A-Claim-B" `
        -ScriptBlock $ClaimJob `
        -ArgumentList @(
            $ApiBaseUrl,
            $ClaimantB.CookieDataJson,
            $ClaimantB.PrincipalId,
            $ClaimBodyB,
            $ReadyB,
            $ReleaseGate,
            "Claimant B"
        )

    $ReadyDeadline = [DateTime]::UtcNow.AddSeconds(30)

    while (
        -not (Test-Path -LiteralPath $ReadyA) -or
        -not (Test-Path -LiteralPath $ReadyB)
    ) {
        if ([DateTime]::UtcNow -gt $ReadyDeadline) {
            throw "Claim workers failed to reach the concurrency barrier."
        }

        if ($JobA.State -in @("Failed", "Stopped")) {
            Receive-Job -Job $JobA
            throw "Claim worker A failed before release."
        }

        if ($JobB.State -in @("Failed", "Stopped")) {
            Receive-Job -Job $JobB
            throw "Claim worker B failed before release."
        }

        Start-Sleep -Milliseconds 50
    }

    Assert-Test (
        (Test-Path -LiteralPath $ReadyA) -and
        (Test-Path -LiteralPath $ReadyB)
    ) "Both claim workers are waiting at the barrier"

    # Release both workers together.
    [System.IO.File]::WriteAllText($ReleaseGate, "GO")

    Write-Host "Both claim requests released." -ForegroundColor Yellow

    $null = Wait-Job -Job @($JobA, $JobB) -Timeout 45

    if ($JobA.State -ne "Completed" -or $JobB.State -ne "Completed") {
        throw "Concurrent claim requests did not both finish within 45 seconds."
    }

    $ResultA = Receive-Job -Job $JobA -ErrorAction Stop
    $ResultB = Receive-Job -Job $JobB -ErrorAction Stop

    Assert-Test (
        $ResultA.AuthenticatedPrincipalId -eq $ClaimantA.PrincipalId -and
        $ResultB.AuthenticatedPrincipalId -eq $ClaimantB.PrincipalId
    ) "Both worker sessions authenticate as their original principals"

    Write-Host "`n===== 5. CONCURRENT CLAIM RESULTS =====" -ForegroundColor Cyan

    Write-Host "Claimant A HTTP: $($ResultA.StatusCode)"
    Write-Host "Claimant B HTTP: $($ResultB.StatusCode)"

    $Winners = @(
        @($ResultA, $ResultB) |
        Where-Object { $_.StatusCode -eq 201 }
    )

    $Losers = @(
        @($ResultA, $ResultB) |
        Where-Object { $_.StatusCode -eq 404 }
    )

    Assert-Test ($Winners.Count -eq 1) "Exactly one concurrent claim receives HTTP 201"
    Assert-Test ($Losers.Count -eq 1) "Exactly one competing claim receives HTTP 404"

    $Winner = $Winners[0]
    $Loser = $Losers[0]

    $Unexpected = @(
        @($ResultA, $ResultB) |
        Where-Object {
            $_.StatusCode -ne 201 -and $_.StatusCode -ne 404
        }
    )

    Assert-Test ($Unexpected.Count -eq 0) "No unexpected HTTP result occurred"

    $WinnerIdentity = $ClaimantA
    $LoserIdentity = $ClaimantB

    if ($Winner.Label -eq "Claimant B") {
        $WinnerIdentity = $ClaimantB
        $LoserIdentity = $ClaimantA
    }

    $WinnerClaim = $Winner.ResponseBody | ConvertFrom-Json

    Assert-Test (
        [string]$WinnerClaim.roomId -eq $RoomId
    ) "Winning claim references the original room"

    Assert-Test (
        [string]$WinnerClaim.role -eq "BUYER"
    ) "Winning claimant receives server-derived BUYER role"

    Write-Host "`n===== 6. WINNER AND LOSER ACCESS CHECKS =====" -ForegroundColor Cyan

    $WinnerDestination = Invoke-RestMethod `
        -Uri "$ApiBaseUrl/rooms/$RoomId/bank-destination" `
        -Method Get `
        -WebSession $WinnerIdentity.Session `
        -TimeoutSec 15

    Assert-Test (
        $WinnerDestination.role -eq "BUYER"
    ) "Winning claimant can access its own bank destination"

    $WinnerJson = $WinnerDestination | ConvertTo-Json -Depth 8 -Compress

    Assert-Test (
        -not $WinnerJson.Contains("987654321098") -and
        -not $WinnerJson.Contains("TRAN THI BUYER TEST")
    ) "Winner response does not expose raw bank details"

    $LoserDestinationStatus = Get-ExpectedStatus {
        Invoke-RestMethod `
            -Uri "$ApiBaseUrl/rooms/$RoomId/bank-destination" `
            -Method Get `
            -WebSession $LoserIdentity.Session `
            -TimeoutSec 15
    }

    Assert-Test (
        $LoserDestinationStatus -eq 404
    ) "Losing claimant cannot access the room bank destination"

    $LoserRoomStatus = Get-ExpectedStatus {
        Invoke-RestMethod `
            -Uri "$ApiBaseUrl/rooms/$RoomId" `
            -Method Get `
            -WebSession $LoserIdentity.Session `
            -TimeoutSec 15
    }

    Assert-Test (
        $LoserRoomStatus -eq 404
    ) "Losing claimant cannot read the room"

    Write-Host "`n===== 7. DATABASE ATOMICITY CHECK =====" -ForegroundColor Cyan

    $UuidPattern = "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"

    foreach ($Id in @(
        $WinnerIdentity.PrincipalId,
        $LoserIdentity.PrincipalId
    )) {
        if ($Id -notmatch $UuidPattern) {
            throw "Unexpected principal ID format."
        }
    }

    $Sql = @"
SELECT concat(
    (SELECT count(*) FROM room_participants
     WHERE room_id = '$RawRoomId'::uuid AND is_active = true),
    '|',
    (SELECT count(*) FROM participant_bank_destinations
     WHERE room_id = '$RawRoomId'::uuid),
    '|',
    (SELECT count(*) FROM room_participants
     WHERE room_id = '$RawRoomId'::uuid
       AND principal_id = '$($WinnerIdentity.PrincipalId)'::uuid),
    '|',
    (SELECT count(*) FROM room_participants
     WHERE room_id = '$RawRoomId'::uuid
       AND principal_id = '$($LoserIdentity.PrincipalId)'::uuid),
    '|',
    (SELECT count(*) FROM participant_bank_destinations d
     INNER JOIN room_participants p
       ON p.id = d.participant_id AND p.room_id = d.room_id
     WHERE d.room_id = '$RawRoomId'::uuid
       AND p.principal_id = '$($LoserIdentity.PrincipalId)'::uuid)
);
"@

    $DbOutput = @(
        & docker exec escrow-platform-postgres psql `
            --username escrow `
            --dbname escrow_platform `
            --tuples-only `
            --no-align `
            --set ON_ERROR_STOP=1 `
            --command $Sql 2>&1
    )

    $DbExitCode = $LASTEXITCODE

    if ($DbExitCode -ne 0) {
        $DbOutput | ForEach-Object { Write-Host $_ }
        throw "Database atomicity query failed."
    }

    $DbSummary = ($DbOutput -join "`n").Trim()

    Write-Host "ACTIVE_MEMBERS|BANK_DESTINATIONS|WINNER_MEMBERSHIP|LOSER_MEMBERSHIP|LOSER_DESTINATIONS"
    Write-Host $DbSummary

    Assert-Test (
        $DbSummary -eq "2|2|1|0|0"
    ) "Database contains exactly two active members and two destinations; loser has no records"

    Write-Host "`n===== 8. AES-256-GCM VERIFICATION =====" -ForegroundColor Cyan

    $PreviousFlag = $env:ALLOW_FE4A_TEST_DB_READS
    $env:ALLOW_FE4A_TEST_DB_READS = "true"

    try {
        $CryptoOutput = @(
            & pnpm --filter @escrow/api exec tsx `
                scripts/fe4a-bank-destination-test-db.ts `
                inspect $RawRoomId 2>&1
        )

        $CryptoExitCode = $LASTEXITCODE

        $CryptoOutput | ForEach-Object { Write-Host $_ }

        if ($CryptoExitCode -ne 0) {
            throw "Crypto verification failed."
        }
    }
    finally {
        if ($null -eq $PreviousFlag) {
            Remove-Item Env:ALLOW_FE4A_TEST_DB_READS -ErrorAction SilentlyContinue
        }
        else {
            $env:ALLOW_FE4A_TEST_DB_READS = $PreviousFlag
        }
    }

    Write-Host "`nFE-4A CONCURRENT CLAIM: PASS" -ForegroundColor Green
    Write-Host "Room ID: $RoomId"
    Write-Host "Room Code: $($Created.roomCode)"
    Write-Host "Winner: $($Winner.Label)"
    Write-Host "Loser: $($Loser.Label)"
    Write-Host "One membership and one bank destination were committed for the winner only."
}
finally {
    foreach ($Job in @($JobA, $JobB)) {
        if ($null -ne $Job) {
            if ($Job.State -in @("Running", "NotStarted")) {
                Stop-Job -Job $Job -ErrorAction SilentlyContinue
            }

            Remove-Job -Job $Job -Force -ErrorAction SilentlyContinue
        }
    }

    Remove-Item -LiteralPath $GateDirectory -Recurse -Force -ErrorAction SilentlyContinue
}