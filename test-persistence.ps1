# Test Persistence - Data Volumes
# Sprint 4 Day 17: Verify data persists after container restart
# Tests MySQL, Redis, MongoDB, and RabbitMQ persistence

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "TEST PERSISTENCE - DATA VOLUMES" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

# Function to execute SQL in MySQL
function Invoke-MySQLCommand {
    param (
        [string]$Command,
        [string]$Container = "wlsb-mysql"
    )
    
    $result = docker exec $Container mysql -u root -proot_password -D wlsb_core -e "$Command" 2>&1
    return $result
}

# Function to execute Redis command
function Invoke-RedisCommand {
    param (
        [string]$Command,
        [string]$Container = "wlsb-redis"
    )
    
    $result = docker exec $Container redis-cli $Command 2>&1
    return $result
}

# Function to check container status
function Get-ContainerStatus {
    param ([string]$ContainerName)
    $status = docker ps --filter "name=$ContainerName" --format "{{.Status}}"
    return $status
}

Write-Host "[1] Verifying all datastores are running..." -ForegroundColor Yellow

$datastores = @("wlsb-mysql", "wlsb-redis", "wlsb-mongodb", "wlsb-rabbitmq")
$allRunning = $true

foreach ($ds in $datastores) {
    $status = Get-ContainerStatus $ds
    if ($status -match "healthy") {
        Write-Host "  OK - $ds is healthy" -ForegroundColor Green
    } else {
        Write-Host "  ERROR - $ds is not healthy: $status" -ForegroundColor Red
        $allRunning = $false
    }
}

if (!$allRunning) {
    Write-Host "`n[ERROR] Not all datastores are running. Start with: docker-compose up -d" -ForegroundColor Red
    exit 1
}

# ==========================================================
# TEST 1: MySQL Persistence
# ==========================================================
Write-Host "`n[2] Testing MySQL persistence..." -ForegroundColor Yellow

$testValue = Get-Random -Minimum 1000 -Maximum 9999
$testEmail = "persistence_test_$testValue@test.com"

Write-Host "  Creating test user in MySQL..." -ForegroundColor Gray
$insertResult = Invoke-MySQLCommand "INSERT INTO users (email, password_hash, role) VALUES ('$testEmail', 'test_hash', 'USER');"

if ($insertResult -match "ERROR") {
    Write-Host "  WARNING - Could not insert test user (table may not exist yet)" -ForegroundColor Yellow
    Write-Host "  Skipping MySQL test" -ForegroundColor Yellow
    $mysqlTestPassed = $false
} else {
    Write-Host "  OK - Test user created" -ForegroundColor Green
    
    Write-Host "  Verifying user exists before restart..." -ForegroundColor Gray
    $beforeRestart = Invoke-MySQLCommand "SELECT email FROM users WHERE email='$testEmail';"
    
    if ($beforeRestart -match $testEmail) {
        Write-Host "  OK - User found before restart" -ForegroundColor Green
        
        Write-Host "  Restarting MySQL container..." -ForegroundColor Yellow
        docker restart wlsb-mysql | Out-Null
        
        Write-Host "  Waiting for MySQL to be healthy..." -ForegroundColor Gray
        Start-Sleep -Seconds 5
        
        $maxWait = 30
        $waited = 0
        while ($waited -lt $maxWait) {
            $status = Get-ContainerStatus "wlsb-mysql"
            if ($status -match "healthy") {
                Write-Host "  OK - MySQL is healthy again ($waited seconds)" -ForegroundColor Green
                break
            }
            Start-Sleep -Seconds 2
            $waited += 2
            Write-Host "  ... waiting ($waited/$maxWait seconds)" -ForegroundColor Gray
        }
        
        Write-Host "  Verifying user exists after restart..." -ForegroundColor Gray
        Start-Sleep -Seconds 2
        $afterRestart = Invoke-MySQLCommand "SELECT email FROM users WHERE email='$testEmail';"
        
        if ($afterRestart -match $testEmail) {
            Write-Host "  SUCCESS - MySQL data persisted!" -ForegroundColor Green
            $mysqlTestPassed = $true
        } else {
            Write-Host "  FAILED - User not found after restart" -ForegroundColor Red
            $mysqlTestPassed = $false
        }
        
        # Cleanup
        Write-Host "  Cleaning up test data..." -ForegroundColor Gray
        Invoke-MySQLCommand "DELETE FROM users WHERE email='$testEmail';" | Out-Null
    } else {
        Write-Host "  FAILED - User not found before restart" -ForegroundColor Red
        $mysqlTestPassed = $false
    }
}

# ==========================================================
# TEST 2: Redis Persistence (AOF)
# ==========================================================
Write-Host "`n[3] Testing Redis persistence..." -ForegroundColor Yellow

$testKey = "persistence_test_$testValue"
$testRedisValue = "test_value_$testValue"

Write-Host "  Setting test key in Redis..." -ForegroundColor Gray
$setResult = Invoke-RedisCommand "SET $testKey $testRedisValue"

if ($setResult -match "OK") {
    Write-Host "  OK - Test key set" -ForegroundColor Green
    
    Write-Host "  Verifying key exists before restart..." -ForegroundColor Gray
    $beforeRestart = Invoke-RedisCommand "GET $testKey"
    
    if ($beforeRestart -match $testRedisValue) {
        Write-Host "  OK - Key found before restart" -ForegroundColor Green
        
        # Force Redis to save AOF
        Write-Host "  Forcing Redis to save AOF..." -ForegroundColor Gray
        Invoke-RedisCommand "BGREWRITEAOF" | Out-Null
        Start-Sleep -Seconds 2
        
        Write-Host "  Restarting Redis container..." -ForegroundColor Yellow
        docker restart wlsb-redis | Out-Null
        
        Write-Host "  Waiting for Redis to be healthy..." -ForegroundColor Gray
        Start-Sleep -Seconds 3
        
        $maxWait = 20
        $waited = 0
        while ($waited -lt $maxWait) {
            $status = Get-ContainerStatus "wlsb-redis"
            if ($status -match "healthy") {
                Write-Host "  OK - Redis is healthy again ($waited seconds)" -ForegroundColor Green
                break
            }
            Start-Sleep -Seconds 2
            $waited += 2
            Write-Host "  ... waiting ($waited/$maxWait seconds)" -ForegroundColor Gray
        }
        
        Write-Host "  Verifying key exists after restart..." -ForegroundColor Gray
        Start-Sleep -Seconds 2
        $afterRestart = Invoke-RedisCommand "GET $testKey"
        
        if ($afterRestart -match $testRedisValue) {
            Write-Host "  SUCCESS - Redis data persisted (AOF working)!" -ForegroundColor Green
            $redisTestPassed = $true
        } else {
            Write-Host "  FAILED - Key not found after restart" -ForegroundColor Red
            $redisTestPassed = $false
        }
        
        # Cleanup
        Write-Host "  Cleaning up test data..." -ForegroundColor Gray
        Invoke-RedisCommand "DEL $testKey" | Out-Null
    } else {
        Write-Host "  FAILED - Key not found before restart" -ForegroundColor Red
        $redisTestPassed = $false
    }
} else {
    Write-Host "  FAILED - Could not set test key" -ForegroundColor Red
    $redisTestPassed = $false
}

# ==========================================================
# TEST 3: Verify Volume Mounts
# ==========================================================
Write-Host "`n[4] Verifying Docker volume mounts..." -ForegroundColor Yellow

$volumes = @(
    @{Name="mysql_data"; Container="wlsb-mysql"; Mount="/var/lib/mysql"},
    @{Name="redis_data"; Container="wlsb-redis"; Mount="/data"},
    @{Name="mongodb_data"; Container="wlsb-mongodb"; Mount="/data/db"},
    @{Name="rabbitmq_data"; Container="wlsb-rabbitmq"; Mount="/var/lib/rabbitmq"}
)

$volumesOk = $true
foreach ($vol in $volumes) {
    $inspect = docker inspect $vol.Container --format '{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}}:{{.Destination}}{{end}}{{end}}' 2>&1
    
    if ($inspect -match $vol.Name -and $inspect -match $vol.Mount) {
        Write-Host "  OK - $($vol.Name) mounted at $($vol.Mount)" -ForegroundColor Green
    } else {
        Write-Host "  WARNING - $($vol.Name) mount verification failed" -ForegroundColor Yellow
        $volumesOk = $false
    }
}

# ==========================================================
# TEST 4: Verify Restart Policies
# ==========================================================
Write-Host "`n[5] Verifying restart policies..." -ForegroundColor Yellow

$containers = @("wlsb-mysql", "wlsb-redis", "wlsb-mongodb", "wlsb-rabbitmq", "wlsb-nginx")
$restartPoliciesOk = $true

foreach ($container in $containers) {
    $policy = docker inspect $container --format '{{.HostConfig.RestartPolicy.Name}}' 2>&1
    
    if ($policy -eq "unless-stopped") {
        Write-Host "  OK - $container has restart policy: unless-stopped" -ForegroundColor Green
    } else {
        Write-Host "  WARNING - $container has restart policy: $policy" -ForegroundColor Yellow
        $restartPoliciesOk = $false
    }
}

# ==========================================================
# Final Summary
# ==========================================================
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "TEST SUMMARY" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

Write-Host "`nPersistence Tests:" -ForegroundColor White
if ($mysqlTestPassed) {
    Write-Host "  [PASS] MySQL persistence (volume: mysql_data)" -ForegroundColor Green
} else {
    Write-Host "  [SKIP/FAIL] MySQL persistence" -ForegroundColor Yellow
}

if ($redisTestPassed) {
    Write-Host "  [PASS] Redis persistence (AOF + volume: redis_data)" -ForegroundColor Green
} else {
    Write-Host "  [FAIL] Redis persistence" -ForegroundColor Red
}

if ($volumesOk) {
    Write-Host "  [PASS] All volume mounts configured" -ForegroundColor Green
} else {
    Write-Host "  [WARN] Some volume mounts need verification" -ForegroundColor Yellow
}

if ($restartPoliciesOk) {
    Write-Host "  [PASS] All restart policies configured" -ForegroundColor Green
} else {
    Write-Host "  [WARN] Some restart policies need verification" -ForegroundColor Yellow
}

$allPassed = $mysqlTestPassed -and $redisTestPassed -and $volumesOk -and $restartPoliciesOk

if ($allPassed) {
    Write-Host "`nRESULT: ALL PERSISTENCE TESTS PASSED" -ForegroundColor Green
    Write-Host "  Data will survive container restarts" -ForegroundColor Green
} else {
    Write-Host "`nRESULT: SOME TESTS FAILED OR SKIPPED" -ForegroundColor Yellow
    Write-Host "  Review the output above for details" -ForegroundColor Yellow
}

Write-Host "`nVolume Management Commands:" -ForegroundColor Yellow
Write-Host "  List volumes:   docker volume ls" -ForegroundColor Gray
Write-Host "  Inspect volume: docker volume inspect mysql_data" -ForegroundColor Gray
Write-Host "  Remove volume:  docker volume rm mysql_data (WARNING: deletes data!)`n" -ForegroundColor Gray
