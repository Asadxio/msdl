# Map short virtual drive X: to bypass Windows MAX_PATH (260 char) limit for CMake/Ninja
if (!(Test-Path "X:\")) {
    subst X: "C:\Users\xioas\.gemini\antigravity\scratch\msdl"
}

$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-17.0.21.21-hotspot"
if (!(Test-Path $env:JAVA_HOME)) {
    $possibleJdks = Get-ChildItem "C:\Program Files\Microsoft" -Filter "jdk-17*" -ErrorAction SilentlyContinue
    if ($possibleJdks) {
        $env:JAVA_HOME = $possibleJdks[0].FullName
    }
}
$env:ANDROID_HOME = "C:\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

Write-Host "JAVA_HOME: $env:JAVA_HOME"
Write-Host "ANDROID_HOME: $env:ANDROID_HOME"

Set-Location "X:\frontend\android"
Write-Host "Working Directory: $(Get-Location)"

# Keep .cxx cache for fast incremental builds unless clean is requested
# if (Test-Path "app\.cxx") {
#     Remove-Item -Recurse -Force "app\.cxx" -ErrorAction SilentlyContinue
# }

# Remove existing release apk & aab to ensure fresh build verification
if (Test-Path "app\build\outputs\apk\release\app-release.apk") {
    Remove-Item -Force "app\build\outputs\apk\release\app-release.apk" -ErrorAction SilentlyContinue
}
if (Test-Path "app\build\outputs\bundle\release\app-release.aab") {
    Remove-Item -Force "app\build\outputs\bundle\release\app-release.aab" -ErrorAction SilentlyContinue
}

# Remove manual/stale index.android.bundle in src/main/assets to avoid AGP duplicate asset collision
if (Test-Path "app\src\main\assets\index.android.bundle") {
    Remove-Item -Force "app\src\main\assets\index.android.bundle" -ErrorAction SilentlyContinue
}

# Clean compressed_assets intermediate cache
if (Test-Path "app\build\intermediates\compressed_assets") {
    Remove-Item -Recurse -Force "app\build\intermediates\compressed_assets" -ErrorAction SilentlyContinue
}

Write-Host "Starting Gradle assembleRelease (APK only as requested)..."
.\gradlew.bat assembleRelease --daemon --build-cache

$apkSource = "X:\frontend\android\app\build\outputs\apk\release\app-release.apk"
$aabSource = "X:\frontend\android\app\build\outputs\bundle\release\app-release.aab"

if (Test-Path $apkSource) {
    $apkItem = Get-Item $apkSource
    Write-Host "Build Successful! APK size: $($apkItem.Length) bytes, timestamp: $($apkItem.LastWriteTime)"
    
    $targetLocal = "C:\Users\xioas\.gemini\antigravity\scratch\msdl\suffah-release-v50.apk"
    Copy-Item $apkSource $targetLocal -Force
    Copy-Item $apkSource "C:\Users\xioas\.gemini\antigravity\scratch\msdl\mslb-release-v50.apk" -Force
    Copy-Item $apkSource "X:\web\suffah-release-v50.apk" -Force

    # Automatically copy to Google Drive if available (non-blocking)
    try {
        $googleDriveReleases = "G:\My Drive\MSLB_App_Releases"
        if (Test-Path "G:\My Drive") {
            if (!(Test-Path $googleDriveReleases)) {
                New-Item -ItemType Directory -Path $googleDriveReleases -Force | Out-Null
            }
            Copy-Item $apkSource "$googleDriveReleases\suffah-app-latest.apk" -Force -ErrorAction SilentlyContinue
            Copy-Item $apkSource "$googleDriveReleases\suffah-app-v1.0.13-b50.apk" -Force -ErrorAction SilentlyContinue
            Copy-Item $apkSource "$googleDriveReleases\mslb-app-latest.apk" -Force -ErrorAction SilentlyContinue
            Write-Host "✓ Copied APK to Google Drive: $googleDriveReleases\suffah-app-latest.apk"
        }
    } catch {
        Write-Warning "Google Drive copy skipped: $_"
    }
    
    $hash = Get-FileHash -Algorithm SHA256 $apkSource
    Write-Host "APK SHA-256: $($hash.Hash)"
} else {
    Write-Error "Gradle build finished but app-release.apk was not found!"
}

if (Test-Path $aabSource) {
    $aabItem = Get-Item $aabSource
    Write-Host "AAB Bundle Successful! AAB size: $($aabItem.Length) bytes, timestamp: $($aabItem.LastWriteTime)"
    Copy-Item $aabSource "C:\Users\xioas\.gemini\antigravity\scratch\msdl\suffah-release-v50.aab" -Force
    Copy-Item $aabSource "C:\Users\xioas\.gemini\antigravity\scratch\msdl\app-release.aab" -Force
    
    $aabHash = Get-FileHash -Algorithm SHA256 $aabSource
    Write-Host "AAB SHA-256: $($aabHash.Hash)"
}

# Cleanly unmap virtual drive X: and return to original directory
Set-Location "C:\Users\xioas\.gemini\antigravity\scratch\msdl"
if (Test-Path "X:\") {
    subst X: /D
    Write-Host "Cleanly unmapped virtual drive X:"
}
