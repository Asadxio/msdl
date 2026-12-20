# SUFFAH — Owner Decisions Register (Required Before Transformation Execution)

Each item below represents a product, institutional, legal, or business policy decision that engineering cannot infer safely without founder sign-off.

---

### OD-01 — Primary Positioning & Navigation Priority
- **Context:** SUFFAH serves both **B2C Everyday Muslims (23 Free Daily Tools, no login)** and **B2B Madrasas (Courses, Live Classes, Hifz, Fees)**.
- **Decision Needed:** Confirm the post-launch primary brand shell hierarchy:
  - *Option A (Recommended):* Dual-Identity Shell — Unauthenticated opens directly to sleek **Daily Deen Hub**; Authenticated enrolled students open to **Madrasa Campus Home** with 1-tap switcher to **Deen Tools**.
  - *Option B:* Madrasa-First Shell (require institutional selection early, keeping Tools secondary).

### OD-02 — Parent / Guardian Read-Only Portal vs Student-Phone Model
- **Context:** Currently parents have no separate account role — they inspect kids' attendance/Hifz/fees either on the student's phone or via Mudir WhatsApp exports.
- **Decision Needed:** Should P3 add a **read-only Guardian role** (separate linked UID showing Attendance, Sabaq Diary, Timetable, Report Cards, and Fee Invoices without entering live/chat rooms), or keep WhatsApp digest summaries only?

### OD-03 — Regional Language Scope (Kannada & Hindi vs English/Urdu/Arabic Only)
- **Context:** Prompt asked to audit English, Arabic, Urdu, and **Kannada** typography; currently `LanguageContext.tsx` supports ONLY `en`, `ur`, `roman_ur`, `ar` (`0` Kannada strings, `0` Hindi Devanagari strings).
- **Decision Needed:** Do you want **Kannada (`kn`)** and **Hindi (`hi`)** officially translated and bundled (`NotoSansKannada` / `NotoSansDevanagari`), OR stay focused on `English + Roman Urdu + Urdu (Nastaliq) + Arabic` for v2.0?

### OD-04 — Deprecating Legacy Hardcoded MSLB Course Pricing Defaults
- **Context:** `createRazorpayOrder.ts:88-113` and `DataContext.tsx:46-81` still contain hardcoded `STANDARD_COURSE_FEES` (`rabiya: 500`, `mubaligha: 300`, `urdu: 100`, default `500`) specifically for `mslb-main`.
- **Decision Needed:** Approve migrating MSLB course fees strictly onto Firestore `courses/{courseId}.course_fee` docs and deleting hardcoded server/client title lookup tables? *(Requires verifying all active live MSLB courses in Firestore have explicit `course_fee` set first.)*

### OD-05 — Retiring Social "Status / Stories" (`status.tsx`) & Legacy Standalone Endpoints
- **Context:** The app currently includes WhatsApp-style expiring status stories (`status.tsx`, `status-player.ts`, `createStatusCheck`, `reactToStatus`) alongside structured institutional Announcements & Timetables.
- **Decision Needed:** Should social Status/Stories be **retired/merged** into clean Institutional Noticeboards (reducing moderation overhead and maintaining austere campus tone), or retained?

### OD-06 — Purdah Recording Distribution Policy (`getDownloadURL` vs Streaming-Only)
- **Context:** Currently uploaded Dars recordings and older files carry downloadable/copyable storage URLs (`recordings.tsx`). Short-lived signed URLs protect Purdah, **while** offline caching saves encrypted/app-private copies inside Android sandbox storage (`allowBackup: false`).
- **Decision Needed:** Confirm strict **In-App Streaming + App-Sandboxed Offline Only** policy for sisters' Dars audio (disabling OS external browser playback / public link sharing cleanly)?

### OD-07 — Mandatory FiQH Review Sign-Off for `Taharat Tracker` & `Wirasat` Calculators
- **Context:** Repo literally contains an outstanding root file `SUFFAH_TAHARAT_SCHOLARLY_REVIEW_REQUIRED.md`, and religious calculators (`taharatCalculator.ts`, `wirasatService.ts`, `zakatService.ts`) impact obligatory acts of worship (*Salah*, *Ghusl*, *Inheritance*).
- **Decision Needed:** Before marketing widely, nominate a qualified **Dar-ul-Iftaa Mufti / Alima** to sign off formally on edge cases in Hanafi Haiz/Nifas/Tuhr calculation and Wirasat heirs logic (or label tools clearly as `"Educational Reference — Consult Scholar for Complex Cases"`).

### OD-08 — Quran Roman Urdu Translation Source Ownership & Licensing
- **Context:** `quranApi.ts:36` currently pulls Roman Urdu from `quran-roman-translation.blogspot.com`, while Arabic + Urdu Kanzul Iman come from `api.alquran.cloud` and `api.quran.com`.
- **Decision Needed:** Confirm licensing/permission for all translations shown (especially Roman Urdu & Urdu Kanzul Iman / Tafsir) and authorize hosting a static versioned JSON copy on Firebase Hosting (`suffah.nooreharam.com/cdn/...`) for reliability.

### OD-09 — SaaS Institutional Monetization Rules & Reminder Cadence
- **Context:** Currently all new Madrasas launch with full features unlocked and receive a reminder modal (`MadrasaFeeReminderModal`) until activated by Super Admin, with `₹0` commission on student fees.
- **Decision Needed:** Finalize institutional pricing tiers (e.g., per-student monthly slab vs flat annual/monthly campus plan) and exact grace/reminder thresholds before paid marketing campaigns begin.

### OD-10 — Cleanup of Legacy Python `backend/` Directory & Root Clutter
- **Context:** Repository root contains an entire FastAPI/Python directory (`backend/server.py`, `backend/ai/*`, `123` Python files, `mslb-release-v50.apk`, `45` historical phase `.md` reports) and a mismatched root `package.json` (`expo ^56`).
- **Decision Needed:** Approve archiving old reports to `docs/archive/`, deleting legacy binary APKs & unused root Python server scripts (if Railway FastAPI server is retired in favor of 100% Firebase Cloud Functions), and unifying workspace scripts cleanly.

### OD-11 — Google Maps API Key vs OpenStreetMap Strategy for Nearby Masjids
- **Context:** `frontend/app.json:60` embeds a Google Maps Android API key and depends on `react-native-maps`, while `masjidFinderService.ts` exclusively calls free OSM Overpass + Nominatim and launches external Google Maps intents (`https://www.google.com/maps/dir/...`).
- **Decision Needed:** Approve uninstalling `react-native-maps` and removing the embedded Google Maps API key cleanly (saving APK size and quota risk), OR confirm budget for in-app Google Places/Maps rendering.

### OD-12 — Founder Account Migration to Custom Claims + Mandatory 2FA/MFA
- **Context:** Founder accounts (`sumraftm@gmail.com`, `xioasad@gmail.com`) currently hold hardcoded super-admin email/UID bypasses in `firestore.rules` and `storage.rules` (including email-verification bypass).
- **Decision Needed:** Authorize migrating super-admin privileges to hardware/TOTP MFA-protected Firebase Auth Custom Claims (`super_admin: true`) cleanly before scaling onboarding.
