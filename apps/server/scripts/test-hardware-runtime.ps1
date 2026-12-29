# Local educational database only. Creates a persistent demo order/mission on UAV-01.
$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:3000'
$auth = $null
$missionId = $null
function Post($path, $body, $headers = @{}) {
    Invoke-RestMethod -TimeoutSec 60 -Method Post -Uri "$base$path" -ContentType 'application/json' -Headers $headers -Body ($body | ConvertTo-Json -Depth 10 -Compress)
}
function Read-Execution {
    Invoke-RestMethod -TimeoutSec 60 -Uri "$base/api/missions/$missionId/execution" -Headers $headers
}
function Send-Command($command, $revision, $extra = @{}) {
    $body = @{ commandId = [guid]::NewGuid().ToString(); command = $command; expectedRevision = $revision }
    foreach ($k in $extra.Keys) { $body[$k] = $extra[$k] }
    Post "/api/missions/$missionId/execution/commands" $body $headers
}
function Read-Device { Invoke-RestMethod -TimeoutSec 60 -Uri "$base/api/devices/uav-01" -Headers $headers }
function Expect-Conflict($command, $revision, $extra = @{}) {
    try { $null = Send-Command $command $revision $extra }
    catch { if ([int]$_.Exception.Response.StatusCode -eq 409) { return }; throw }
    throw "Expected 409 for $command"
}
function Wait-Flight($state, $seconds = 240) {
    $until = (Get-Date).AddSeconds($seconds)
    do {
        $e = Read-Execution
        if ($e.snapshot.flightState -eq $state) { return $e }
        if ($e.execution_status -and $e.execution_status -ne 'ACTIVE') { throw "Unexpected terminal execution: $($e.execution_status)" }
        Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $until)
    throw "Timed out waiting for $state"
}
try {
    $health = Invoke-RestMethod -TimeoutSec 60 -Uri "$base/health"
    if ($health.databaseName -ne 'uav_delivery_phase3_test' -or $health.backend -ne 'phase3-server') { throw 'Wrong backend/database' }
    $password = Read-Host 'Password for operator@example.invalid' -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
    try { $auth = Post '/api/auth/login' @{ email = 'operator@example.invalid'; password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $password.Dispose() }
    $headers = @{ Authorization = "Bearer $($auth.accessToken)" }
    $dev = Read-Device
    if ($dev.status -ne 'ONLINE' -or $dev.telemetry.schemaVersion -ne 2 -or $dev.telemetry.deviceMode -ne 'IDLE' -or $dev.telemetry.cargoLock -ne 'LOCKED' -or -not $dev.telemetry.imuReady -or $dev.hardwareFault -or [double]$dev.telemetry.batterySimPct -lt 90) { throw 'ESP32 must be ONLINE, v2, IDLE, LOCKED, IMU ready, ADC >=90 and no hardware fault. No order created.' }
    Start-Sleep -Seconds 2
    $allDrones = Invoke-RestMethod -TimeoutSec 60 -Uri "$base/api/drones" -Headers $headers
    $d = $allDrones | Where-Object { $_.id -eq 'uav-01' } | Select-Object -First 1
    if (-not $d -or $d.status -ne 'AVAILABLE' -or [double]$d.battery_pct -lt 90) { throw 'UAV-01 must be AVAILABLE with >=90% simulated battery. No order created.' }
    $missions = Invoke-RestMethod -TimeoutSec 60 -Uri "$base/api/missions" -Headers $headers
    if ($missions | Where-Object { $_.drone_id -eq 'uav-01' -and $_.status -in @('READY','IN_PROGRESS','PAUSED','RETURNING','INTERRUPTED') }) { throw 'Existing active UAV-01 mission; stop.' }
    $order = Post '/api/orders' @{deliveryPointId='point-a';weightKg=0.8} $headers
    Write-Host "Order: $($order.id)"
    $m = Post '/api/missions' @{orderId=$order.id;droneId='uav-01'} $headers
    $missionId = $m.id
    Write-Host "Mission: $missionId"
    $e = Read-Execution
    if ($e.mission_status -ne 'READY' -or $e.revision -ne 0) { throw 'Expected READY revision 0' }
    $start = @{commandId=[guid]::NewGuid().ToString();command='START';expectedRevision=0}
    $a = Post "/api/missions/$missionId/execution/commands" $start $headers
    $b = Post "/api/missions/$missionId/execution/commands" $start $headers
    if (-not $a.ok -or -not $b.replayed -or $a.revision -ne $b.revision -or $a.snapshot.missionId -ne $missionId) { throw 'START/replay failed' }
    Write-Host 'PASS: START and idempotency'
    $e = Wait-Flight 'EN_ROUTE'
    Expect-Conflict 'UNLOCK' $e.revision
    $e = Read-Execution
    $p = Send-Command 'PAUSE' $e.revision
    if ($p.snapshot.flightState -ne 'PAUSED') { throw 'PAUSE failed' }
    $r = Send-Command 'RESUME' $p.revision
    if ($r.snapshot.flightState -ne 'EN_ROUTE') { throw 'RESUME failed' }
    Write-Host 'PASS: PAUSE and RESUME'
    $e = Wait-Flight 'WAITING_FOR_HANDOVER'
    Expect-Conflict 'CONFIRM_HANDOVER' $e.revision @{success=$true}
    $e = Read-Execution
    $u = Send-Command 'UNLOCK' $e.revision
    if (-not $u.ok -or (Read-Device).telemetry.cargoLock -ne 'UNLOCKED') { throw 'UNLOCK not confirmed' }
    Expect-Conflict 'CONFIRM_HANDOVER' $u.revision @{success=$true}
    $l = Send-Command 'LOCK' $u.revision
    if (-not $l.ok -or (Read-Device).telemetry.cargoLock -ne 'LOCKED') { throw 'LOCK not confirmed' }
    Write-Host 'PASS: cargo ACK and telemetry; unsafe handover denied'
    $r = Send-Command 'CONFIRM_HANDOVER' $l.revision @{success=$true}
    if ($r.snapshot.orderStatus -ne 'DELIVERED') { throw 'Handover failed' }
    Write-Host 'PASS: confirmed handover'
    $e = Wait-Flight 'COMPLETED'
    if ($e.execution_status -ne 'COMPLETED' -or $e.mission_status -ne 'COMPLETED' -or $e.order_status -ne 'DELIVERED' -or $e.drone_status -ne 'AVAILABLE') { throw 'Final persisted state mismatch' }
    $dev = Read-Device
    if ($dev.hardwareFault -or $dev.telemetry.deviceMode -ne 'IDLE' -or $dev.telemetry.cargoLock -ne 'LOCKED' -or ($dev.telemetry.motorPwm | Where-Object { $_ -ne 0 })) { throw 'Final ESP32 state mismatch' }
    Write-Host "HARDWARE RUNTIME LIVE PASS | Mission=$missionId | Order=$($order.id)"
} catch {
    # Do not print request bodies or credentials. Keep mission ID for diagnosis.
    Write-Host "HARDWARE RUNTIME FAILED | Mission=$missionId | $($_.Exception.Message)"
    exit 1
} finally {
    if ($auth) { try { Post '/api/auth/logout' @{refreshToken=$auth.refreshToken} | Out-Null } catch { Write-Warning 'Logout failed; session may remain active.' } }
}
