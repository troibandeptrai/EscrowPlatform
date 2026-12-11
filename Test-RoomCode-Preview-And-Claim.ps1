$ErrorActionPreference = "Stop"

$BaseUrl = "http://127.0.0.1:4000/api/v1"
Add-Type -AssemblyName System.Net.Http

function New-TestSession {
    $Jar = [System.Net.CookieContainer]::new()
    $Handler = [System.Net.Http.HttpClientHandler]::new()
    $Handler.CookieContainer = $Jar
    $Handler.UseCookies = $true

    return @{
        Client = [System.Net.Http.HttpClient]::new($Handler)
        Handler = $Handler
        Jar = $Jar
    }
}

function Invoke-TestApi {
    param(
        [Parameter(Mandatory)]$Client,
        [Parameter(Mandatory)][string]$Method,
        [Parameter(Mandatory)][string]$Path,
        $Payload = $null
    )

    $Request = [System.Net.Http.HttpRequestMessage]::new(
        [System.Net.Http.HttpMethod]::new($Method),
        "$BaseUrl$Path"
    )

    if ($null -ne $Payload) {
        $Json = ConvertTo-Json -InputObject $Payload -Depth 12 -Compress
        $Request.Content = [System.Net.Http.StringContent]::new(
            $Json,
            [System.Text.Encoding]::UTF8,
            "application/json"
        )
    }

    try {
        $Response = $Client.SendAsync($Request).GetAwaiter().GetResult()
        $Body = $Response.Content.ReadAsStringAsync().GetAwaiter().GetResult()

        return [pscustomobject]@{
            StatusCode = [int]$Response.StatusCode
            Body = $Body
        }
    }
    finally {
        $Request.Dispose()
    }
}

function Assert-Test {
    param(
        [bool]$Condition,
        [string]$Message
    )

    if (!$Condition) {
        throw "FAIL: $Message"
    }

    Write-Host "PASS: $Message" -ForegroundColor Green
}

$Creator = New-TestSession
$Claimant = New-TestSession
$Competitor = New-TestSession

try {
    Write-Host "`n=== 1. CREATE THREE INDEPENDENT IDENTITIES ===" -ForegroundColor Cyan

    foreach ($Session in @($Creator, $Claimant, $Competitor)) {
        $Identity = Invoke-TestApi $Session.Client "POST" "/identity"
        Assert-Test ($Identity.StatusCode -eq 201) "Identity created with isolated session"
    }

    Write-Host "`n=== 2. CREATOR CREATES A ROOM ===" -ForegroundColor Cyan

    $CreatePayload = @{
        role = "SELLER"
        amount = 1350000
        title = "FE-3 preview and claim integration test"
        description = "Test room for Room Code preview and one-time claim."
        deliveryConditions = "Seller provides the agreed item."
        deliveryPeriodHours = 48
        inspectionPeriodHours = 24
        additionalTerms = "FE-3 integration test."
        displayName = "FE-3 Test Creator"
        phoneNumber = "0900000000"
        phoneShareConsent = $false
        bankDestination = @{
            bankCode = "TEST-BANK-01"
            bankName = "Synthetic Test Bank"
            accountNumber = "123456789012"
            accountHolderName = "TEST ACCOUNT HOLDER"
        }
    }

    $CreatedResponse = Invoke-TestApi `
        $Creator.Client `
        "POST" `
        "/rooms" `
        $CreatePayload

    Assert-Test ($CreatedResponse.StatusCode -eq 201) "Creator creates room"

    $CreatedRoom = $CreatedResponse.Body | ConvertFrom-Json
    $RoomId = [string]$CreatedRoom.roomId
    $RoomCode = [string]$CreatedRoom.roomCode

    Assert-Test ($RoomCode -match '^LP-[A-Za-z0-9]{5}$') "Server-issued Room Code is valid"

    Write-Host "Room ID: $RoomId"
    Write-Host "Room Code: $RoomCode"

    Write-Host "`n=== 3. CLAIMANT PREVIEWS ROOM ===" -ForegroundColor Cyan

    $PreviewResponse = Invoke-TestApi `
        $Claimant.Client `
        "POST" `
        "/rooms/lookup" `
        @{ roomCode = $RoomCode }

    Assert-Test (
        $PreviewResponse.StatusCode -in @(200, 201)
    ) "Lookup returns preview successfully"

    $Preview = $PreviewResponse.Body | ConvertFrom-Json

    Assert-Test ($Preview.roomId -eq $RoomId) "Preview returns the correct Room ID"
    Assert-Test ($Preview.roomCode -ceq $RoomCode) "Preview preserves case-sensitive Room Code"
    Assert-Test ($Preview.amount -eq $CreatePayload.amount) "Preview returns declared amount"
    Assert-Test ($Preview.terms.title -eq $CreatePayload.title) "Preview returns transaction terms"

    $CreatorRole = if ($Preview.creator.role) {
        [string]$Preview.creator.role
    } else {
        [string]$Preview.creatorRole
    }

    $CreatorDisplayName = if ($Preview.creator.displayName) {
        [string]$Preview.creator.displayName
    } else {
        [string]$Preview.creatorDisplayName
    }

    Assert-Test ($CreatorRole -eq "SELLER") "Preview identifies creator role"
    Assert-Test ($CreatorDisplayName -eq $CreatePayload.displayName) "Preview identifies creator display name"

    $PreviewJson = $PreviewResponse.Body

    Assert-Test (
        $PreviewJson -notmatch '"(?i:principalId|phoneNumber|sessionToken|sessionId|accessToken)"\s*:'
    ) "Preview does not expose principal, phone or session properties"

    Write-Host "`n=== 4. PREVIEW DOES NOT GRANT ROOM ACCESS ===" -ForegroundColor Cyan

    $BeforeClaim = Invoke-TestApi `
        $Claimant.Client `
        "GET" `
        "/rooms/$RoomId"

    Assert-Test (
        $BeforeClaim.StatusCode -eq 404
    ) "Preview did not create membership or grant room read access"

    Write-Host "`n=== 5. CLAIMANT CLAIMS VACANT SLOT ===" -ForegroundColor Cyan

    $ClaimPayload = @{
        roomCode = $RoomCode
        displayName = "FE-3 Test Claimant"
        phoneNumber = "0911111111"
        phoneShareConsent = $false
        bankDestination = @{
            bankCode = "TEST-BANK-02"
            bankName = "Synthetic Test Bank Two"
            accountNumber = "223456789012"
            accountHolderName = "SECOND TEST ACCOUNT HOLDER"
        }
        termsAccepted = $true
    }

    $ClaimResponse = Invoke-TestApi `
        $Claimant.Client `
        "POST" `
        "/rooms/claim" `
        $ClaimPayload

    Assert-Test ($ClaimResponse.StatusCode -eq 201) "First valid claimant receives 201"

    $ClaimResult = $ClaimResponse.Body | ConvertFrom-Json

    Assert-Test ($ClaimResult.roomId -eq $RoomId) "Claim returns server-issued Room ID"
    Assert-Test ($ClaimResult.role -eq "BUYER") "Backend derives opposite role from SELLER creator"
    Assert-Test (-not [string]::IsNullOrWhiteSpace([string]$ClaimResult.joinedAt)) "Claim returns joined timestamp"

    Write-Host "`n=== 6. CLAIM CREATES MEMBERSHIP ===" -ForegroundColor Cyan

    $AfterClaim = Invoke-TestApi `
        $Claimant.Client `
        "GET" `
        "/rooms/$RoomId"

    Assert-Test ($AfterClaim.StatusCode -eq 200) "Successful claimant can read the room"

    Write-Host "`n=== 7. ROOM CODE CANNOT BE REUSED ===" -ForegroundColor Cyan

    $CompetitorPreview = Invoke-TestApi `
        $Competitor.Client `
        "POST" `
        "/rooms/lookup" `
        @{ roomCode = $RoomCode }

    Assert-Test ($CompetitorPreview.StatusCode -eq 404) "Consumed Room Code cannot be previewed again"

    $CompetitorClaim = Invoke-TestApi `
        $Competitor.Client `
        "POST" `
        "/rooms/claim" `
        $ClaimPayload

    Assert-Test ($CompetitorClaim.StatusCode -eq 404) "Second claimant cannot reuse consumed Room Code"

    $CompetitorRead = Invoke-TestApi `
        $Competitor.Client `
        "GET" `
        "/rooms/$RoomId"

    Assert-Test ($CompetitorRead.StatusCode -eq 404) "Competitor still has no room access"

    Write-Host "`nFE-3 PREVIEW + ONE-TIME CLAIM: PASS" -ForegroundColor Green
}
finally {
    foreach ($Session in @($Creator, $Claimant, $Competitor)) {
        $Session.Client.Dispose()
        $Session.Handler.Dispose()
    }
}