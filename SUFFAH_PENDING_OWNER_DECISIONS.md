# SUFFAH – Pending Owner Decisions & Production Action Items

**Repository:** `Asadxio/msdl`  
**Branch:** `remediation/master-quality`  
**Status:** Local remediation & automated verification executed; production deployment and external policy items below await explicit Owner action/authorization.

---

## 1. Production Firebase Deployment Approval (Intentional Hold)
In accordance with safety rules, **zero production Firebase changes** were executed:
- **`firestore.rules`:** Fixed AST expression limits (`canReadLiveClassDataNormalized`), scalar `organization_id` live-class chat creation (`WS13`), `R2-01`/`R2-03` string compatibility, and public `certificate_verifications` rules parity.
- **`database.rules.json`:** Enforced participant-only read receipts (`read_by/$uid`), soft-deletes (`deleted_for/$uid`), reactions (`reactions/$uid`), and immutable `sender_id` validation (`WS05`).
- **`functions/`:** Unified `60%` quiz pass threshold and `certificate_verifications` ledger issuance in [submitQuiz.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/quiz/submitQuiz.ts), and removed manual signature lines from [generateCertificate.ts](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/functions/src/certificates/generateCertificate.ts).

**Owner Action Needed (when ready to release):**
```bash
firebase deploy --only firestore:rules,database,functions
```

---

## 2. Scholarly Fiqh Review for Taharat Rules (`WS09`)
Disputed Hanafi Fiqh boundaries (maximum/minimum Hayd `10d/3d`, minimum Tuhr `15d`, maximum Nifas `40d`, and habit reversion during extended bleeding) were intentionally preserved unchanged.

**Owner Action Needed:**  
Review [SUFFAH_TAHARAT_SCHOLARLY_REVIEW_REQUIRED.md](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/SUFFAH_TAHARAT_SCHOLARLY_REVIEW_REQUIRED.md) with a qualified Mufti / Alimah faculty board and confirm in writing whether any edge-case Istihaza habit-reversion rules should be added in a dedicated future release.

---

## 3. Google Maps API Key Security Hardening (`frontend/app.json`)
`frontend/app.json` (`expo.android.config.googleMaps.apiKey`) contains a static Android Maps SDK API key checked into source control *(literal value omitted for security)*.
- Nearby Masjids (`WS07`) was engineered to use **zero-cost OpenStreetMap** Overpass, Nominatim, and Photon APIs without Google Places billing.
- For Android native `<MapView>` tiles:

**Owner Action Needed:**
1. In Google Cloud Console -> Credentials -> Android Maps API Key, apply **Android App Restrictions** locked specifically to package `com.madrasatussalikat.lilbanat` and your Play Store / Upload Keystore SHA-1 certificate fingerprint.
2. Restrict the key strictly to **Maps SDK for Android** (keeping Places/Directions APIs disabled so zero unexpected billing accrues).
3. Rotate the key and inject via EAS / CI environment config (`app.config.js` / EAS Secrets) if repo visibility or contributor access changed.

---

## 4. Credential & Production Secret Hygiene
Confirm via Firebase CLI & Secret Manager prior to production rollout:
- Agora App Certificate (`AGORA_APP_CERTIFICATE`) and Razorpay Key Secret (`RAZORPAY_KEY_SECRET`) reside exclusively in Firebase Cloud Functions secrets (zero private secrets exist in `frontend/`).
- Rotate any credentials previously exposed in local CI scripts or developer backups.

---

## 5. Physical Device Matrix QA (3-Device Matrix & Store Release Signing)
At the time of Phase 5 execution, `adb devices -l` reported zero connected physical Android devices.

**Owner / QA Action Needed on Physical Hardware:**
1. Verify Agora live-class multi-participant audio/chat & recording Purdah flow on 3 physical Android devices (Teacher + Student 1 + Student 2).
2. Verify Universal Share Studio (`WS02`) `1080×1350` PNG generation via WebView Canvas into WhatsApp, Instagram, Telegram, and Facebook.
3. Verify offline background Quran/Prayer notifications (`WS01`, `WS04`, `WS09`), UPI payment checkout (`WS03`), and release keystore APK/AAB signing prior to Play Store upload.
