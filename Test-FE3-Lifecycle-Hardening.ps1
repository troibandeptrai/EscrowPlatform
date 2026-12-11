$ErrorActionPreference = 'Stop'
$BaseUrl = 'http://127.0.0.1:4000/api/v1'

function New-TestSession {
    $Session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $Identity = Invoke-RestMethod -Method Post -Uri "$BaseUrl/identity" -WebSession $Session
    if (-not $Identity.principalId) { throw 'Identity creation failed.' }
    return [pscustomobject]@{ Session = $Session; PrincipalId = [string]$Identity.principalId }
}

function Get-ExpectedFailureStatus {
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

function Invoke-LocalDbHelper {
    param([Parameter(Mandatory)][string[]]$Arguments)
    $Previous = $env:ALLOW_TEST_DB_MUTATIONS
    $env:ALLOW_TEST_DB_MUTATIONS = 'true'
    try {
        $Output = & pnpm --filter @escrow/api exec tsx scripts/room-lifecycle-hardening-test-db.ts @Arguments 2>&1
        $ExitCode = $LASTEXITCODE
        if ($ExitCode -ne 0) {
            throw "Local DB test helper failed (exit $ExitCode): $($Output -join ' ')"
        }
        return ($Output -join "`n")
    }
    finally {
        if ($null -eq $Previous) {
            Remove-Item Env:\ALLOW_TEST_DB_MUTATIONS -ErrorAction SilentlyContinue
        }
        else {
            $env:ALLOW_TEST_DB_MUTATIONS = $Previous
        }
    }
}

function New-ClaimedRoom {
    param(
        [Parameter(Mandatory)]$Creator,
        [Parameter(Mandatory)]$Claimant,
        [Parameter(Mandatory)][string]$Title
    )

    $CreateBody = @{
        role = 'SELLER'
        amount = 42000
        title = $Title
        description = 'FE-3 local lifecycle hardening test.'
        deliveryConditions = 'Test fixture only.'
        deliveryPeriodHours = 24
        inspectionPeriodHours = 12
        additionalTerms = 'No real goods or money are involved.'
        displayName = 'FE3 Lifecycle Creator'
        phoneNumber = '0900000000'
        phoneShareConsent = $false
        bankDestination = @{
            bankCode = 'TEST-BANK-01'
            bankName = 'Synthetic Test Bank'
            accountNumber = '123456789012'
            accountHolderName = 'TEST ACCOUNT HOLDER'
        }
        termsAccepted = $true
    } | ConvertTo-Json -Depth 5 -Compress

    $Created = Invoke-RestMethod -Method Post -Uri "$BaseUrl/rooms" -WebSession $Creator.Session -ContentType 'application/json' -Body $CreateBody
    if ($Created.roomCode -notmatch '^LP-[A-Za-z0-9]{5}$') { throw 'Creator did not receive a valid Room Code.' }

    $ClaimBody = @{
        roomCode = [string]$Created.roomCode
        displayName = 'FE3 Lifecycle Claimant'
        phoneNumber = '0911111111'
        phoneShareConsent = $false
        bankDestination = @{
            bankCode = 'TEST-BANK-02'
            bankName = 'Synthetic Test Bank Two'
            accountNumber = '223456789012'
            accountHolderName = 'SECOND TEST ACCOUNT HOLDER'
        }
        termsAccepted = $true
    } | ConvertTo-Json -Depth 5 -Compress

    $Claim = Invoke-RestMethod -Method Post -Uri "$BaseUrl/rooms/claim" -WebSession $Claimant.Session -ContentType 'application/json' -Body $ClaimBody
    if ($Claim.roomId -ne $Created.roomId -or $Claim.role -ne 'BUYER') {
        throw 'Claim did not return the expected Room ID and opposite BUYER role.'
    }

    $Room = Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms/$($Created.roomId)" -WebSession $Creator.Session
    if ($Room.status -ne 'WAITING_FOR_PAYMENT') {
        throw "Claimed room expected WAITING_FOR_PAYMENT; received '$($Room.status)' ."
    }

    return [pscustomobject]@{
        RoomId = [string]$Created.roomId
        DbRoomId = ([string]$Created.roomId -replace '^room_', '')
        RoomCode = [string]$Created.roomCode
    }
}

function Assert-CodeUnavailableAndPooled {
    param(
        [Parameter(Mandatory)][string]$RoomCode,
        [Parameter(Mandatory)]$OtherUser,
        [Parameter(Mandatory)][string]$Label
    )

    $LookupStatus = Get-ExpectedFailureStatus {
        Invoke-RestMethod -Method Post -Uri "$BaseUrl/rooms/lookup" -WebSession $OtherUser.Session -ContentType 'application/json' -Body (@{ roomCode = $RoomCode } | ConvertTo-Json -Compress)
    }
    if ($LookupStatus -ne 404) { throw "$Label code remained discoverable; expected 404, got $LookupStatus." }
    Write-Host "PASS: $Label Room Code is no longer previewable" -ForegroundColor Green

    $Pool = Invoke-LocalDbHelper @('has', $RoomCode)
    if ($Pool -notmatch 'POOL_CONTAINS_CODE=true') { throw "$Label Room Code was not returned to available_room_codes." }
    Write-Host "PASS: $Label Room Code returned to reusable pool" -ForegroundColor Green
}

Write-Host '=== 1. API HEALTH ===' -ForegroundColor Cyan
$Health = Invoke-RestMethod -Method Get -Uri "$BaseUrl/health"
if ($Health.status -ne 'ok') { throw 'API health check failed.' }
Write-Host 'PASS: API health' -ForegroundColor Green

$OtherUser = New-TestSession

Write-Host "`n=== 2. WAITING_FOR_PAYMENT ROOM EXPIRES ===" -ForegroundColor Cyan
$ExpiryCreator = New-TestSession
$ExpiryClaimant = New-TestSession
$ExpiryFixture = New-ClaimedRoom -Creator $ExpiryCreator -Claimant $ExpiryClaimant -Title 'FE3 claimed room expiry test'
$ExpiryHelperOutput = Invoke-LocalDbHelper @('expire-payment', $ExpiryFixture.DbRoomId)
if ($ExpiryHelperOutput -notmatch 'PAYMENT_WAITING_EXPIRY_CODE=') { throw 'DB helper did not confirm the claimed-room expiry fixture.' }
Write-Host 'PASS: helper moved setup expiry into the past for a claimed WAITING_FOR_PAYMENT room' -ForegroundColor Green

$ExpiredRoom = $null
for ($Attempt = 0; $Attempt -lt 40; $Attempt++) {
    $Candidate = Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms/$($ExpiryFixture.RoomId)" -WebSession $ExpiryCreator.Session
    if ($Candidate.status -eq 'EXPIRED') { $ExpiredRoom = $Candidate; break }
    Start-Sleep -Seconds 1
}
if (-not $ExpiredRoom) { throw 'Lifecycle worker did not expire WAITING_FOR_PAYMENT room within 40 seconds.' }
if ($ExpiredRoom.roomCode -ne $null) { throw 'Expired claimed room still exposes Room Code.' }
Write-Host 'PASS: WAITING_FOR_PAYMENT transitioned to EXPIRED' -ForegroundColor Green
Write-Host 'PASS: expired claimed room hides Room Code' -ForegroundColor Green

$ExpiryList = Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms" -WebSession $ExpiryCreator.Session
$ExpiryRecord = @($ExpiryList | Where-Object { $_.roomId -eq $ExpiryFixture.RoomId })
if ($ExpiryRecord.Count -ne 1 -or $ExpiryRecord[0].status -ne 'EXPIRED' -or $ExpiryRecord[0].roomCode -ne $null) {
    throw 'Creator room list did not preserve expired history with Room Code hidden.'
}
Write-Host 'PASS: creator room list preserves expired history and hides Room Code' -ForegroundColor Green
Assert-CodeUnavailableAndPooled -RoomCode $ExpiryFixture.RoomCode -OtherUser $OtherUser -Label 'Expired claimed-room'

Write-Host "`n=== 3. COMPLETED RELEASES ROOM CODE ===" -ForegroundColor Cyan
$CompletedCreator = New-TestSession
$CompletedClaimant = New-TestSession
$CompletedFixture = New-ClaimedRoom -Creator $CompletedCreator -Claimant $CompletedClaimant -Title 'FE3 completed code release test'
$CompletedHelperOutput = Invoke-LocalDbHelper @('set-terminal', $CompletedFixture.DbRoomId, 'COMPLETED')
if ($CompletedHelperOutput -notmatch 'TERMINAL_STATUS=COMPLETED' -or $CompletedHelperOutput -notmatch 'TERMINAL_CODE_RELEASED=true') {
    throw 'DB trigger did not confirm COMPLETED code release.'
}
$CompletedRoom = Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms/$($CompletedFixture.RoomId)" -WebSession $CompletedCreator.Session
if ($CompletedRoom.status -ne 'COMPLETED' -or $CompletedRoom.roomCode -ne $null) {
    throw 'COMPLETED room detail did not show terminal status with hidden Room Code.'
}
Write-Host 'PASS: COMPLETED room retains history and hides Room Code' -ForegroundColor Green
Assert-CodeUnavailableAndPooled -RoomCode $CompletedFixture.RoomCode -OtherUser $OtherUser -Label 'COMPLETED'

Write-Host "`n=== 4. CANCELLED RELEASES ROOM CODE ===" -ForegroundColor Cyan
$CancelledCreator = New-TestSession
$CancelledClaimant = New-TestSession
$CancelledFixture = New-ClaimedRoom -Creator $CancelledCreator -Claimant $CancelledClaimant -Title 'FE3 cancelled code release test'
$CancelledHelperOutput = Invoke-LocalDbHelper @('set-terminal', $CancelledFixture.DbRoomId, 'CANCELLED')
if ($CancelledHelperOutput -notmatch 'TERMINAL_STATUS=CANCELLED' -or $CancelledHelperOutput -notmatch 'TERMINAL_CODE_RELEASED=true') {
    throw 'DB trigger did not confirm CANCELLED code release.'
}
$CancelledRoom = Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms/$($CancelledFixture.RoomId)" -WebSession $CancelledCreator.Session
if ($CancelledRoom.status -ne 'CANCELLED' -or $CancelledRoom.roomCode -ne $null) {
    throw 'CANCELLED room detail did not show terminal status with hidden Room Code.'
}
Write-Host 'PASS: CANCELLED room retains history and hides Room Code' -ForegroundColor Green
Assert-CodeUnavailableAndPooled -RoomCode $CancelledFixture.RoomCode -OtherUser $OtherUser -Label 'CANCELLED'

Write-Host "`nFE-3 LIFECYCLE HARDENING: PASS" -ForegroundColor Green
Write-Host 'Covered: claimed WAITING_FOR_PAYMENT expiry, COMPLETED release, CANCELLED release.'
Write-Host 'Note: COMPLETED/CANCELLED are set through a guarded local DB test helper to exercise the DB trigger. This does not test or bypass a production business-transition API.'
