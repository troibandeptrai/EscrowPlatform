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
        throw "Identity creation failed for $Label."
    }
    [pscustomobject]@{ Label = $Label; PrincipalId = [string]$identity.principalId; Session = $session }
}

function Get-ExpectedStatus {
    param([scriptblock]$Request)
    try {
        & $Request | Out-Null
        return 0
    }
    catch {
        $response = $_.Exception.Response
        if ($null -ne $response -and $null -ne $response.StatusCode) {
            return [int]$response.StatusCode
        }
        throw
    }
}

function Assert-SafeDestination {
    param(
        [Parameter(Mandatory)]$Destination,
        [Parameter(Mandatory)][string]$RawAccountNumber,
        [Parameter(Mandatory)][string]$RawHolderName,
        [Parameter(Mandatory)][string]$Label
    )

    $json = $Destination | ConvertTo-Json -Depth 8 -Compress
    Assert-Test (-not $json.Contains($RawAccountNumber)) "$Label response does not expose the full account number"
    Assert-Test (-not $json.Contains($RawHolderName)) "$Label response does not expose the full account-holder name"
    Assert-Test ($json.Contains($RawAccountNumber.Substring($RawAccountNumber.Length - 4))) "$Label response contains only the account last-four marker"

    $names = @($Destination.PSObject.Properties.Name)
    Assert-Test ($names -notcontains 'accountNumber') "$Label response has no raw accountNumber field"
    Assert-Test ($names -notcontains 'accountHolderName') "$Label response has no raw accountHolderName field"
    Assert-Test ($names -notcontains 'encryptedPayload') "$Label response has no ciphertext field"
    Assert-Test ($names -notcontains 'authTag') "$Label response has no authentication tag"
    Assert-Test ($names -notcontains 'iv') "$Label response has no encryption IV"
}

Write-Host "`n===== 1. CREATE THREE INDEPENDENT SESSIONS =====" -ForegroundColor Cyan
$creator = New-TestIdentity -Label 'Creator'
$claimant = New-TestIdentity -Label 'Claimant'
$outsider = New-TestIdentity -Label 'Outsider'
Assert-Test ($creator.PrincipalId -ne $claimant.PrincipalId -and $creator.PrincipalId -ne $outsider.PrincipalId -and $claimant.PrincipalId -ne $outsider.PrincipalId) 'All test sessions use independent principals'

Write-Host "`n===== 2. CREATOR CREATES ROOM WITH ROOM-SCOPED BANK DESTINATION =====" -ForegroundColor Cyan
$creatorAccount = '123456789012'
$creatorHolder = 'NGUYEN VAN SELLER TEST'
$createBody = @{
    role = 'SELLER'
    amount = 125000
    title = 'FE4A bank destination integration test'
    description = 'Synthetic local test data only.'
    deliveryConditions = 'Test-only delivery conditions.'
    deliveryPeriodHours = 48
    inspectionPeriodHours = 24
    additionalTerms = ''
    displayName = 'FE4A Creator'
    phoneNumber = '0901234567'
    phoneShareConsent = $false
    bankDestination = @{
        bankCode = 'TEST-BANK-01'
        bankName = 'Test Bank Sandbox'
        accountNumber = $creatorAccount
        accountHolderName = $creatorHolder
    }
} | ConvertTo-Json -Depth 8 -Compress

$created = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms" -Method Post -ContentType 'application/json' -Body $createBody -WebSession $creator.Session -TimeoutSec 15
Assert-Test (-not [string]::IsNullOrWhiteSpace([string]$created.roomId)) 'Creator creates a room'
Assert-Test ([string]$created.roomCode -match '^LP-[A-Za-z0-9]{5}$') 'Creator receives a valid Room Code'
$roomId = [string]$created.roomId

Write-Host "`n===== 3. SERVER PREVIEW DERIVES CLAIMANT ROLE =====" -ForegroundColor Cyan
$preview = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/lookup" -Method Post -ContentType 'application/json' -Body (@{ roomCode = [string]$created.roomCode } | ConvertTo-Json -Compress) -WebSession $claimant.Session -TimeoutSec 15
Assert-Test ($preview.joiningRole -eq 'BUYER') 'Backend preview identifies the server-derived BUYER role for the claimant'

Write-Host "`n===== 4. CLAIMANT SUBMITS ITS OWN DESTINATION DURING CLAIM =====" -ForegroundColor Cyan
$claimantAccount = '987654321098'
$claimantHolder = 'TRAN THI BUYER TEST'
$claimBody = @{
    roomCode = [string]$created.roomCode
    displayName = 'FE4A Claimant'
    phoneNumber = '0912345678'
    phoneShareConsent = $false
    termsAccepted = $true
    bankDestination = @{
        bankCode = 'TEST-BANK-02'
        bankName = 'Second Test Bank'
        accountNumber = $claimantAccount
        accountHolderName = $claimantHolder
    }
} | ConvertTo-Json -Depth 8 -Compress

$claim = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/claim" -Method Post -ContentType 'application/json' -Body $claimBody -WebSession $claimant.Session -TimeoutSec 15
Assert-Test ($claim.roomId -eq $roomId) 'Claim returns the same Room ID'
Assert-Test ($claim.role -eq 'BUYER') 'Backend derives the claimant role opposite the SELLER creator'

Write-Host "`n===== 4. EACH PARTICIPANT CAN READ ONLY ITS OWN MASKED DESTINATION =====" -ForegroundColor Cyan
$creatorData = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/$roomId/bank-destination" -Method Get -WebSession $creator.Session -TimeoutSec 15
$claimantData = Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/$roomId/bank-destination" -Method Get -WebSession $claimant.Session -TimeoutSec 15
Assert-Test ($creatorData.role -eq 'SELLER' -and $claimantData.role -eq 'BUYER') 'Bank destination role is derived from server membership'
Assert-Test ($null -ne $creatorData.destination -and $null -ne $claimantData.destination) 'Both participant destinations are persisted'
Assert-SafeDestination -Destination $creatorData.destination -RawAccountNumber $creatorAccount -RawHolderName $creatorHolder -Label 'Creator'
Assert-SafeDestination -Destination $claimantData.destination -RawAccountNumber $claimantAccount -RawHolderName $claimantHolder -Label 'Claimant'

$creatorJson = $creatorData | ConvertTo-Json -Depth 10 -Compress
$claimantJson = $claimantData | ConvertTo-Json -Depth 10 -Compress
Assert-Test (-not $creatorJson.Contains($claimantAccount) -and -not $creatorJson.Contains($claimantHolder)) 'Creator cannot read claimant raw bank details'
Assert-Test (-not $claimantJson.Contains($creatorAccount) -and -not $claimantJson.Contains($creatorHolder)) 'Claimant cannot read creator raw bank details'

Write-Host "`n===== 5. ACCESS CONTROL AND IMMUTABILITY =====" -ForegroundColor Cyan
$outsiderStatus = Get-ExpectedStatus {
    Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/$roomId/bank-destination" -Method Get -WebSession $outsider.Session -TimeoutSec 15
}
Assert-Test ($outsiderStatus -eq 404) 'Non-member cannot read a room bank destination'

$duplicateStatus = Get-ExpectedStatus {
    Invoke-RestMethod -Uri "$ApiBaseUrl/rooms/$roomId/bank-destination" -Method Post -ContentType 'application/json' -Body (@{
        bankCode = 'TEST-BANK-03'
        bankName = 'Duplicate Test Bank'
        accountNumber = '111122223333'
        accountHolderName = 'DUPLICATE TEST HOLDER'
    } | ConvertTo-Json -Depth 5 -Compress) -WebSession $creator.Session -TimeoutSec 15
}
Assert-Test ($duplicateStatus -eq 409) 'A participant cannot replace its saved destination through the create endpoint'

$invalidCreate = $createBody | ConvertFrom-Json
$invalidCreate.bankDestination.accountNumber = '12ABC'
$invalidIdentity = New-TestIdentity -Label 'InvalidData'
$invalidStatus = Get-ExpectedStatus {
    Invoke-RestMethod -Uri "$ApiBaseUrl/rooms" -Method Post -ContentType 'application/json' -Body ($invalidCreate | ConvertTo-Json -Depth 8 -Compress) -WebSession $invalidIdentity.Session -TimeoutSec 15
}
Assert-Test ($invalidStatus -eq 400) 'Backend rejects an invalid bank account number'

Write-Host "`n===== 6. DATABASE ENCRYPTION AT REST =====" -ForegroundColor Cyan
$previousDbReadFlag = $env:ALLOW_FE4A_TEST_DB_READS
$env:ALLOW_FE4A_TEST_DB_READS = 'true'
try {
    $databaseRoomId = $roomId -replace '^room_', ''
    $dbOutput = & pnpm --filter @escrow/api exec tsx scripts/fe4a-bank-destination-test-db.ts inspect $databaseRoomId 2>&1
    $dbExitCode = $LASTEXITCODE
    if ($dbExitCode -ne 0) {
        throw "FE-4A database verification failed (exit $dbExitCode): $($dbOutput -join ' ')"
    }
    Write-Host ($dbOutput -join "`n")
}
finally {
    if ($null -eq $previousDbReadFlag) {
        Remove-Item Env:\ALLOW_FE4A_TEST_DB_READS -ErrorAction SilentlyContinue
    }
    else {
        $env:ALLOW_FE4A_TEST_DB_READS = $previousDbReadFlag
    }
}

Write-Host "`nFE-4A BANK DESTINATION: PASS" -ForegroundColor Green
Write-Host "Room ID: $roomId"
Write-Host "Room Code: $($created.roomCode)"
Write-Host 'The test used synthetic bank data only and did not modify previous room records.'
