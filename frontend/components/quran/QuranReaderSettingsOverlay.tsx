import React, { useEffect } from 'react';
import { BackHandler, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  QURAN_READING_THEMES,
  type QuranReadingThemeId,
} from '@/components/quran/QuranAyatRow';
import type { AyatRepeatRange } from '@/lib/quranStorage';

export interface QuranReaderSettingsOverlayProps {
  visible: boolean;
  showRoman: boolean;
  hifzSelfTestMode: boolean;
  hifzLoopCount: number;
  repeatRange?: AyatRepeatRange;
  sleepTimerMinutes?: number;
  sleepTimerRemainingLabel?: string | null;
  totalAyat: number;
  jumpAyatInput: string;
  readingTheme: QuranReadingThemeId;
  fontSize: number;
  onDismiss: () => void;
  onToggleRoman: () => void;
  onToggleHifzSelfTest: () => void;
  onSelectLoopCount: (cnt: number) => void;
  onUpdateRepeatRange?: (next: AyatRepeatRange) => void;
  onSelectSleepTimer?: (minutes: number) => void;
  onChangeJumpAyat: (text: string) => void;
  onJumpToAyat: () => void;
  onSelectTheme: (themeKey: QuranReadingThemeId) => void;
  onSelectFontSize: (size: number) => void;
  styles: any;
}

export const QuranReaderSettingsOverlay = React.memo(function QuranReaderSettingsOverlay({
  visible,
  showRoman,
  hifzSelfTestMode,
  hifzLoopCount,
  repeatRange,
  sleepTimerMinutes = 0,
  sleepTimerRemainingLabel,
  totalAyat,
  jumpAyatInput,
  readingTheme,
  fontSize,
  onDismiss,
  onToggleRoman,
  onToggleHifzSelfTest,
  onSelectLoopCount,
  onUpdateRepeatRange,
  onSelectSleepTimer,
  onChangeJumpAyat,
  onJumpToAyat,
  onSelectTheme,
  onSelectFontSize,
  styles,
}: QuranReaderSettingsOverlayProps) {
  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onDismiss();
      return true;
    });
    return () => sub.remove();
  }, [visible, onDismiss]);

  if (!visible) return null;

  return (
    <View style={styles.settingsOverlay}>
      <TouchableOpacity
        style={styles.settingsDismiss}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Close reader settings"
      />
      <View style={[styles.settingsPanel, { maxHeight: '80%' }]}>
        <View style={styles.settingsHandle} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
        <Text style={styles.settingsTitle}>Reader ترتیب & Madrasa Hifz Tools</Text>

        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>Roman Urdu دکھائیں</Text>
          <TouchableOpacity
            style={[styles.toggle, showRoman && styles.toggleOn]}
            onPress={onToggleRoman}
            accessibilityRole="switch"
            accessibilityState={{ checked: showRoman }}
            accessibilityLabel="Toggle Roman Urdu translation"
          >
            <View style={[styles.toggleThumb, showRoman && styles.toggleThumbOn]} />
          </TouchableOpacity>
        </View>

        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>Hifz Self-Test (Hide Translations)</Text>
          <TouchableOpacity
            style={[styles.toggle, hifzSelfTestMode && styles.toggleOn]}
            onPress={onToggleHifzSelfTest}
            accessibilityRole="switch"
            accessibilityState={{ checked: hifzSelfTestMode }}
            accessibilityLabel="Toggle Hifz self-test hide translations mode"
          >
            <View style={[styles.toggleThumb, hifzSelfTestMode && styles.toggleThumbOn]} />
          </TouchableOpacity>
        </View>

        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>Verse Repeat (Hifz Loop)</Text>
        </View>
        <View style={styles.fontSizeRow}>
          {[1, 3, 5, 7, 0].map((cnt) => (
            <TouchableOpacity
              key={cnt}
              style={[styles.fontBtn, hifzLoopCount === cnt && styles.fontBtnActive]}
              onPress={() => onSelectLoopCount(cnt)}
              accessibilityRole="button"
              accessibilityLabel={cnt === 0 ? 'Repeat ayah infinitely' : cnt === 1 ? 'Disable Hifz loop repeat' : `Repeat ayah ${cnt} times`}
              accessibilityState={{ selected: hifzLoopCount === cnt }}
            >
              <Text style={[styles.fontBtnText, hifzLoopCount === cnt && { color: '#FFFFFF' }]}>
                {cnt === 0 ? 'Infinite ∞' : cnt === 1 ? 'Off (1x)' : `${cnt}x`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {repeatRange && onUpdateRepeatRange ? (
          <>
            <View style={styles.settingsRow}>
              <Text style={styles.settingsLabel}>Range Repeat (Ayat {repeatRange.startAyat}–{repeatRange.endAyat})</Text>
              <TouchableOpacity
                style={[styles.toggle, repeatRange.enabled && styles.toggleOn]}
                onPress={() => onUpdateRepeatRange({ ...repeatRange, enabled: !repeatRange.enabled })}
                accessibilityRole="switch"
                accessibilityState={{ checked: repeatRange.enabled }}
                accessibilityLabel="Toggle Ayat range repeat"
              >
                <View style={[styles.toggleThumb, repeatRange.enabled && styles.toggleThumbOn]} />
              </TouchableOpacity>
            </View>
            {repeatRange.enabled ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                <TextInput
                  style={{ borderWidth: 1, borderColor: '#E7E4DA', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, minWidth: 56, textAlign: 'center', color: '#17332C' }}
                  keyboardType="number-pad"
                  value={String(repeatRange.startAyat)}
                  onChangeText={(txt) => {
                    const v = Math.max(1, Math.min(totalAyat, parseInt(txt, 10) || 1));
                    onUpdateRepeatRange({ ...repeatRange, startAyat: v, endAyat: Math.max(v, repeatRange.endAyat) });
                  }}
                  accessibilityLabel="Range repeat start ayat"
                />
                <Text style={{ color: '#17332C', fontWeight: '700' }}>to</Text>
                <TextInput
                  style={{ borderWidth: 1, borderColor: '#E7E4DA', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, minWidth: 56, textAlign: 'center', color: '#17332C' }}
                  keyboardType="number-pad"
                  value={String(repeatRange.endAyat)}
                  onChangeText={(txt) => {
                    const v = Math.max(repeatRange.startAyat, Math.min(totalAyat, parseInt(txt, 10) || repeatRange.startAyat));
                    onUpdateRepeatRange({ ...repeatRange, endAyat: v });
                  }}
                  accessibilityLabel="Range repeat end ayat"
                />
                {[3, 5, 7, 0].map((lp) => (
                  <TouchableOpacity
                    key={lp}
                    style={[styles.fontBtn, repeatRange.loops === lp && styles.fontBtnActive]}
                    onPress={() => onUpdateRepeatRange({ ...repeatRange, loops: lp })}
                    accessibilityRole="button"
                    accessibilityLabel={lp === 0 ? 'Infinite range loops' : `Repeat range ${lp} times`}
                    accessibilityState={{ selected: repeatRange.loops === lp }}
                  >
                    <Text style={[styles.fontBtnText, repeatRange.loops === lp && { color: '#FFFFFF' }]}>
                      {lp === 0 ? '∞' : `${lp}x`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </>
        ) : null}

        {onSelectSleepTimer ? (
          <>
            <View style={styles.settingsRow}>
              <Text style={styles.settingsLabel}>
                Sleep Timer{sleepTimerRemainingLabel ? ` (${sleepTimerRemainingLabel})` : ''}
              </Text>
            </View>
            <View style={styles.fontSizeRow}>
              {[0, 5, 15, 30, 45, 60].map((mins) => (
                <TouchableOpacity
                  key={mins}
                  style={[styles.fontBtn, sleepTimerMinutes === mins && styles.fontBtnActive]}
                  onPress={() => onSelectSleepTimer(mins)}
                  accessibilityRole="button"
                  accessibilityLabel={mins === 0 ? 'Turn off sleep timer' : `Stop Quran audio after ${mins} minutes`}
                  accessibilityState={{ selected: sleepTimerMinutes === mins }}
                >
                  <Text style={[styles.fontBtnText, sleepTimerMinutes === mins && { color: '#FFFFFF' }]}>
                    {mins === 0 ? 'Off' : `${mins}m`}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}

        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>Jump to Ayat (1–{totalAyat})</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TextInput
              style={{
                borderWidth: 1,
                borderColor: '#E7E4DA',
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 4,
                minWidth: 64,
                textAlign: 'center',
                color: '#17332C',
              }}
              keyboardType="number-pad"
              placeholder="#"
              value={jumpAyatInput}
              onChangeText={onChangeJumpAyat}
            />
            <TouchableOpacity style={[styles.fontBtn, styles.fontBtnActive]} onPress={onJumpToAyat} accessibilityRole="button" accessibilityLabel="Jump to entered ayah number">
              <Text style={[styles.fontBtnText, { color: '#FFFFFF' }]}>Go</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>Reading Paper Theme</Text>
        </View>
        <View style={styles.fontSizeRow}>
          {(Object.keys(QURAN_READING_THEMES) as QuranReadingThemeId[]).map((themeKey) => {
            const active = readingTheme === themeKey;
            return (
              <TouchableOpacity
                key={themeKey}
                style={[styles.fontBtn, active && styles.fontBtnActive]}
                onPress={() => onSelectTheme(themeKey)}
                accessibilityRole="button"
                accessibilityLabel={`Select ${QURAN_READING_THEMES[themeKey].label} paper theme`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.fontBtnText, active && { color: '#FFFFFF' }]}>
                  {QURAN_READING_THEMES[themeKey].label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>عربی فونٹ سائز: {fontSize}px</Text>
        </View>
        <View style={styles.fontSizeRow}>
          {[16, 18, 20, 22, 26, 30].map((size) => (
            <TouchableOpacity
              key={size}
              style={[styles.fontBtn, fontSize === size && styles.fontBtnActive]}
              onPress={() => onSelectFontSize(size)}
              accessibilityRole="button"
              accessibilityLabel={`Set Quran font size ${size}`}
              accessibilityState={{ selected: fontSize === size }}
            >
              <Text style={[styles.fontBtnText, fontSize === size && { color: '#FFFFFF' }]}>
                A{size}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        </ScrollView>
      </View>
    </View>
  );
});
