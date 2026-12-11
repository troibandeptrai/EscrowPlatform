$ErrorActionPreference = "Stop"

$BaseUrl = "http://127.0.0.1:4000/api/v1"
Add-Type -AssemblyName System.Net.Http

function New-TestApiSession {
    $Jar = [System.Net.CookieContainer]::new()
    $Handler = [System.Net.Http.HttpClientHandler]::new()
    $Handler.CookieContainer = $Jar
    $Handler.UseCookies = $true
    $Client = [System.Net.Http.HttpClient]::new($Handler)

    return @{
        Client = $Client
        Handler = $Handler
        CookieJar = $Jar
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
        $Json = ConvertTo-Json -InputObject $Payload -Depth 10 -Compress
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
        throw $Message
    }

    Write-Host "PASS: $Message" -ForegroundColor Green
}

$UserA = New-TestApiSession
$UserB = New-TestApiSession

try {
    Write-Host "`n=== 1. BACKEND HEALTH ===" -ForegroundColor Cyan
    $Health = Invoke-TestApi $UserA.Client "GET" "/health"
    Assert-Test ($Health.StatusCode -eq 200) "Health endpoint returns 200"

    Write-Host "`n=== 2. CREATE USER SESSION ===" -ForegroundColor Cyan
    $IdentityA = Invoke-TestApi $UserA.Client "POST" "/identity"
    Assert-Test ($IdentityA.StatusCode -eq 201) "User A identity created"

    $IdentityB = Invoke-TestApi $UserB.Client "POST" "/identity"
    Assert-Test ($IdentityB.StatusCode -eq 201) "User B identity created"

    $CookieA = $UserA.CookieJar.GetCookies([Uri]"http://127.0.0.1:4000") |
        Where-Object { $_.Name -eq "escrow_session" } |
        Select-Object -First 1

    Assert-Test ($null -ne $CookieA -and $CookieA.HttpOnly) "User A session uses HttpOnly cookie"

    Write-Host "`n=== 3. CREATE ROOM ===" -ForegroundColor Cyan

    $CreatePayload = @{
        role = "BUYER"
        amount = 1250000
        title = "FE-2 integration test room"
        description = "Room created by the FE-2 API integration test."
        deliveryConditions = "Seller provides the agreed item."
        deliveryPeriodHours = 48
        inspectionPeriodHours = 24
        additionalTerms = "Integration test only."
        displayName = "FE-2 Test Buyer"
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
        $UserA.Client `
        "POST" `
        "/rooms" `
        $CreatePayload

    Assert-Test ($CreatedResponse.StatusCode -eq 201) "POST /rooms returns 201"

    $CreatedRoom = $CreatedResponse.Body | ConvertFrom-Json

    Assert-Test (
        $CreatedRoom.roomId -match '^room_[0-9a-fA-F-]{36}$'
    ) "Room ID is server-issued UUID format"

    Assert-Test (
        $CreatedRoom.roomCode -match '^LP-[A-Za-z0-9]{5}$'
    ) "Room Code is server-issued and valid"

    $RoomId = [string]$CreatedRoom.roomId
    Write-Host "Created Room ID: $RoomId"
    Write-Host "Room Code: $($CreatedRoom.roomCode)"

    Write-Host "`n=== 4. LIST ROOMS ===" -ForegroundColor Cyan

    $ListResponse = Invoke-TestApi $UserA.Client "GET" "/rooms"
    Assert-Test ($ListResponse.StatusCode -eq 200) "GET /rooms returns 200"

    $ListedRooms = @($ListResponse.Body | ConvertFrom-Json)
    $ListedRoom = $ListedRooms |
        Where-Object { $_.roomId -eq $RoomId } |
        Select-Object -First 1

    Assert-Test ($null -ne $ListedRoom) "Created room appears in the member room list"
    Assert-Test ($ListedRoom.role -eq "BUYER") "List response returns participant role"
    Assert-Test ($ListedRoom.amount -eq 1250000) "List response returns declared amount"
    Assert-Test ($ListedRoom.terms.title -eq $CreatePayload.title) "List response includes validated terms"
    Assert-Test (-not [string]::IsNullOrWhiteSpace([string]$ListedRoom.setupExpiresAt)) "List response includes setup expiry"
    Assert-Test ($ListedRoom.roomCode -eq $CreatedRoom.roomCode) "Active Room Code is visible to its member"

    Write-Host "`n=== 5. ROOM DETAIL ===" -ForegroundColor Cyan

    $DetailResponse = Invoke-TestApi `
        $UserA.Client `
        "GET" `
        "/rooms/$RoomId"

    Assert-Test ($DetailResponse.StatusCode -eq 200) "Member can read room detail"

    $Detail = $DetailResponse.Body | ConvertFrom-Json

    Assert-Test ($Detail.roomId -eq $RoomId) "Detail returns the requested Room ID"
    Assert-Test ($Detail.amount -eq 1250000) "Detail returns authoritative amount"
    Assert-Test ($Detail.terms.title -eq $CreatePayload.title) "Detail returns room terms"
    Assert-Test ($Detail.roomCode -eq $CreatedRoom.roomCode) "Detail returns active Room Code"
    Assert-Test (-not [string]::IsNullOrWhiteSpace([string]$Detail.setupExpiresAt)) "Detail returns server expiry timestamp"

    Write-Host "`n=== 6. MEMBERSHIP AUTHORIZATION ===" -ForegroundColor Cyan

    $NonMemberResponse = Invoke-TestApi `
        $UserB.Client `
        "GET" `
        "/rooms/$RoomId"

    Assert-Test (
        $NonMemberResponse.StatusCode -eq 404
    ) "Non-member receives generic 404 for room detail"

    $NonMemberListResponse = Invoke-TestApi $UserB.Client "GET" "/rooms"
    Assert-Test ($NonMemberListResponse.StatusCode -eq 200) "Non-member room list is accessible"

    $NonMemberRooms = @($NonMemberListResponse.Body | ConvertFrom-Json)
    $LeakedRoom = $NonMemberRooms |
        Where-Object { $_.roomId -eq $RoomId } |
        Select-Object -First 1

    Assert-Test ($null -eq $LeakedRoom) "Room is not disclosed in another principal's list"

    Write-Host "`nFE-2 ROOM CREATE + READ + AUTHORIZATION: PASS" -ForegroundColor Green
}
finally {
    $UserA.Client.Dispose()
    $UserA.Handler.Dispose()
    $UserB.Client.Dispose()
    $UserB.Handler.Dispose()
}