[CmdletBinding()]
param(
    [string]$ApiBaseUrl = 'http://127.0.0.1:4000/api/v1'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Assert-Test {
    param([bool]$Condition, [string]$Name)
    if (-not $Condition) { throw "FAIL: $Name" }
    Write-Host "PASS: $Name" -ForegroundColor Green
}

function New-TestIdentity {
    param([string]$Label)
    $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $identity = Invoke-RestMethod -Uri "$ApiBaseUrl/identity" -Method Post -WebSession $session -TimeoutSec 15
    if ([string]::IsNullOrWhiteSpace([string]$identity.principalId)) {
        throw "Không tạo được identity cho $Label."
    }
    [pscustomobject]@{ Label = $Label; PrincipalId = [string]$identity.principalId; Session = $session }
}

Write-Host "`n===== 1. CREATE TWO INDEPENDENT SESSIONS =====" -ForegroundColor Cyan
$creator = New-TestIdentity -Label 'Creator'
$claimant = New-TestIdentity -Label 'Claimant'
Assert-Test ($creator.PrincipalId -ne $claimant.PrincipalId) 'Creator and claimant use different principals'

Write-Host "`n===== 2. CREATOR CREATES A ROOM =====" -ForegroundColor Cyan
$createBody = @{
    role = 'SELLER'
    amount = 125000
    title = 'FE3 room state synchronization test'
    description = 'Local integration test for post-claim participant state.'
    deliveryConditions = 'Test-only delivery conditions.'
    deliveryPeriodHours = 48
    inspectionPeriodHours = 24
    additionalTerms = ''
    displayName = 'FE3 Creator'
    phoneNumber = '0901234567'
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = 'TEST-BANK-01'
        bankName = 'Synthetic Test Bank'
        accountNumber = '123456789012'
        accountHolderName = 'TEST ACCOUNT HOLDER'
    }
} | ConvertTo-Json -Depth 8 -Compress

$created = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms" -Method Post -ContentType 'application/json' -Body $createBody -WebSession $creator.Session -TimeoutSec 15
Assert-Test (-not [string]::IsNullOrWhiteSpace([string]$created.roomId)) 'Creator creates a room'
Assert-Test ([string]$created.roomCode -match '^LP-[A-Za-z0-9]{5}$') 'Creator receives a valid Room Code'
$roomId = [string]$created.roomId

Write-Host "`n===== 3. CLAIMANT CLAIMS THE ROOM =====" -ForegroundColor Cyan
$claimBody = @{
    roomCode = [string]$created.roomCode
    displayName = 'FE3 Claimant'
    phoneNumber = '0912345678'
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = 'TEST-BANK-02'
        bankName = 'Synthetic Test Bank Two'
        accountNumber = '223456789012'
        accountHolderName = 'SECOND TEST ACCOUNT HOLDER'
    }
    termsAccepted = $true
} | ConvertTo-Json -Depth 5 -Compress

$claim = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/claim" -Method Post -ContentType 'application/json' -Body $claimBody -WebSession $claimant.Session -TimeoutSec 15
Assert-Test ($claim.roomId -eq $roomId) 'Claim returns the created Room ID'
Assert-Test ($claim.role -eq 'BUYER') 'Backend derives BUYER opposite the SELLER creator'
Assert-Test (-not [string]::IsNullOrWhiteSpace([string]$claim.joinedAt)) 'Claim returns joinedAt'

Write-Host "`n===== 4. BOTH MEMBERS READ THE UPDATED ROOM =====" -ForegroundColor Cyan
$creatorRoom = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/$roomId" -Method Get -WebSession $creator.Session -TimeoutSec 15
$claimantRoom = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/$roomId" -Method Get -WebSession $claimant.Session -TimeoutSec 15

Assert-Test ($creatorRoom.status -eq 'WAITING_FOR_PAYMENT') 'Creator sees WAITING_FOR_PAYMENT after claim'
Assert-Test ($claimantRoom.status -eq 'WAITING_FOR_PAYMENT') 'Claimant sees WAITING_FOR_PAYMENT after claim'
Assert-Test (@($creatorRoom.participants).Count -eq 2) 'Creator receives both participant slots'
Assert-Test (@($claimantRoom.participants).Count -eq 2) 'Claimant receives both participant slots'

$creatorSelf = @($creatorRoom.participants | Where-Object { $_.isCurrentUser -eq $true })
$claimantSelf = @($claimantRoom.participants | Where-Object { $_.isCurrentUser -eq $true })
Assert-Test ($creatorSelf.Count -eq 1 -and $creatorSelf[0].role -eq 'SELLER') 'Creator is identified as the SELLER member'
Assert-Test ($claimantSelf.Count -eq 1 -and $claimantSelf[0].role -eq 'BUYER') 'Claimant is identified as the BUYER member'
Assert-Test (@($creatorRoom.participants | Where-Object { $_.displayName -eq 'FE3 Claimant' }).Count -eq 1) 'Creator sees claimant display name'
Assert-Test (@($claimantRoom.participants | Where-Object { $_.displayName -eq 'FE3 Creator' }).Count -eq 1) 'Claimant sees creator display name'
$creatorUnaccepted = @($creatorRoom.participants | Where-Object { $_.termsAccepted -ne $true -or [string]::IsNullOrWhiteSpace([string]$_.termsAcceptedAt) })
$claimantUnaccepted = @($claimantRoom.participants | Where-Object { $_.termsAccepted -ne $true -or [string]::IsNullOrWhiteSpace([string]$_.termsAcceptedAt) })
Assert-Test ($creatorUnaccepted.Count -eq 0) 'Creator sees both persisted terms acceptances'
Assert-Test ($claimantUnaccepted.Count -eq 0) 'Claimant sees both persisted terms acceptances'

Write-Host "`n===== 5. BOTH ROOM LISTS REFLECT THE NEW STATE =====" -ForegroundColor Cyan
$creatorRooms = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms" -Method Get -WebSession $creator.Session -TimeoutSec 15
$claimantRooms = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms" -Method Get -WebSession $claimant.Session -TimeoutSec 15
$creatorListEntry = @($creatorRooms | Where-Object { $_.roomId -eq $roomId })
$claimantListEntry = @($claimantRooms | Where-Object { $_.roomId -eq $roomId })
Assert-Test ($creatorListEntry.Count -eq 1 -and $creatorListEntry[0].status -eq 'WAITING_FOR_PAYMENT') 'Creator room list reflects WAITING_FOR_PAYMENT'
Assert-Test ($claimantListEntry.Count -eq 1 -and $claimantListEntry[0].status -eq 'WAITING_FOR_PAYMENT') 'Claimant room list reflects WAITING_FOR_PAYMENT'

Write-Host "`n===== 6. DETAIL RESPONSE DOES NOT EXPOSE PRIVATE FIELDS =====" -ForegroundColor Cyan
$detailJson = $creatorRoom | ConvertTo-Json -Depth 12 -Compress
Assert-Test (-not $detailJson.Contains('principalId')) 'Room detail does not expose principal IDs'
Assert-Test (-not $detailJson.Contains('phoneNumber')) 'Room detail does not expose phone numbers'
Assert-Test (-not $detailJson.Contains('sessionId')) 'Room detail does not expose session IDs'

Write-Host "`nFE-3 ROOM CLAIM STATE SYNC: PASS" -ForegroundColor Green
Write-Host "Room ID: $roomId"
Write-Host "Room Code: $($created.roomCode)"
Write-Host 'The test created one local room and did not delete or modify previous records.'
