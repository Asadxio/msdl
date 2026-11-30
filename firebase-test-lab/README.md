# SUFFAH – Firebase Test Lab (Autonomous Robo Test Guide)

This directory contains the automated configuration and scripts for running **Google's Autonomous Robo Test** on the SUFFAH application (`com.madrasatussalikat.lilbanat`).

---

## 1. What is Firebase Test Lab Robo Test?

**Robo Test** is Google's autonomous AI/crawler testing service for Android apps.
Instead of writing complex end-to-end automation scripts:
- It launches your application on real physical devices (Pixel, Samsung, Xiaomi) in Google's cloud data centers.
- It analyzes the screen hierarchy, clicks buttons, enters text, tests layouts across screen sizes, and actively hunts for unhandled crashes, ANRs (App Not Responding), and layout overflows.
- At the end of the test, Google provides:
  1. **Full HD Screen Recording Video** of the crawling session.
  2. **Step-by-step Screenshots** of every screen visited.
  3. **Logcat & Crash Diagnostics** if any JavaScript or Java exception occurs.
  4. **Performance Metrics**: Memory usage, CPU spikes, and frame render times.
  5. **Accessibility Score**: Checks text contrast, tap target sizing, and label completeness.

---

## 2. Configured Credentials & Test Account

To allow Google's Robo crawler to automatically pass through authentication and crawl all inner student tabs (Courses, Sabaq Diary, Kutub-Khana, Recordings, Attendance, Fatawa):

| Field | Configured Value | Resource testID |
|---|---|---|
| **Email** | `playreview@suffah.edu` | `login-email-input` |
| **Password** | `SuffahReview@2026` | `login-password-input` |
| **Submit Button** | Click action | `login-submit-btn` |
| **Target Org** | `mslb-main` (Default Campus) | Scoped in Firestore |

---

## 3. How to Run (Two Methods)

### Method 1: Firebase Web Console (Recommended & Easiest — 3 Clicks)

1. Open your browser and go to the Firebase Console:
   👉 **`https://console.firebase.google.com/project/madrasa-app-50d6c/testlab`**
2. Click **"Run a test"** and select **"Robo"**.
3. **Upload APK**: Drag and drop your built release APK:
   `suffah-release-v50.apk`
4. Expand **"Advanced options"** ➔ **"Authentication credentials"** (or Robo Directives):
   - **Username / Email**: `playreview@suffah.edu`
   - **Password**: `SuffahReview@2026`
   - **Username Resource**: `login-email-input`
   - **Password Resource**: `login-password-input`
   - **Submit Resource**: `login-submit-btn`
5. Select target devices (e.g. Google Pixel 6 / 7, Samsung Galaxy S23, Android 11, 12, 13, 14).
6. Click **"Start Test"**.
7. In 5–10 minutes, view live crawling videos and reports!

---

### Method 2: Command Line via PowerShell (`run_test_lab.ps1`)

If you have `gcloud` authenticated on your machine:

```powershell
# Run with default auto-detected APK and 3-device matrix:
.\firebase-test-lab\run_test_lab.ps1

# Or specify a custom APK path:
.\firebase-test-lab\run_test_lab.ps1 -ApkPath "C:\path\to\your-app.apk"
```

The script will automatically configure project `madrasa-app-50d6c`, dispatch the matrix (Google Pixel 6, Pixel 5 Arabic RTL, and Samsung Galaxy S23), and link you directly to the live Firebase Console execution.

---

## 4. Files in this Directory

- `robo_script.json`: Recorded Robo script format for automated login.
- `robo_directives.json`: Directives definition for form automation.
- `run_test_lab.ps1`: Automated execution wrapper using `gcloud firebase test android run`.
- `README.md`: This reference document.
