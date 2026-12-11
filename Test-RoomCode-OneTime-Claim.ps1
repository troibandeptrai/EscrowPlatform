$ErrorActionPreference = "Stop"

$BaseUrl = "http://127.0.0.1:4000/api/v1"

function New-TestSession {
    $Session = New-Object Microsoft.PowerShell.Commands.WebRequestSession

    $Identity = Invoke-RestMethod `
        -Method Post `
        -Uri "$BaseUrl/identity" `
        -WebSession $Session

    if (-not $Identity.principalId) {
        throw "Identity endpoint did not return principalId."
    }

    return [pscustomobject]@{
        Session = $Session
        PrincipalId = $Identity.principalId
    }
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

Write-Host "=== 1. API health ==="

$Health = Invoke-RestMethod `
    -Method Get `
    -Uri "$BaseUrl/health"

if ($Health.status -ne "ok") {
    throw "Health check failed."
}

Write-Host "PASS: health"

Write-Host "`n=== 2. Create creator and room ==="

$Creator = New-TestSession

$RoomBody = @{
    role = "BUYER"
    amount = 42000
    title = "One-Time Claim Concurrency Test"
    description = "Temporary local API concurrency test."
    deliveryConditions = "Test data only."
    deliveryPeriodHours = 24
    inspectionPeriodHours = 12
    additionalTerms = "No real goods or money are involved."
    displayName = "Claim Test Creator"
    phoneNumber = "0900000000"
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = "TEST-BANK-01"
        bankName = "Synthetic Test Bank"
        accountNumber = "123456789012"
        accountHolderName = "TEST ACCOUNT HOLDER"
    }
} | ConvertTo-Json -Depth 5

$CreatedRoom = Invoke-RestMethod `
    -Method Post `
    -Uri "$BaseUrl/rooms" `
    -WebSession $Creator.Session `
    -ContentType "application/json" `
    -Body $RoomBody

if ($CreatedRoom.roomCode -notmatch '^LP-[A-Za-z0-9]{5}$') {
    throw "Server returned an invalid Room Code."
}

Write-Host "PASS: test room created"
Write-Host "Room Code: $($CreatedRoom.roomCode)"

Write-Host "`n=== 3. Prepare concurrent claim requests ==="

$ClaimBody = @{
    roomCode = $CreatedRoom.roomCode
    displayName = "Concurrent Claimant"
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

# Each job creates and retains its own WebRequestSession.
# No cookie value is manually extracted or transferred.
$ClaimJob = {
    param(
        [string]$BaseUrl,
        [string]$Body,
        [string]$Label,
        [string]$RoomId
    )

    $ErrorActionPreference = "Stop"

    $Session = New-Object Microsoft.PowerShell.Commands.WebRequestSession

    try {
        $Identity = Invoke-RestMethod `
            -Method Post `
            -Uri "$BaseUrl/identity" `
            -WebSession $Session

        if (-not $Identity.principalId) {
            throw "Identity creation failed."
        }

        # Both jobs pause briefly after identity creation so their
        # claim requests are launched close together.
        Start-Sleep -Milliseconds 800

        $Claim = Invoke-RestMethod `
            -Method Post `
            -Uri "$BaseUrl/rooms/claim" `
            -WebSession $Session `
            -ContentType "application/json" `
            -Body $Body

        $ClaimStatus = 201
        $ReturnedRoomId = $Claim.roomId
        $ReturnedRole = $Claim.role

    }
    catch {
        $ClaimStatus = 0
        $ReturnedRoomId = $null
        $ReturnedRole = $null

        $Response = $_.Exception.Response

        if ($null -ne $Response -and $null -ne $Response.StatusCode) {
            $ClaimStatus = [int]$Response.StatusCode
        }
        else {
            [pscustomobject]@{
                Label = $Label
                PrincipalId = $Identity.principalId
                Success = $false
                Status = 0
                RoomId = $null
                Role = $null
                MembershipStatus = 0
                Error = $_.Exception.Message
            }

            return
        }
    }

    # Verify membership using the same session inside this job.
    $MembershipStatus = 0

    try {
        $Room = Invoke-RestMethod `
            -Method Get `
            -Uri "$BaseUrl/rooms/$RoomId" `
            -WebSession $Session

        if ($Room.roomId -eq $RoomId) {
            $MembershipStatus = 200
        }
    }
    catch {
        $Response = $_.Exception.Response

        if ($null -ne $Response -and $null -ne $Response.StatusCode) {
            $MembershipStatus = [int]$Response.StatusCode
        }
    }

    [pscustomobject]@{
        Label = $Label
        PrincipalId = $Identity.principalId
        Success = ($ClaimStatus -eq 201)
        Status = $ClaimStatus
        RoomId = $ReturnedRoomId
        Role = $ReturnedRole
        MembershipStatus = $MembershipStatus
        Error = $null
    }
}

Write-Host "Starting claimant B and claimant C..."

$Jobs = @(
    Start-Job -ScriptBlock $ClaimJob -ArgumentList `
        $BaseUrl, $ClaimBody, "B", $CreatedRoom.roomId

    Start-Job -ScriptBlock $ClaimJob -ArgumentList `
        $BaseUrl, $ClaimBody, "C", $CreatedRoom.roomId
)

try {
    $null = Wait-Job -Job $Jobs

    $Results = @(
        $Jobs | Receive-Job -ErrorAction Stop
    )
}
finally {
    $Jobs | Remove-Job -Force -ErrorAction SilentlyContinue
}

Write-Host "`n=== 4. Concurrent claim results ==="

$Results |
    Select-Object Label, PrincipalId, Success, Status, Role, MembershipStatus, Error |
    Format-Table -AutoSize

$Winners = @($Results | Where-Object { $_.Success })
$Losers = @($Results | Where-Object { -not $_.Success })

if ($Winners.Count -ne 1) {
    throw "Expected exactly one successful claim; got $($Winners.Count)."
}

if ($Losers.Count -ne 1 -or $Losers[0].Status -ne 404) {
    throw "Expected exactly one losing claim with HTTP 404."
}

$Winner = $Winners[0]
$Loser = $Losers[0]

if ($Winner.PrincipalId -eq $Loser.PrincipalId) {
    throw "Claimants are not independent principals."
}

if ($Winner.Role -ne "SELLER") {
    throw "Creator is BUYER; expected joining role SELLER."
}

if ($Winner.MembershipStatus -ne 200) {
    throw "Winning claimant cannot read the room."
}

if ($Loser.MembershipStatus -ne 404) {
    throw "Losing claimant unexpectedly has room access."
}

Write-Host "PASS: exactly one concurrent claim succeeded"
Write-Host "PASS: claimants have different principals"
Write-Host "PASS: winner can read the room"
Write-Host "PASS: loser cannot read the room"

Write-Host "`n=== 5. Third principal attempts to reuse the code ==="

$Third = New-TestSession

$ReuseBody = @{
    roomCode = $CreatedRoom.roomCode
    displayName = "Third Claimant"
    phoneNumber = "0900000002"
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = "TEST-BANK-03"
        bankName = "Synthetic Test Bank Three"
        accountNumber = "323456789012"
        accountHolderName = "THIRD TEST ACCOUNT HOLDER"
    }
    termsAccepted = $true
} | ConvertTo-Json -Compress

$ReuseStatus = Get-ExpectedFailureStatus {
    Invoke-RestMethod `
        -Method Post `
        -Uri "$BaseUrl/rooms/claim" `
        -WebSession $Third.Session `
        -ContentType "application/json" `
        -Body $ReuseBody
}

if ($ReuseStatus -ne 404) {
    throw "Expected HTTP 404 for reused Room Code; got $ReuseStatus."
}

Write-Host "PASS: consumed Room Code cannot be reused"

Write-Host "`nROOM CODE ONE-TIME CLAIM: PASS" -ForegroundColor Green
Write-Host "Concurrent requests: 2"
Write-Host "Successful claims: 1"
Write-Host "Rejected claims: 2"
Write-Host "Created test room: $($CreatedRoom.roomId)"