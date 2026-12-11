$ErrorActionPreference = "Stop"
$BaseUrl = "http://127.0.0.1:4000/api/v1"

function Get-ExpectedFailureStatus {
    param([scriptblock]$Request)
    try {
        & $Request | Out-Null
        return 0
    } catch {
        $response = $_.Exception.Response
        if ($null -ne $response -and $null -ne $response.StatusCode) {
            return [int]$response.StatusCode
        }
        throw
    }
}

Write-Host "=== 1. Public health endpoint ==="
$Health = Invoke-RestMethod -Method Get -Uri "$BaseUrl/health"
if ($Health.status -ne "ok") { throw "Health endpoint did not return ok." }
Write-Host "PASS: health"

Write-Host "`n=== 2. Unauthenticated room access must be denied ==="
$AnonymousSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$AnonymousStatus = Get-ExpectedFailureStatus {
    Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms" -WebSession $AnonymousSession
}
if ($AnonymousStatus -ne 401) { throw "Expected 401 for unauthenticated request, got $AnonymousStatus." }
Write-Host "PASS: unauthenticated request returns 401"

Write-Host "`n=== 3. Create principal and session ==="
$SessionA = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$IdentityA = Invoke-RestMethod -Method Post -Uri "$BaseUrl/identity" -WebSession $SessionA
$CurrentA = Invoke-RestMethod -Method Get -Uri "$BaseUrl/identity" -WebSession $SessionA
if ($IdentityA.principalId -ne $CurrentA.principalId) { throw "Session identity did not persist." }
Write-Host "PASS: session cookie authenticates principal $($IdentityA.principalId)"

Write-Host "`n=== 4. Create room; ID and code must be server-issued ==="
$RoomBody = @{
    role = "BUYER"
    amount = 42000
    title = "API authorization smoke test"
    description = "Temporary test room created by the API smoke test."
    deliveryConditions = "No real goods or money are involved."
    deliveryPeriodHours = 24
    inspectionPeriodHours = 12
    additionalTerms = "Test data only."
    displayName = "Smoke Test Buyer"
    phoneNumber = "0900000000"
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = "TEST-BANK-01"
        bankName = "Synthetic Test Bank"
        accountNumber = "123456789012"
        accountHolderName = "TEST ACCOUNT HOLDER"
    }
} | ConvertTo-Json -Depth 5

$Created = Invoke-RestMethod -Method Post -Uri "$BaseUrl/rooms" -WebSession $SessionA -ContentType "application/json" -Body $RoomBody
if ($Created.roomId -notmatch '^room_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$') {
    throw "Room ID is not in the server UUID format: $($Created.roomId)"
}
if ($Created.roomCode -notmatch '^LP-[A-Za-z0-9]{5}$') {
    throw "Room Code format is invalid: $($Created.roomCode)"
}
Write-Host "PASS: server returned Room ID $($Created.roomId) and Room Code $($Created.roomCode)"

Write-Host "`n=== 5. Owner can read own room ==="
$OwnRoom = Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms/$($Created.roomId)" -WebSession $SessionA
if ($OwnRoom.roomId -ne $Created.roomId) { throw "Room detail returned a different Room ID." }
Write-Host "PASS: room owner can read room"

Write-Host "`n=== 6. A different principal cannot read this room ==="
$SessionB = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$null = Invoke-RestMethod -Method Post -Uri "$BaseUrl/identity" -WebSession $SessionB
$ForeignStatus = Get-ExpectedFailureStatus {
    Invoke-RestMethod -Method Get -Uri "$BaseUrl/rooms/$($Created.roomId)" -WebSession $SessionB
}
if ($ForeignStatus -ne 404) { throw "Expected generic 404 for non-member, got $ForeignStatus." }
Write-Host "PASS: non-member receives generic 404"

Write-Host "`n=== 7. Revoked session cannot access API ==="
$null = Invoke-RestMethod -Method Post -Uri "$BaseUrl/identity/logout" -WebSession $SessionA
$RevokedStatus = Get-ExpectedFailureStatus {
    Invoke-RestMethod -Method Get -Uri "$BaseUrl/identity" -WebSession $SessionA
}
if ($RevokedStatus -ne 401) { throw "Expected 401 after logout, got $RevokedStatus." }
Write-Host "PASS: revoked session returns 401"

Write-Host "`nROOM ID + AUTHORIZATION SMOKE TEST: PASS" -ForegroundColor Green
Write-Host "Created test room: $($Created.roomId) / $($Created.roomCode)"
