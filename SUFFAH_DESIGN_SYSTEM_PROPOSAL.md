# SUFFAH — Enterprise Design System Proposal (Phase 3)

## 1. Strategic Objective
Transform SUFFAH from 5 disconnected styling conventions (`theme.ts`, `tokens.ts`, `design_guidelines.json`, inline `AdminDashboard THEME`, and `6,291` raw hex literals) into a single **semantic, theme-reactive, multi-script token architecture** while preserving SUFFAH's recognizable identity: **Emerald (`#0B3D2E`), Deep Emerald (`#06281E`), Warm Ivory (`#F7F5EF`), and Antique Gold (`#C6A15B`)**.

*Rule:* Static imports of raw hex palettes inside screens MUST be deprecated in favor of `const { colors, typography, spacing, radius, shadows, isDark } = useDesignTokens()`.

---

## 2. Complete 12-Category Design Token Architecture

### 2.1 Brand Colors (Invariant Identity Accents)
```ts
brand: {
  emeraldPrimary: '#0B3D2E',    // Core institutional primary
  emeraldDeep:    '#06281E',    // Hero cards, dark architectural headers
  emeraldHover:   '#0E4D3A',    // Pressed/active emerald fill
  emeraldTint:    '#E9F3EF',    // Soft emerald pill background (Light)
  goldPrimary:    '#C6A15B',    // Heritage gold borders & seals
  goldText:       '#8A631A',    // Contrast-safe gold text on light surfaces (>= 4.5:1)
  goldBright:     '#FDE68A',    // Gold text/icons on Deep Emerald (#06281E)
  goldTint:       '#FCF7EA',    // Soft gold highlight fill
}
```
*Note on WCAG Fix:* Previous `COLORS.gold` (`#C6A15B`) and `COLORS.textSecondary` (`#71817B`) failed 4.5:1 contrast for small body text on `#F7F5EF`/`#FFFFFF`. Separating `goldPrimary` (decorative borders/icons ≥ 3:1) from `goldText` (`#8A631A`, contrast `>= 5.1:1`) fixes readability immediately.

### 2.2 Semantic Colors (Light / Dark / High-Contrast)
| Token | Light Mode | Dark Mode | High Contrast (A11y) | Purpose |
|---|---|---|---|---|
| `textPrimary` | `#0F2A22` | `#F2FBF8` | `#000000` / `#FFFFFF` | Primary headings & body |
| `textSecondary` | `#435952` | `#B2CCC4` | `#1E293B` / `#E2E8F0` | Subtitles, metadata (>= 4.5:1 AA) |
| `textMuted` | `#5B6E68` | `#84A69C` | `#334155` / `#CBD5E1` | Captions, placeholders |
| `success` | `#0B6B46` | `#34D399` | `#045D3B` | Attendance present, fee verified |
| `successBg` | `#ECFDF5` | `#093326` | `#DCFCE7` | Success badges |
| `warning` | `#9A5B04` | `#FBBF24` | `#78350F` | Pending approvals, fee reminders |
| `warningBg` | `#FEF3C7` | `#3A2B0E` | `#FEF08A` | Warning banners |
| `danger` | `#B42318` | `#F87171` | `#991B1B` | Destructive actions, errors |
| `dangerBg` | `#FEF2F2` | `#3B1518` | `#FEE2E2` | Error banners |
| `info` | `#1D4ED8` | `#60A5FA` | `#1E40AF` | Announcements, syllabus tags |

### 2.3 Surface Colors
| Token | Light Mode | Dark Mode | Purpose |
|---|---|---|---|
| `bgCanvas` | `#F7F5EF` | `#061410` | Screen root background (Warm Ivory / Deep Obsidian Emerald) |
| `bgElevated` | `#FFFFFF` | `#0C231D` | Primary cards, list rows |
| `bgSunken` | `#EEEAE0` | `#091C17` | Input wells, segmented control tracks, code boxes |
| `borderSubtle` | `#E3DED1` | `#193D33` | Standard 1dp hairline divider |
| `borderStrong` | `#C6A15B` | `#9A7B38` | Highlight / active card accent (`<= 1.5dp`) |
| `scrimOverlay` | `rgba(6,40,30,0.68)` | `rgba(2,12,9,0.82)` | Modals & bottom sheets |

### 2.4 Typography Scale & Multi-Script Bundled Fonts
**Mandatory Bundled Font Assets (`frontend/assets/fonts/`):**
- **English / Roman Urdu UI:** `PlusJakartaSans-{Regular,Medium,SemiBold,Bold,ExtraBold}.ttf`
- **Institutional Headings (Optional Display):** `CormorantGaramond-{SemiBold,Bold}.ttf` (restricted strictly to Ceremonial Titles, Sanads, Founding Banners — NEVER dense lists/tables)
- **Arabic Quran & Hadiths:** `AmiriQuran-Regular.ttf` / `KFGQPC-Uthmanic-Hafs.ttf` (strict ligature & harakat clarity)
- **Urdu Script:** `NotoNastaliqUrdu-Regular.ttf` (with generous `lineHeight >= 2.25x`!) + `NotoNaskhArabic` fallback for compact chips
- **Kannada (`OWNER DECISION`):** `NotoSansKannada-{Regular,Bold}.ttf` if Kannada rollout is approved

| Scale Role | Base Size | Line Height | Weight | Max Scaling Cap (`allowFontScaling`) |
|---|---|---|---|---|
| `displayHero` | `26` | `32` | `700` | `1.3x` |
| `pageTitle` | `22` | `28` | `700` | `1.35x` |
| `sectionTitle` | `17` | `24` | `700` | `1.4x` |
| `cardTitle` | `15` | `21` | `600` | `1.4x` |
| `body` | `14.5` | `22` | `400/500` | `1.5x` |
| `caption` | `12.5` | `18` | `500` | `1.5x` |
| `arabicQuran` | `24` (`18–36` pref) | `46` (`1.9x`) | `400` | User Reading Pref (`writingDirection: 'rtl'`) |
| `urduBody` | `17` | `38` (`2.2x`) | `400` | `1.4x` (`writingDirection: 'rtl'`) |

### 2.5 Spacing Scale (4dp Baseline Grid)
`xxs: 4`, `xs: 8`, `sm: 12`, `md: 16` (default horizontal gutter), `lg: 20`, `xl: 24`, `xxl: 32`, `xxxl: 48`. *(Single canonical object — delete conflicting `SPACING` vs `UX_SPACING`)*

### 2.6 Border Radius (Fixing Existing `lg=xl=xxl=20` Collapse)
`none: 0`, `xs: 6` (tags/chips), `sm: 10` (small pills/buttons), `md: 14` (inputs, standard buttons), `lg: 18` (cards), `xl: 24` (bottom sheets, hero cards), `full: 999` (avatars, pill badges).

### 2.7 Elevation & Borders
Use subtle `borderWidth: 1` borders on Light & Dark modes instead of heavy multi-layered shadows that blur on low-end Android GPUs:
- `flat`: `{ borderWidth: 1, borderColor: borderSubtle, elevation: 0 }` (default list items, inputs)
- `card`: `{ shadowColor: '#06281E', shadowOpacity: isDark ? 0 : 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: isDark ? 0 : 2 }`
- `floating`: `{ elevation: 6, shadowOpacity: 0.14, shadowRadius: 14 }` (mini-player, FAB, modal card)

### 2.8 Icon Sizes
`xs: 14` (inline chips), `sm: 18` (buttons/list metadata), `md: 22` (nav/headers/actions), `lg: 28` (hub tiles), `xl: 40` (empty state emblems).

### 2.9 Component Heights & Touch Targets (Accessibility Floor)
- Minimum interactive target: **`44dp × 44dp`** (standard actions `48dp`). Icon buttons < `40dp` must include `hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}`.
- `buttonPrimary`: `height: 48` (compact `38` only with hitSlop)
- `inputField`: `minHeight: 48`, `paddingHorizontal: 14`
- `headerBar`: `height: 56` (+ safe area `insets.top`)
- `tabBar`: `height: 62` (+ safe area `insets.bottom`)
- `listRowCompact`: `minHeight: 56`

### 2.10 Responsive Breakpoints (`useWindowDimensions()`)
- `compact` (`< 360px` small budget Android phones — tighten horizontal padding to `12px`, avoid 3-col grids)
- `phone` (`360px – 599px` — 1-column cards, 2-col stats / 4-col small utility icons)
- `largePhone / Foldable` (`600px – 839px` — 2-column course/library grids)
- `tablet` (`>= 840px` — `maxWidth: 960` centered content frame or master-detail split in Chat / Course Reader / Admin Tables)

### 2.11 Motion & Animation Rules
- Durations: `instant: 120ms`, `normal: 220ms`, `modal: 280ms`.
- Always check `reduceMotion` from `ThemeContext` (`appReduceMotion || AccessibilityInfo.isReduceMotionEnabled()`): skip shimmer sweeps, spring bounces, and page washes when enabled.
- Replace heavy JS-driven `Animated` layout triggers with GPU transform/opacity (`useNativeDriver: true`) or subtle `Reanimated` transitions already installed (`~4.1.1`).

### 2.12 Accessibility & Ornamentation Guardrails
- **Islamic Geometric Art Rule:** Geometric lattice patterns (`islamic_geometric_pattern.svg`) permitted ONLY at `<= 6%` opacity inside **Hero** / **Ceremonial Certificate** headers — NEVER behind scrolling text cards, forms, or timetables.
- **No Gradient Fatigue:** Maximum 1 subtle gradient hero per screen (`LinearGradient` currently limited cleanly — keep `<= 1`).
- **Focus & Screen Reader Contract:** Every interactive card/icon/tab requires `accessibilityRole`, `accessibilityLabel`, and `accessibilityState` (`{ selected, disabled, checked }`).

---

## 3. Shared UI Primitive Inventory to Enforce
Build one audited `frontend/components/ui/` suite and migrate all 177 UI files onto it:
1. `AppHeader` (consistent Back via `goBackOrReplace`, title, optional Urdu/subtitle, action slot, `insets.top`)
2. `AppButton` (variants: `primary`, `secondary`, `gold`, `outline`, `danger`, `ghost`; loading + hitSlop)
3. `AppCard` (flat/elevated/highlight variants, automatic `useTheme()` dark/light adaptation)
4. `AppInput` (extracted from `auth/signup.tsx`'s `PremiumInput`, unified across all forms/modals)
5. `StatusPill` (`success`, `warning`, `danger`, `info`, `neutral`)
6. `ToastProvider` (non-blocking bottom/top snackbars replacing 400+ non-destructive `Alert.alert` calls)
7. `ConfirmSheet` / `BottomSheet` (consistent keyboard-safe modal ergonomics)
8. `ListEmptyState` / `ListErrorState` / `SkeletonList`
