# SUFFAH — Performance & Accessibility Audit (Phase 6)

---

## 1. Explicit Separation: Measured vs Estimated Evidence

Because this Phase 0–6 audit is **static codebase + offline CLI verification** without an attached physical Android profiler (`adb systrace` / Flipper / Android Studio Memory Profiler) or Firebase Production Performance trace, performance findings are strictly separated:

### A. Directly Measured Evidence (Observed in Session)
1. **Release Bundle Size:** Signed [app-release.aab](file:///C:/Users/xioas/.gemini/antigravity/scratch/msdl/frontend/android/app/build/outputs/bundle/release/app-release.aab) (`v67 / 1.0.27`) is **`116.63 MiB`** (`122,290,547` bytes); R8 mapping file is **`51.83 MB`**. *(Reasonably driven by native ABIs `arm64-v8a` + `x86_64`, Agora native `.so` libraries, WebView/Maps/Hermes assets).*
2. **List Virtualization Deficit:** **`0`** uses of `FlashList`, **`26`** uses of `FlatList` across `177` UI files — dozens of list screens (`quran-reader.tsx`, `guest-tools.tsx`, `more/index.tsx`, `TeacherDashboard.tsx`, `payment-history.tsx`) render directly inside `<ScrollView>` via `.map()`.
3. **Image Caching Deficit:** **`30`** UI files import core React Native `Image` vs only **`2`** importing `expo-image`.
4. **Re-render Fan-Out:** `DataContext.tsx` (`1,391` lines) couples 10+ collections and cursors in a single un-split React Context provider; `HomeScreen` (`1,347` lines), `about.tsx` (`3,758` lines), and `TeacherDashboard.tsx` (`2,712` lines) subscribe broadly.
5. **Realtime Listener & Read Footprint:** **`50` `onSnapshot()` listeners** and **`113` `getDocs()` calls** across frontend screens/libs; `(tabs)/_layout.tsx` holds persistent notification + chat listeners running across tab switches.
6. **Accessibility Static Coverage:**
   - **`1,548` `<TouchableOpacity>`** vs **`469` `accessibilityLabel`** (`30.3%`) and **`369` `accessibilityRole`** (`23.8%`)
   - **`158` `testID`** attributes across `177` UI files
   - **`I18nManager.allowRTL(false); I18nManager.forceRTL(false);`** forced in `_layout.tsx:521-522`
   - **`0` Kannada** refs; **`1`** font file (`SpaceMono-Regular.ttf`) in `frontend/assets/fonts/`
   - Static module-scope `Dimensions.get('window')` in `AdminDashboard.tsx:82`

### B. Estimated Runtime Impact (`NEEDS RUNTIME VERIFICATION` on Physical Devices)
- **Cold Launch & Home Interactive Latency (`Estimated High Impact`):** `AuthGate` awaits onboarding key check (`2500ms` timeout), `AsyncStorage` profile cache, `DataContext` Firestore subscriptions, and Remote Version Config before rendering main tabs cleanly. Needs **Systrace / Hermes Startup Profile** on a ₹8,000–₹12,000 Android Go / Redmi 2–3GB RAM device.
- **Scroll Jank on Large Surahs & Mega-Screens (`Estimated High Impact`):** Long Surahs (e.g. *Al-Baqarah*, `286` ayats × 3 scripts = `858+` `<Text>` nodes + interactive audio/tafsir buttons per ayat) inside non-virtualized `ScrollView` (`quran-reader.tsx`) cause frame drops and high initial mount latency.
- **Memory Overhead (`Estimated Medium–High`):** Bundling unused `react-native-maps` Google Maps SDK hooks + 4 distinct `expo-av` sound decoders increases APK native binary size and peak heap footprint during Quran/Recording playback.
- **Network / Battery Impact (`Estimated Medium`):** Live 1-second timer in `LivePrayerSection` is nicely isolated (`usePrayerSchedule({ liveTick: true })`), preventing whole-Home re-renders — good work! However, uncached RN `<Image>` avatars/course banners re-fetch across cold starts on metered Indian mobile networks.

---

## 2. Accessibility Audit (WCAG 2.1 AA Mobile Standard)

### 2.1 Screen Reader (TalkBack / VoiceOver)
- **`VERIFIED DEFECT`:** Nearly **70%** of touchable controls lack `accessibilityLabel` (`469` labels for `1,548` `<TouchableOpacity>` elements), and **76%** lack `accessibilityRole`. Custom expandable accordions in `settings.tsx` and icon-only header/player/bookmark buttons speak unannounced ("button" or silent) to visually impaired users.
- **`VERIFIED DEFECT`:** Multi-state toggles (chips, filter pills, tabs) rarely expose `accessibilityState={{ selected, disabled, checked }}`.

### 2.2 Touch Target Geometry
- **`DESIGN IMPROVEMENT`:** Multiple header back/action buttons and inline row pills (`guest-tools.tsx:346` `38×38`, inline audio chips, bookmark icons in `quran-reader.tsx`) fall below Google Accessibility / WCAG **44×44dp** minimum targets without `hitSlop`. *(Positive counter-example observed in `PrayerTimesHeroCard.tsx:147`: properly sets `hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}`).*

### 2.3 Color Contrast Failures
- **`VERIFIED DEFECT`:**
  - `COLORS.textSecondary` / `textMuted` (`#71817B`) on `#F7F5EF` Warm Ivory yields **~3.7:1** contrast — **fails WCAG AA 4.5:1** for small body text (`12–14px`).
  - `COLORS.gold` (`#C6A15B`) text on white/ivory yields **~2.3:1** — fails WCAG AA severely when used for small text labels/numbers instead of dark-gold `#8A631A`.

### 2.4 Dynamic Font Scaling & OS Accessibility
- **`DESIGN IMPROVEMENT`:** `ScreenState.tsx` explicitly uses `allowFontScaling` cleanly, whereas many custom screens fix `height` / `minHeight` on rows (`islamic-dashboard.tsx:96`, hardcoded single-line headers) that risk vertical text truncation when Android system Font Scale is set to `1.3x–1.5x` (common among elderly Madrasa users and teachers).

### 2.5 Multilingual, RTL & Script Readability
- **`VERIFIED DEFECT` — Forced LTR Shell (`_layout.tsx:521-522`):** App UI does NOT flip layout direction for Arabic (`ar`) or Urdu (`ur`) users. Mixed-script strings (`"Suffah Daily Deen Hub • صُـفَّـة"`) inside LTR containers without `writingDirection` isolation risk bidi punctuation inversion on Android.
- **`VERIFIED DEFECT` — Missing Native Arabic/Urdu/Kannada Fonts:** Without bundled Uthmanic/Naskh/Nastaliq/Kannada fonts, diacritic marks (*fatha, kasra, damma, maddah, waqf* symbols) rely on vendor-modified OEM system fonts (often broken on older Android 8–10 phones popular in India), and Kannada lacks any app translations or typography tokens altogether.

### 2.6 Keyboard & Hardware Navigation
- Website `web/index.html` already supports `Escape`, `ArrowLeft`/`ArrowRight` role tabs, `aria-invalid`, and `:focus-visible`. Mobile app screens largely lack hardware-keyboard `next`/`done` form focus chains outside `auth/signup.tsx` (`returnKeyType`, `onSubmitEditing` refs).
