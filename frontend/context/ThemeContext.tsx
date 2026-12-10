import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StatusBar, StyleSheet, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { COLORS, DARK_COLORS } from '@/constants/theme';
import { REDUCE_MOTION_PREF_KEY } from '@/lib/motion';

export type ThemeMode = 'System Default' | 'Light Mode' | 'Dark Mode';
export type FontSizeScale = 'Small' | 'Medium' | 'Large' | 'Extra Large';

export interface ReadingPreferences {
  arabicFontSize: number;
  translationFontSize: number;
  showTransliteration: boolean;
  showUrduTranslation: boolean;
  showEnglishTranslation: boolean;
}

interface ThemeContextType {
  themeMode: ThemeMode;
  fontSizeScale: FontSizeScale;
  isDark: boolean;
  colors: typeof COLORS;
  fontScale: number;
  reduceMotion: boolean;
  appReduceMotion: boolean;
  readingPreferences: ReadingPreferences;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setFontSizeScale: (scale: FontSizeScale) => Promise<void>;
  setReduceMotion: (enabled: boolean) => Promise<void>;
  updateReadingPreferences: (prefs: Partial<ReadingPreferences>) => Promise<void>;
}

const DEFAULT_READING_PREFS: ReadingPreferences = {
  arabicFontSize: 24,
  translationFontSize: 14,
  showTransliteration: true,
  showUrduTranslation: true,
  showEnglishTranslation: true,
};

const ThemeContext = createContext<ThemeContextType>({
  themeMode: 'System Default',
  fontSizeScale: 'Medium',
  isDark: false,
  colors: COLORS,
  fontScale: 1.0,
  reduceMotion: false,
  appReduceMotion: false,
  readingPreferences: DEFAULT_READING_PREFS,
  setThemeMode: async () => {},
  setFontSizeScale: async () => {},
  setReduceMotion: async () => {},
  updateReadingPreferences: async () => {},
});

const THEME_PREF_KEY = 'settings_theme';
const FONT_SIZE_PREF_KEY = 'settings_font_size';
const READING_PREFS_KEY = '@suffah_reading_prefs_v1';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemColorScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('System Default');
  const [fontSizeScale, setFontSizeScaleState] = useState<FontSizeScale>('Medium');
  const [appReduceMotion, setAppReduceMotionState] = useState(false);
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  const [readingPreferences, setReadingPreferencesState] = useState<ReadingPreferences>(DEFAULT_READING_PREFS);
  const [washColor, setWashColor] = useState<string>('#FFFFFF');
  const washOpacity = useRef(new Animated.Value(0)).current;

  const isDark =
    themeMode === 'Dark Mode' ? true :
    themeMode === 'Light Mode' ? false :
    systemColorScheme === 'dark';

  const reduceMotion = appReduceMotion || systemReduceMotion;

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const [savedTheme, savedFont, savedReading, savedReduceMotion] = await Promise.all([
          AsyncStorage.getItem(THEME_PREF_KEY),
          AsyncStorage.getItem(FONT_SIZE_PREF_KEY),
          AsyncStorage.getItem(READING_PREFS_KEY),
          AsyncStorage.getItem(REDUCE_MOTION_PREF_KEY),
        ]);
        if (savedTheme === 'Light Mode' || savedTheme === 'Dark Mode' || savedTheme === 'System Default') {
          setThemeModeState(savedTheme);
        }
        if (savedFont === 'Small' || savedFont === 'Medium' || savedFont === 'Large' || savedFont === 'Extra Large') {
          setFontSizeScaleState(savedFont);
        }
        if (savedReading) {
          setReadingPreferencesState((prev) => ({
            ...prev,
            ...JSON.parse(savedReading),
          }));
        }
        if (savedReduceMotion !== null) {
          setAppReduceMotionState(savedReduceMotion === 'true');
        }
      } catch (err) {
        console.warn('Failed to load theme settings', err);
      }
    };
    void loadSettings();
  }, []);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setSystemReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setSystemReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const nextBg = isDark ? DARK_COLORS.background : COLORS.background;
    if (Platform.OS !== 'web') {
      StatusBar.setBarStyle(isDark ? 'light-content' : 'dark-content', !reduceMotion);
      if (Platform.OS === 'android' && Number(Platform.Version) < 35) {
        StatusBar.setBackgroundColor(nextBg, !reduceMotion);
      }
      try {
        const SystemUI = require('expo-system-ui');
        SystemUI?.setBackgroundColorAsync?.(nextBg)?.catch?.(() => {});
      } catch {}
    }
  }, [isDark, reduceMotion]);

  const playRoomLightTransition = useCallback((nextIsDark: boolean) => {
    if (reduceMotion) return;
    setWashColor(nextIsDark ? '#03120E' : '#FFFDF5');
    washOpacity.stopAnimation();
    washOpacity.setValue(0.32);
    Animated.timing(washOpacity, {
      toValue: 0,
      duration: 380,
      useNativeDriver: true,
    }).start();
  }, [reduceMotion, washOpacity]);

  const setThemeMode = async (mode: ThemeMode) => {
    const nextIsDark =
      mode === 'Dark Mode' ? true :
      mode === 'Light Mode' ? false :
      systemColorScheme === 'dark';
    if (nextIsDark !== isDark) {
      playRoomLightTransition(nextIsDark);
    }
    setThemeModeState(mode);
    try {
      await AsyncStorage.setItem(THEME_PREF_KEY, mode);
    } catch {}
  };

  const setFontSizeScale = async (scale: FontSizeScale) => {
    setFontSizeScaleState(scale);
    try {
      await AsyncStorage.setItem(FONT_SIZE_PREF_KEY, scale);
    } catch {}
  };

  const setReduceMotion = async (enabled: boolean) => {
    setAppReduceMotionState(enabled);
    try {
      await AsyncStorage.setItem(REDUCE_MOTION_PREF_KEY, String(enabled));
    } catch {}
  };

  const updateReadingPreferences = async (prefs: Partial<ReadingPreferences>) => {
    setReadingPreferencesState((prev) => {
      const updated = { ...prev, ...prefs };
      AsyncStorage.setItem(READING_PREFS_KEY, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
  };

  const colors = isDark ? DARK_COLORS : COLORS;

  const fontScale =
    fontSizeScale === 'Small' ? 0.85 :
    fontSizeScale === 'Large' ? 1.15 :
    fontSizeScale === 'Extra Large' ? 1.3 :
    1.0;

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        fontSizeScale,
        isDark,
        colors,
        fontScale,
        reduceMotion,
        appReduceMotion,
        readingPreferences,
        setThemeMode,
        setFontSizeScale,
        setReduceMotion,
        updateReadingPreferences,
      }}
    >
      {children}
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: washColor, opacity: washOpacity },
        ]}
      />
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

export const useReadingPreferences = () => {
  const { readingPreferences, updateReadingPreferences } = useTheme();
  return { readingPreferences, updateReadingPreferences };
};
