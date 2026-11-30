# Logcat Analyzer for Suffah Madrasa App
param(
    [int]$Lines = 300,
    [switch]$ErrorsOnly
)

$adb = "C:\Users\xioas\AppData\Local\Android\Sdk\platform-tools\adb.exe"
$pkg = "com.madrasatussalikat.lilbanat"

# Get current PID
$pidStr = & $adb shell pidof $pkg 2>$null
if (-not $pidStr) {
    Write-Host "[WARNING] Package $pkg is not currently running on device." -ForegroundColor Yellow
    exit 0
}

$pidNum = $pidStr.Trim().Split(" ")[0]
Write-Host "=== SUFFAH APP LIVE MONITOR (PID: $pidNum) ===" -ForegroundColor Cyan

# Fetch logcat for PID
$logs = & $adb logcat --pid=$pidNum -d -t $Lines

$crashes = @()
$errors = @()
$warnings = @()
$jsLogs = @()

foreach ($line in $logs) {
    if ($line -match "FATAL EXCEPTION" -or $line -match "AndroidRuntime: E" -or $line -match "SIGSEGV") {
        $crashes += $line
    }
    elseif ($line -match " E " -or $line -match "ReactNativeJS:.*Error") {
        # Filter out harmless noise like legacy OpenGL legacy jank unless requested
        if ($line -notmatch "JankTracker::calculateLegacyJank") {
            $errors += $line
        }
    }
    elseif ($line -match " W " -or $line -match "ReactNativeJS:.*Warn") {
        $warnings += $line
    }
    elseif ($line -match "ReactNativeJS:") {
        $jsLogs += $line
    }
}

Write-Host "`n--- [1] CRITICAL CRASHES & FATALS ($($crashes.Count)) ---" -ForegroundColor Red
if ($crashes.Count -gt 0) {
    $crashes | Select-Object -Last 10 | ForEach-Object { Write-Host $_ -ForegroundColor Red }
} else {
    Write-Host "None detected. (App stable)" -ForegroundColor Green
}

Write-Host "`n--- [2] APPLICATION ERRORS & EXCEPTIONS ($($errors.Count)) ---" -ForegroundColor Yellow
if ($errors.Count -gt 0) {
    $errors | Select-Object -Last 15 | ForEach-Object { Write-Host $_ -ForegroundColor Yellow }
} else {
    Write-Host "None detected." -ForegroundColor Green
}

if (-not $ErrorsOnly) {
    Write-Host "`n--- [3] JS / REACT-NATIVE EVENT LOGS ($($jsLogs.Count)) ---" -ForegroundColor Gray
    if ($jsLogs.Count -gt 0) {
        $jsLogs | Select-Object -Last 15 | ForEach-Object { Write-Host $_ -ForegroundColor Gray }
    }
}
