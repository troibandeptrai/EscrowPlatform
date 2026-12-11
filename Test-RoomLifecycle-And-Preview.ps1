$ErrorActionPreference = "Stop"

$BaseUrl = "http://127.0.0.1:4000/api/v1"

function New-TestSession {
    $Session = New-Object Microsoft.PowerShell.Commands.WebRequestSession

    $Identity = Invoke-RestMethod `
        -Method Post `
        -Uri "$BaseUrl/identity" `
        -WebSession $Session

    if (-not $Identity.principalId) {
        throw "Identity creation failed."
    }

    return [pscustomobject]@{
        Session = $Session
        PrincipalId = $Identity.principalId
    }
}

function New-TestRoom {
    param(
        $Session,
        [string]$Title
    )

    $Body = @{
        role = "BUYER"
        amount = 42000
        title = $Title
        description = "Local Room Lifecycle integration test."
        deliveryConditions = "Test data only."
        deliveryPeriodHours = 24
        inspectionPeriodHours = 12
        additionalTerms = "No real goods or money are involved."
        displayName = "Lifecycle Test Creator"
        phoneNumber = "0900000000"
        phoneShareConsent = $false
        bankDestination = @{
            bankCode = "TEST-BANK-01"
            bankName = "Synthetic Test Bank"
            accountNumber = "123456789012"
            accountHolderName = "TEST ACCOUNT HOLDER"
        }
    } | ConvertTo-Json -Depth 5

    return Invoke-RestMethod `
        -Method Post `
        -Uri "$BaseUrl/rooms" `
        -WebSession $Session `
        -ContentType "application/json" `
        -Body $Body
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

function Invoke-LocalDbTestHelper {
    param([string[]]$Arguments)

    $Previous = $env:ALLOW_TEST_DB_MUTATIONS
    $env:ALLOW_TEST_DB_MUTATIONS = "true"

    try {
        $Output = & pnpm --filter @escrow/api exec tsx `
            scripts/room-lifecycle-test-db.ts @Arguments

        if ($LASTEXITCODE -ne 0) {
            throw "Local DB test helper failed."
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

Write-Host "=== 1. API health ==="

$Health = Invoke-RestMethod -Method Get -Uri "$BaseUrl/health"
if ($Health.status -ne "ok") { throw "Health check failed." }

Write-Host "PASS: health"

# ------------------------------------------------------------
# Preview must not consume the code or grant membership.
# ------------------------------------------------------------

Write-Host "`n=== 2. Create room and preview it ==="

$Creator = New-TestSession
$PreviewRoom = New-TestRoom $Creator.Session "Room Preview Test"

$Joiner = New-TestSession

$LookupBody = @{
    roomCode = $PreviewRoom.roomCode
} | ConvertTo-Json -Compress

$Preview = Invoke-RestMethod `
    -Method Post `
    -Uri "$BaseUrl/rooms/lookup" `
    -WebSession $Joiner.Session `
    -ContentType "application/json" `
    -Body $LookupBody

if ($Preview.roomId -ne $PreviewRoom.roomId) {
    throw "Preview returned the wrong Room ID."
}

if ($Preview.terms.title -ne "Room Preview Test") {
    throw "Preview did not return the expected transaction terms."
}

if (-not $Preview.creator.displayName -or $Preview.creator.role -ne "BUYER") {
    throw "Preview did not return the creator's public display information."
}

$PreviewJson = $Preview | ConvertTo-Json -Depth 10

foreach ($ForbiddenField in @(
    "phoneNumber",
    "principalId",
    "creatorPrincipalId",
    "sessionId",
    "tokenHash"
)) {
    if ($PreviewJson -match ('"' + [regex]::Escape($ForbiddenField) + '"')) {
        throw "Preview leaked a forbidden field: $ForbiddenField"
    }
}

Write-Host "PASS: limited preview returned terms and creator display info"
Write-Host "PASS: no phone, principal, or session fields in preview"

Write-Host "`n=== 3. Preview must not grant room access ==="

$BeforeClaimStatus = Get-ExpectedFailureStatus {
    Invoke-RestMethod `
        -Method Get `
        -Uri "$BaseUrl/rooms/$($Preview.roomId)" `
        -WebSession $Joiner.Session
}

if ($BeforeClaimStatus -ne 404) {
    throw "Preview unexpectedly granted room access; got $BeforeClaimStatus."
}

Write-Host "PASS: preview did not create membership"

Write-Host "`n=== 4. Claim after preview ==="

$ClaimBody = @{
    roomCode = $PreviewRoom.roomCode
    displayName = "Preview Test Joiner"
    phoneNumber = "0900000001"
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = "TEST-BANK-02"
        bankName = "Synthetic Test Bank Two"
        accountNumber = "223456789012"
        accountHolderName = "SECOND TEST ACCOUNT HOLDER"
    }
    termsAccepted = $true
} | ConvertTo-Json -Compress
$Claim = Invoke-RestMethod `
    -Method Post `
    -Uri "$BaseUrl/rooms/claim" `
    -WebSession $Joiner.Session `
    -ContentType "application/json" `
    -Body $ClaimBody

if ($Claim.roomId -ne $Preview.roomId -or $Claim.role -ne "SELLER") {
    throw "Claim after preview returned an unexpected room or role."
}

$JoinedRoom = Invoke-RestMethod `
    -Method Get `
    -Uri "$BaseUrl/rooms/$($Claim.roomId)" `
    -WebSession $Joiner.Session

if ($JoinedRoom.roomId -ne $Claim.roomId) {
    throw "Claimant cannot read room after successful claim."
}

Write-Host "PASS: preview left code claimable"
Write-Host "PASS: successful claim created membership"

# ------------------------------------------------------------
# Expiration worker must close room and return the code.
# ------------------------------------------------------------

Write-Host "`n=== 5. Create a room for expiry testing ==="

$ExpiryOwner = New-TestSession
$ExpiryRoom = New-TestRoom $ExpiryOwner.Session "Room Expiry Test"
$DbRoomId = $ExpiryRoom.roomId -replace '^room_', ''

$HelperOutput = Invoke-LocalDbTestHelper @("expire", $DbRoomId)

$CodeMatch = [regex]::Match(
    $HelperOutput,
    'EXPIRED_TEST_ROOM_CODE=(LP-[A-Za-z0-9]{5})'
)

if (-not $CodeMatch.Success) {
    throw "Could not read the test room code from the DB helper."
}

$ExpiredCode = $CodeMatch.Groups[1].Value

Write-Host "PASS: test room setup expiry moved into the past"

Write-Host "`n=== 6. Wait for lifecycle worker ==="

$ExpiredRoom = $null

for ($Attempt = 0; $Attempt -lt 35; $Attempt++) {
    try {
        $Candidate = Invoke-RestMethod `
            -Method Get `
            -Uri "$BaseUrl/rooms/$($ExpiryRoom.roomId)" `
            -WebSession $ExpiryOwner.Session

        if ($Candidate.status -eq "EXPIRED") {
            $ExpiredRoom = $Candidate
            break
        }
    }
    catch {
        throw "Authorized creator unexpectedly lost access to historical room."
    }

    Start-Sleep -Seconds 2
}

if (-not $ExpiredRoom) {
    throw "Lifecycle worker did not expire the room within the test window."
}

if ($ExpiredRoom.roomCode -ne $null) {
    throw "Expired room still exposes an active Room Code."
}

Write-Host "PASS: overdue setup room transitioned to EXPIRED"
Write-Host "PASS: released code is no longer exposed by room detail"

Write-Host "`n=== 7. Closed room history remains accessible ==="

$MyRooms = Invoke-RestMethod `
    -Method Get `
    -Uri "$BaseUrl/rooms" `
    -WebSession $ExpiryOwner.Session

$HistoryRecord = @(
    $MyRooms | Where-Object { $_.roomId -eq $ExpiryRoom.roomId }
)

if ($HistoryRecord.Count -ne 1 -or $HistoryRecord[0].status -ne "EXPIRED") {
    throw "Expired room was missing from the creator's room history."
}

if ($HistoryRecord[0].roomCode -ne $null) {
    throw "Room history exposes a released Room Code."
}

Write-Host "PASS: creator retains historical room access"
Write-Host "PASS: active Room Code is hidden from history"

Write-Host "`n=== 8. Released code is not available for preview ==="

$OtherUser = New-TestSession

$ReleasedLookupStatus = Get-ExpectedFailureStatus {
    Invoke-RestMethod `
        -Method Post `
        -Uri "$BaseUrl/rooms/lookup" `
        -WebSession $OtherUser.Session `
        -ContentType "application/json" `
        -Body (@{ roomCode = $ExpiredCode } | ConvertTo-Json -Compress)
}

if ($ReleasedLookupStatus -ne 404) {
    throw "Released Room Code unexpectedly resolves; got $ReleasedLookupStatus."
}

Write-Host "PASS: released code is removed from active lookup"

Write-Host "`n=== 9. Confirm released code entered the pool ==="

$PoolCheck = Invoke-LocalDbTestHelper @("has", $ExpiredCode)

if ($PoolCheck -notmatch 'POOL_CONTAINS_CODE=true') {
    throw "Released Room Code was not found in available_room_codes."
}

$OldestPoolOutput = Invoke-LocalDbTestHelper @("oldest")
$OldestMatch = [regex]::Match(
    $OldestPoolOutput,
    'OLDEST_POOL_CODE=(LP-[A-Za-z0-9]{5})'
)

if (-not $OldestMatch.Success) {
    throw "No reusable code was returned by the pool."
}

$OldestPoolCode = $OldestMatch.Groups[1].Value

Write-Host "PASS: released code is present in reusable pool"

Write-Host "`n=== 10. New room consumes the oldest available pool code ==="

$NewOwner = New-TestSession
$ReusedRoom = New-TestRoom $NewOwner.Session "Room Code Reuse Test"

if ($ReusedRoom.roomCode -ne $OldestPoolCode) {
    throw "Room creation did not consume the oldest available pool code."
}

$AfterCreatePoolCheck = Invoke-LocalDbTestHelper @("has", $OldestPoolCode)

if ($AfterCreatePoolCheck -notmatch 'POOL_CONTAINS_CODE=false') {
    throw "Consumed pool code still remains in available_room_codes."
}

Write-Host "PASS: room creation reused the oldest available Room Code"
Write-Host "PASS: consumed code was removed from the pool"

Write-Host "`nROOM LIFECYCLE + PREVIEW: PASS" -ForegroundColor Green
Write-Host "Preview: PASS"
Write-Host "Preview did not grant membership: PASS"
Write-Host "Expiry worker: PASS"
Write-Host "Historical room access: PASS"
Write-Host "Code release: PASS"
Write-Host "Code reuse: PASS"
Write-Host "Expired test Room ID: $($ExpiryRoom.roomId)"
Write-Host "New room Room ID: $($ReusedRoom.roomId)"