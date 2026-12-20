import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import {
  QURAN_READING_THEMES,
  type QuranReadingThemeId,
} from '@/components/quran/QuranAyatRow';

export interface QuranReaderSettingsOverlayProps {
  visible: boolean;
  showRoman: boolean;
  hifzSelfTestMode: boolean;
  hifzLoopCount: number;
  totalAyat: number;
  jumpAyatInput: string;
  readingTheme: QuranReadingThemeId;
  fontSize: number;
  onDismiss: () => void;
  onToggleRoman: () => void;
  onToggleHifzSelfTest: () => void;
  onSelectLoopCount: (cnt: number) => void;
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
  totalAyat,
  jumpAyatInput,
  readingTheme,
  fontSize,
  onDismiss,
  onToggleRoman,
  onToggleHifzSelfTest,
  onSelectLoopCount,
  onChangeJumpAyat,
  onJumpToAyat,
  onSelectTheme,
  onSelectFontSize,
  styles,
}: QuranReaderSettingsOverlayProps) {
  if (!visible) return null;

  return (
    <View style={styles.settingsOverlay}>
      <TouchableOpacity
        style={styles.settingsDismiss}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Close reader settings"
      />
      <View style={styles.settingsPanel}>
        <View style={styles.settingsHandle} />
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

        <View style={styles.settingsRow}>
          <Text style={styles.settingsLabel}>Jump to Ayat (1–{totalAyat})</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TextInput
              style={{
                borderWidth: 1,
                borderColor: '#CBD5E1',
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 4,
                minWidth: 64,
                textAlign: 'center',
                color: '#0F172A',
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
      </View>
    </View>
  );
});
