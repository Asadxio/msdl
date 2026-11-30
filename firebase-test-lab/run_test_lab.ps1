# SUFFAH – Firebase Test Lab Autonomous Robo Test Execution Script
# Runs Google's Robo Test crawler across multiple real physical Android devices.

param(
    [string]$ApkPath = "",
    [string]$ProjectId = "madrasa-app-50d6c",
    [int]$TimeoutSec = 300,
    [switch]$UseScript = $false
)

Write-Host "==========================================================" -ForegroundColor Green
Write-Host "   SUFFAH Digital Madrasa - Firebase Test Lab (Robo Test)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green

# 1. Locate release APK
if (-not $ApkPath) {
    $possiblePaths = @(
        "$PSScriptRoot\..\suffah-release-v50.apk",
        "$PSScriptRoot\..\mslb-release-v50.apk",
        "$PSScriptRoot\..\release_apk\suffah-release-v50.apk",
        "$PSScriptRoot\..\frontend\android\app\build\outputs\apk\release\app-release.apk"
    )

    foreach ($path in $possiblePaths) {
        if (Test-Path $path) {
            $ApkPath = (Resolve-Path $path).Path
            break
        }
    }
}

if (-not $ApkPath -or (-not (Test-Path $ApkPath))) {
    Write-Host "`n[!] No built APK found automatically." -ForegroundColor Yellow
    Write-Host "Please build the APK first using:" -ForegroundColor Cyan
    Write-Host "   .\scripts\build_local_release.ps1" -ForegroundColor White
    Write-Host "Or specify the path with -ApkPath <path-to-apk>" -ForegroundColor White
    exit 1
}

$apkItem = Get-Item $ApkPath
Write-Host "`n[✓] Using Target APK: $($apkItem.FullName)" -ForegroundColor Cyan
Write-Host "    Size: $([math]::Round($apkItem.Length / 1MB, 2)) MB" -ForegroundColor Gray
Write-Host "    Firebase Project: $ProjectId" -ForegroundColor Cyan
Write-Host "    Crawler Timeout: $TimeoutSec seconds" -ForegroundColor Gray

# 2. Check gcloud CLI
$gcloudInstalled = Get-Command "gcloud" -ErrorAction SilentlyContinue
if (-not $gcloudInstalled) {
    Write-Host "`n[!] gcloud CLI is not found on PATH." -ForegroundColor Yellow
    Write-Host "You can still run this test via the Firebase Web Console:" -ForegroundColor Green
    Write-Host "  1. Open: https://console.firebase.google.com/project/$ProjectId/testlab"
    Write-Host "  2. Drag and drop: $($apkItem.FullName)"
    Write-Host "  3. In 'Robo directives', add:"
    Write-Host "     - login-email-input: playreview@suffah.edu"
    Write-Host "     - login-password-input: SuffahReview@2026"
    Write-Host "     - Click: login-submit-btn"
    exit 0
}

# 3. Configure gcloud project
Write-Host "`nConfiguring gcloud project to $ProjectId..." -ForegroundColor Gray
gcloud config set project $ProjectId --quiet

# 4. Formulate Test Matrix Command
$roboScriptFile = "$PSScriptRoot\robo_script.json"
$deviceMatrix = @(
    "--device", "model=bluejay,version=32,locale=en,orientation=portrait",  # Pixel 6a, Android 12L
    "--device", "model=redfin,version=30,locale=ar,orientation=portrait"    # Pixel 5, Android 11 (Arabic RTL)
)

$roboDirectives = "text:login-email-input=playreview@suffah.edu,text:login-password-input=SuffahReview@2026,click:login-submit-btn="

Write-Host "`nDispatching autonomous test matrix to Google Cloud Test Lab..." -ForegroundColor Green

if ($UseScript -and (Test-Path $roboScriptFile)) {
    Write-Host "Using recorded Robo Script: $roboScriptFile" -ForegroundColor Gray
    gcloud firebase test android run `
        --type robo `
        --app $ApkPath `
        --robo-script $roboScriptFile `
        --timeout "${TimeoutSec}s" `
        --project $ProjectId `
        @deviceMatrix
} else {
    Write-Host "Using Robo Directives (Authentication crawl):" -ForegroundColor Gray
    Write-Host "  $roboDirectives" -ForegroundColor DarkGray
    gcloud firebase test android run `
        --type robo `
        --app $ApkPath `
        --robo-directives $roboDirectives `
        --timeout "${TimeoutSec}s" `
        --project $ProjectId `
        @deviceMatrix
}

Write-Host "`n[✓] Test dispatch command finished." -ForegroundColor Green
Write-Host "To view real-time live test progress, full HD videos, and crash diagnostics:" -ForegroundColor Cyan
Write-Host "https://console.firebase.google.com/project/$ProjectId/testlab" -ForegroundColor White
