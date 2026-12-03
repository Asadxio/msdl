# SUFFAH – Taharat Fiqh Items Requiring Qualified Scholarly Review

**Status:** PENDING QUALIFIED HANAFI MUFTI / MUFTIAH CONFIRMATION  
**Policy:** Per Safety Rules (Section 3 – Religious Accuracy), no disputed Hanafi Fiqh thresholds or rulings were invented or modified in source code (`frontend/lib/taharatCalculator.ts`, `frontend/app/taharat-tracker.tsx`). Only verified software engineering bugs (explicit `'istihaza'` coercion, `nifas` expected Ghusl day-count mismatch, `NaN` date guard, PIN hashing/gating, Qadha zero guard, Expo SDK 54 notification trigger fix, custom date entry, and responsive checklist layout) were remediated in Phase 3.

---

## Items Requiring Scholarly Confirmation Before Rule Changes

1. **Continuous Bleeding Exceeding Maximum Hayd (`> 10 Days / > 240 Hours`) Habit Reversion (`Mu'tadah` vs `Mubtadi'ah`):**
   - **Current Code (`frontend/lib/taharatCalculator.ts` lines 94–113):** Treats the entire ongoing/logged bleeding duration exceeding 240 hours as `'istihaza'` rather than reverting a habitual woman (`Mu'tadah`) to her logged `habit.haizDays` (e.g., 7 days Hayd + excess days as Istihaza with retroactive Qadha guidance for days 8–10) vs a first-time beginner (`Mubtadi'ah`: 10 days Hayd + rest Istihaza).
   - **Scholarly Question:** Confirm exact wording and habit-reversion rules under Hanafi Fiqh (e.g., Bahishti Zewar / Radd al-Muhtar) for Mu'tadah vs Mubtadi'ah when bleeding exceeds 10 days (`MAX_HAIZ_HOURS`).

2. **Minimum Tuhr (`15 Days / 360 Hours`) Overlap Detection Across Adjacent Cycle Entries:**
   - **Current Code (`frontend/lib/taharatCalculator.ts` lines 133–215):** `getCurrentPurityStatus` inspects only the latest entry (`sorted[0]`) and does not compare `sorted[0].startDate` against `sorted[1].endDate` to determine *Fāsid Tuhr* (incomplete purity < 15 days / 360 hours merging into an ongoing bleeding window).
   - **Scholarly Question:** Confirm exact Hanafi rules for merging short spotting episodes separated by `< 15 days` of purity (`Tuhr Fāsid`), including `habit` vs `10-day` ceiling resolution when combined duration exceeds 10 days.

3. **Continuous Bleeding Exceeding Maximum Nifas (`> 40 Days / > 960 Hours`) Habit Reversion:**
   - **Current Code (`frontend/lib/taharatCalculator.ts` lines 61–79):** Exceeding 960 hours returns `'istihaza'` over the span without splitting an established `nifas` habit (`habit.nifasDays` if previously delivered) from subsequent Istihaza days.
   - **Scholarly Question:** Confirm whether first-time vs habitual Nifas exceeding 40 days guidance matches the Madrasa's taught Hanafi syllabus.

4. **Expected Ghusl Calendar Time & End-of-Bleeding Cutoff (`Subh Sadiq` vs Dawn Reminder Time):**
   - **Current Code (`frontend/lib/taharatNotifications.ts` lines 53–55):** Schedules expected Ghusl reminder at fixed `06:00 AM` local clock time after `habitDays`, rather than tying reminder lead-time dynamically to local `Fajr` / `Sunrise` from `prayerTimes.ts`.
   - **Scholarly Question:** Confirm preferred reminder offset (e.g., before local Fajr end / Subh Sadiq vs morning fixed hour).

5. **Fasting Qadha Prompt Threshold (`Nifas` & Incomplete Tuhr Transitions):**
   - **Action Needed:** Scholarly review of automatic Qadha fast counter suggestions (if/when linked to Hayd/Nifas days during Ramadan).
