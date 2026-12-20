# SUFFAH — Technology & Architecture Audit (Phase 4)

## 1. Frontend Architecture Evaluation

### 1.1 Expo & React Native Foundation
- **Current Stack:** Expo `~54.0.35`, React `19.1.0`, React Native `0.81.5`, Expo Router `~6.0.24`, TypeScript `~5.9.3`, Hermes JS Engine (`frontend/package.json`).
- **Assessment:** Solid modern baseline. Should **REMAIN**.
- **`VERIFIED DEFECT` — Root `package.json` Version Pollution:** Root `package.json` declares `"expo": "^56.0.12"`, `"typescript": "~6.0.3"`, `"@types/react": "~19.2.14"`, `"node-pty": "^1.1.0"`. Having two incompatible Expo/TypeScript root trees invites lockfile drift and confusing IDE/CLI resolution.

### 1.2 Expo Router Structure (`113` Route Files)
- **`VERIFIED DEFECT` — Hidden Tab Abuse & Alias Route Sprawl:**
  - `frontend/app/(tabs)/_layout.tsx` mounts **12** `<Tabs.Screen>` definitions where **7 are hidden (`href: null`)** (`notifications`, `teachers`, `library`, `quiz`, `attendance`, `progress`, `certificate`).
  - `frontend/app/more/*` duplicates `(tabs)/*` via 1-line re-export wrappers (`more/attendance/index.tsx`, `more/teachers/index.tsx`, `more/quiz/index.tsx`, `more/library/index.tsx`, `more/applications/islamic-dashboard.tsx`).
  - `register-madrasa.tsx` and `onboarding/start-madrasa.tsx` provide competing campus-creation entry points.

### 1.3 Monolithic Screen & Component Anti-Pattern
- Top screens exceed maintainability thresholds (`about.tsx` `3,758` lines; `live-class/[id].tsx` `3,651`; `chat/[id].tsx` `3,234`; `course/[id].tsx` `3,180`; `payment.tsx` `3,109`; `admin/manage-academics.tsx` `2,985`; `TeacherDashboard.tsx` `2,712`; `recordings.tsx` `2,414`; `settings.tsx` `2,338`).
- **TypeScript Strictness Bypass:** `tsconfig.json` enables `"strict": true`, yet **`422` occurrences of `as any`** bypass type guarantees across screens and libs.

### 1.4 State & Server State Architecture (`DataContext.tsx` & `AuthContext.tsx`)
- **`ARCHITECTURAL RISK` — 1,391-Line God Context (`frontend/context/DataContext.tsx`):**
  - Holds 10+ collections (`courses`, `teachers`, `books`, `modules`, `lessons`, `assignments`, `submissions`, `lessonProgress`, `userEnrollments`) plus loading/error/cursor state in a single `DataContext` value. Any progress mutation or curriculum fetch triggers re-renders across every component calling `useData()`.
  - `DataContext.tsx:46-81` embeds hardcoded legacy MSLB `OFFICIAL_COURSE_FEES` (`rabiya`, `ula`, `mubaligha`, `urdu`) with a `500` default fallback instead of pulling solely from Firestore course pricing.
- **`ARCHITECTURAL RISK` — 24 Dead Orphan Libraries:** `frontend/lib/` holds `177` non-test files, `24` of which have **zero** runtime imports anywhere in app code (including `agoraTokenGenerator.ts`, `ai/aiMonitor.ts`, `ai/lmsAssistant.ts`, `ai/requestManager.ts`, `appHealth.ts`, `backgroundTasks.ts`, `callTelemetry.ts`, `healthMonitor.ts`, `liveAnalytics.ts`, `liveClassObservability.ts`, `liveClassRecoveryCache.ts`, `liveClassReliability.ts`, `lmsAnalytics.ts`, `moderation.ts`, `offlineSyncEngine.ts`, `otaUpdates.ts`, `pushFunctions.ts`, `pushTransport.ts`, `realtimeEngine.ts`, `referral.ts`, `reliabilityMonitor.ts`, `securityHardening.ts`, `teacherCredentials.ts`, `teacherReconciliation.ts`).

### 1.5 Fragmented Subsystems (Audio, Images, Lists, Errors)
- **`VERIFIED DEFECT` — 4 Disconnected Audio Stacks Using Deprecated `expo-av`:** `expo-av ~16.0.8` is deprecated in Expo SDK 54. Eight UI screens/libs import `expo-av`, split between `GlobalAudioContext.tsx`, standalone `Audio.Sound` in `quran-reader.tsx`, standalone `Audio.Sound` + `Audio.Recording` in `recordings.tsx` & `live-class/[id].tsx`, and `azaanAudioService.ts`.
- **`DESIGN IMPROVEMENT` — Under-used `expo-image` & Zero `FlashList`:** `30` UI files use core `react-native` `Image` vs only `2` using installed `expo-image`. `FlashList` count is `0`.
- **Error Boundaries & Logging:** Root `_layout.tsx` mounts `<ErrorBoundary>` (with Crashlytics + telemetry fallback), yet `193` scattered `console.log/warn/error` calls bypass structured logging inside components.
- **`ARCHITECTURAL RISK` — Fragile External Quran Blogspot Dependency (`quranApi.ts:36`):** Fetching Roman Urdu from `quran-roman-translation.blogspot.com/feeds/...` relies on third-party Blogger RSS rather than an owned CDN or Firestore collection.

---

## 2. Firebase & Backend Architecture Audit

### 2.1 Firestore Schema & Rules Complexity
- `firestore.rules` spans **`2,570` lines** and **15+ root collections** multi-tenanted by `organization_id` (default `'mslb-main'`).
- **`ARCHITECTURAL RISK` — Dual Membership Document Key Pattern (`org:uid` AND `org_uid`):** `firestore.rules:181-205` and `storage.rules:37-49` execute **2–4 Firestore `exists()`/`get()` rule reads per operation** to inspect both colon and underscore membership docs. Large batch operations (`writeBatch`) risk hitting Firestore's per-rule/transaction `exists/get` evaluation cap (`20` rule reads).
- **Hybrid Chat Complexity (`RTDB` + `Firestore`):** Chat messages use Firebase RTDB for live delivery while maintaining Firestore metadata, attachments, and `chat_access` sync via Cloud Function triggers (`rtdbAccessSync.ts`). Out-of-sync timestamps between RTDB rules and Firestore chat metadata increase reconciliation surface (`chatReconciliation.ts`).

### 2.2 Cloud Functions (`functions/src/`)
- **Inventory:** `46` source files exporting `37` `onCall`, `2` `onRequest`, and `12` Firestore event triggers (`nodejs22`, `us-central1`, `gcf_gen1` 0.166 vCPU cap, `maxInstances: 10`). `npm run build` (`tsc`) passes.
- **`VERIFIED DEFECT` — Catastrophic Backend ESLint Failure:** `functions` `npm run lint` fails with **`1,392` problems (`1,314` errors, `78` warnings)**.
- **`VERIFIED DEFECT` — 35 Unwired Test Files:** `functions/tests/` holds `91` test files (`68` pure Node, `23` Firebase Emulator), yet `functions/package.json` `"test"` only executes `56`, leaving security & batch suites (`processAccountDeletion_security.test.js`, `batch3_agora_and_ai_limits.test.js`, `batch6_launch_safeguards.test.js`, `account_deletion_lifecycle.test.js`, etc.) unverified in CI.
- **`ARCHITECTURAL RISK` — Hardcoded MSLB Course Pricing in `createRazorpayOrder.ts:88-113`:** Authoritative server pricing maintains a static map (`rabiya`, `ula`, `mubaligha`, etc.) tightly coupled to legacy MSLB course titles.
- **`VERIFIED DEFECT` — Dead Callable Export (`submitPaymentReference.ts`):** Still exported in production `index.ts` only to throw `'Manual transaction reference submission is discontinued...'`.

---

## 3. Technology & Dependency Evaluation Table

| Area | Current Implementation | Proposed Alternative | Why Better | Migration Complexity | Perf Impact | Cost Impact | Risks |
|---|---|---|---|---|---|---|---|
| **Audio Playback** | `expo-av ~16.0.8` across 4 separate player instances | **`expo-audio`** + single unified `AudioPlayerService` | Actively maintained in SDK 54+; eliminates conflicting playback states & background crash bugs | Medium (`8` files) | High (+memory/battery) | \$0 | Background playback service testing required on Android 14+ |
| **Server State & Cache** | `1,391`-line `DataContext` + manual `AsyncStorage` caches | **Split domain hooks + `@tanstack/react-query`** | Eliminates global re-renders, standardizes stale-while-revalidate, retries & deduplication | High (phased by domain) | Very High (-renders, -reads) | Lower Firestore reads | Offline persistence plugin config needed |
| **Long Lists** | `ScrollView.map()` & vanilla `FlatList` (`0` `FlashList`) | **`@shopify/flash-list`** on Quran/Hadith/Chat/Users | View recycling avoids frame drops and JS heap spikes on 500+ items | Low–Medium | High (+FPS) | \$0 | Must specify estimated item sizes cleanly |
| **Image Rendering** | `react-native` `Image` in `30` files | **`expo-image` (`~3.0.11`, already installed)** | Native disk caching + blurhash transitions | Low (drop-in) | Medium–High | Lower Storage egress | None |
| **Dead Client Deps** | `@google/genai`, `agora-token`, unused `react-native-maps`, root `package.json` | **Remove unused packages & clean root `package.json`** | Smaller dependency graph, eliminates accidental client API/token leaks & lockfile drift | Low | Small (-install/CI time) | \$0 | Verify `@react-native-firebase/*` native plugin needs carefully |
| **PIN / Key Storage** | `AsyncStorage` (`appLock.ts`, `taharatStorage.ts`) | **`expo-secure-store`** | Hardware-backed Android Keystore encryption | Low | Negligible | \$0 | Provide migration fallback for existing `AsyncStorage` PIN users |
| **Notifications UX** | `639` `Alert.alert()` calls | **Shared Non-blocking Toast / Snackbar + ConfirmSheet** | Prevents modal interruption on non-critical actions | Low–Medium | UX Polish | \$0 | Requires careful modal z-index stacking |
| **Backend & Auth** | Expo 54 + RN 0.81 + Firebase Auth/Firestore/Functions v2 + Agora RTC | **KEEP UNCHANGED** | Mature, well-understood multi-tenant serverless stack fitting team capacity | N/A | N/A | Predictable serverless | Avoid unnecessary backend rewrites (e.g. moving off Firebase) |
