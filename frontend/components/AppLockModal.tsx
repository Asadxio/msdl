/**
 * AppLockModal.tsx
 * Fullscreen Islamic Privacy & Purdah Security Lock Screen for Madrasatu-s-Salikat.
 * Integrates native Biometrics (Fingerprint/Face ID) and a custom 4-digit PIN pad.
 */

import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  ActivityIndicator,
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  BackHandler,
  StatusBar,
  Animated,
  Alert,
  Vibration,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { androidStatusBarBg } from '@/lib/statusBar';
import { SafeDialPad } from '@/components/ui/SafeDialPad';
import { useTheme } from '@/context/ThemeContext';
import { triggerErrorHaptic, triggerSuccessHaptic } from '@/lib/motion';
import {
  verifyAppPin,
  authenticateWithBiometrics,
  isBiometricEnabled,
  checkBiometricCapabilities,
  isLockedOut,
  getRemainingLockoutSeconds,
  disableAppLock,
  hydrateAppLockSecurityState,
} from '@/lib/appLock';
import { useAuth } from '@/context/AuthContext';

interface AppLockModalProps {
  visible: boolean;
  onUnlock: () => void;
}

export function AppLockModal({ visible, onUnlock }: AppLockModalProps) {
  const { signOut } = useAuth();
  const { colors, reduceMotion } = useTheme();
  const [pin, setPin] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [lockoutSecs, setLockoutSecs] = useState(0);
  const [hasBiometrics, setHasBiometrics] = useState(false);
  const [inputMode, setInputMode] = useState<'keypad' | 'dial'>('keypad');
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [unlockingVault, setUnlockingVault] = useState(false);
  const verifyingPinRef = useRef(false);
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const vaultScaleAnim = useRef(new Animated.Value(1)).current;
  const vaultOpacityAnim = useRef(new Animated.Value(1)).current;

  // Check biometric capability and hydrate persistent lockout on open
  useEffect(() => {
    if (!visible) return;
    let active = true;

    hydrateAppLockSecurityState().then(async () => {
      if (!active) return;
      if (isLockedOut()) {
        const secs = getRemainingLockoutSeconds();
        setLockoutSecs(secs);
        setErrorMessage(`Too many failed attempts. Try again in ${secs}s.`);
      }
      const caps = await checkBiometricCapabilities();
      if (!active) return;
      const bioEnabled = await isBiometricEnabled();
      if (!active) return;
      const available = caps.hasHardware && caps.isEnrolled && bioEnabled;
      setHasBiometrics(available);

      if (available && !isLockedOut()) {
        // Auto-trigger biometric prompt on lock screen appearance
        triggerBiometricAuth();
      }
    });

    return () => {
      active = false;
    };
  }, [visible]);

  // Handle countdown if locked out
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    if (isLockedOut()) {
      setLockoutSecs(getRemainingLockoutSeconds());
      timer = setInterval(() => {
        const remaining = getRemainingLockoutSeconds();
        setLockoutSecs(remaining);
        if (remaining <= 0) {
          if (timer) clearInterval(timer);
          setErrorMessage('');
        }
      }, 1000);
    } else {
      setLockoutSecs(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [errorMessage]);

  // Intercept Android hardware back button
  useEffect(() => {
    if (visible) {
      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        return true; // prevent bypassing
      });
      return () => backHandler.remove();
    }
  }, [visible]);

  const triggerShake = () => {
    Vibration.vibrate([0, 50, 50, 50]);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };

  const completeAuthorizedUnlock = useCallback(() => {
    setPin('');
    setErrorMessage('');
    triggerSuccessHaptic();
    if (reduceMotion) {
      onUnlock();
      return;
    }
    setUnlockingVault(true);
    Animated.parallel([
      Animated.timing(vaultScaleAnim, {
        toValue: 1.08,
        duration: 240,
        useNativeDriver: true,
      }),
      Animated.timing(vaultOpacityAnim, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setUnlockingVault(false);
      vaultScaleAnim.setValue(1);
      vaultOpacityAnim.setValue(1);
      onUnlock();
    });
  }, [onUnlock, reduceMotion, vaultOpacityAnim, vaultScaleAnim]);

  const triggerBiometricAuth = useCallback(async () => {
    if (isLockedOut() || unlockingVault || verifyingPinRef.current) return;

    const res = await authenticateWithBiometrics(
      'Scan your fingerprint to unlock Suffah'
    );
    if (res.success) {
      completeAuthorizedUnlock();
    }
  }, [completeAuthorizedUnlock, unlockingVault]);

  const handleKeyPress = async (key: string) => {
    if (isLockedOut() || unlockingVault || verifyingPinRef.current) return;
    if (pin.length >= 4) return;

    const nextPin = pin + key;
    setPin(nextPin);
    setErrorMessage('');

    if (nextPin.length === 4) {
      verifyingPinRef.current = true;
      setVerifyingPin(true);
      try {
        const isValid = await verifyAppPin(nextPin);
        if (isValid) {
          completeAuthorizedUnlock();
        } else {
          triggerErrorHaptic();
          triggerShake();
          setPin('');
          if (isLockedOut()) {
            setErrorMessage(`Too many failed attempts. Try again in ${getRemainingLockoutSeconds()}s.`);
          } else {
            setErrorMessage('Incorrect Security PIN. Please try again.');
          }
        }
      } finally {
        verifyingPinRef.current = false;
        setVerifyingPin(false);
      }
    }
  };

  const handleDelete = () => {
    if (isLockedOut() || unlockingVault || verifyingPinRef.current) return;
    setPin((prev) => prev.slice(0, -1));
    setErrorMessage('');
  };

  const handleForgotPin = () => {
    Alert.alert(
      'Forgot Security PIN?',
      'If you have forgotten your 4-digit PIN, you can sign out of your account. Signing out will securely reset the app lock on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out & Reset Lock',
          style: 'destructive',
          onPress: async () => {
            await disableAppLock();
            onUnlock();
            try {
              await signOut();
            } catch {}
          },
        },
      ]
    );
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent={false} animationType={reduceMotion ? 'none' : 'fade'} statusBarTranslucent>
      <StatusBar barStyle="dark-content" backgroundColor={androidStatusBarBg(colors.background)} />
      <Animated.View
        style={[
          styles.container,
          {
            backgroundColor: colors.background,
            opacity: vaultOpacityAnim,
            transform: [{ scale: vaultScaleAnim }],
          },
        ]}
      >
        {/* Header Branding */}
        <View style={styles.header}>
          <View style={[styles.logoBadge, { backgroundColor: colors.surface }]}>
            <Ionicons
              name={unlockingVault ? 'lock-open' : 'shield-checkmark'}
              size={36}
              color={colors.primary}
            />
          </View>
          <Text style={[styles.title, { color: colors.text }]}>Suffah</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Protected for Your Privacy &amp; Purdah
          </Text>
        </View>

        {/* Accessible Mode Switcher: Standard Keypad <-> Safe Dial */}
        <View style={[styles.modeToggleRow, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
          <TouchableOpacity
            style={[styles.modeBtn, inputMode === 'keypad' && { backgroundColor: colors.primary }]}
            onPress={() => setInputMode('keypad')}
            accessibilityRole="tab"
            accessibilityLabel="Keypad input mode"
            accessibilityState={{ selected: inputMode === 'keypad' }}
          >
            <Ionicons name="keypad-outline" size={14} color={inputMode === 'keypad' ? colors.white : colors.textSecondary} />
            <Text style={[styles.modeBtnText, { color: inputMode === 'keypad' ? colors.white : colors.textSecondary }]}>
              Keypad
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, inputMode === 'dial' && { backgroundColor: colors.primary }]}
            onPress={() => setInputMode('dial')}
            accessibilityRole="tab"
            accessibilityLabel="Safe dial input mode"
            accessibilityState={{ selected: inputMode === 'dial' }}
          >
            <Ionicons name="disc-outline" size={14} color={inputMode === 'dial' ? colors.white : colors.textSecondary} />
            <Text style={[styles.modeBtnText, { color: inputMode === 'dial' ? colors.white : colors.textSecondary }]}>
              Safe Dial
            </Text>
          </TouchableOpacity>
        </View>

        {/* PIN Dots Display */}
        <Animated.View style={[styles.dotsContainer, { transform: [{ translateX: shakeAnim }] }]}>
          {[0, 1, 2, 3].map((index) => {
            const isFilled = index < pin.length;
            return (
              <View
                key={index}
                style={[
                  styles.dot,
                  isFilled ? styles.dotFilled : styles.dotEmpty,
                  errorMessage ? styles.dotError : null,
                ]}
              />
            );
          })}
        </Animated.View>

        {/* Error / Lockout / Verifying Message */}
        <View style={styles.messageBox} accessibilityLiveRegion="polite">
          {verifyingPin ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.promptText}>Verifying PIN...</Text>
            </View>
          ) : lockoutSecs > 0 ? (
            <Text style={styles.errorText}>
              Security lockout: Try again in {lockoutSecs} seconds
            </Text>
          ) : errorMessage ? (
            <Text style={styles.errorText}>{errorMessage}</Text>
          ) : (
            <Text style={styles.promptText}>Enter 4-Digit PIN to unlock</Text>
          )}
        </View>

        {/* Keypad Grid OR Tactile Safe Dial */}
        {inputMode === 'dial' ? (
          <SafeDialPad
            disabled={lockoutSecs > 0 || unlockingVault || verifyingPin}
            onSelectDigit={(d) => {
              void handleKeyPress(d);
            }}
            onDelete={handleDelete}
            onBiometricPress={triggerBiometricAuth}
            hasBiometrics={hasBiometrics}
            canDelete={pin.length > 0 && !verifyingPin}
          />
        ) : (
          <View style={styles.keypad}>
            {[
              ['1', '2', '3'],
              ['4', '5', '6'],
              ['7', '8', '9'],
            ].map((row, rIdx) => (
              <View key={rIdx} style={styles.keypadRow}>
                {row.map((num) => (
                  <TouchableOpacity
                    key={num}
                    accessibilityRole="button"
                    accessibilityLabel={`Digit ${num}`}
                    accessibilityState={{ disabled: lockoutSecs > 0 || unlockingVault || verifyingPin }}
                    style={[styles.keyButton, verifyingPin && { opacity: 0.6 }]}
                    onPress={() => handleKeyPress(num)}
                    disabled={lockoutSecs > 0 || unlockingVault || verifyingPin}
                    activeOpacity={0.65}
                  >
                    <Text style={styles.keyText}>{num}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ))}

            {/* Bottom row: Biometric, 0, Backspace */}
            <View style={styles.keypadRow}>
              {hasBiometrics ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Unlock with biometrics"
                  accessibilityState={{ disabled: lockoutSecs > 0 || unlockingVault || verifyingPin }}
                  style={[styles.keyButton, styles.bioButton, verifyingPin && { opacity: 0.6 }]}
                  onPress={triggerBiometricAuth}
                  disabled={lockoutSecs > 0 || unlockingVault || verifyingPin}
                  activeOpacity={0.65}
                >
                  <Ionicons name="finger-print" size={28} color={COLORS.primary} />
                </TouchableOpacity>
              ) : (
                <View style={styles.keyButtonPlaceholder} />
              )}

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Digit 0"
                accessibilityState={{ disabled: lockoutSecs > 0 || unlockingVault || verifyingPin }}
                style={[styles.keyButton, verifyingPin && { opacity: 0.6 }]}
                onPress={() => handleKeyPress('0')}
                disabled={lockoutSecs > 0 || unlockingVault || verifyingPin}
                activeOpacity={0.65}
              >
                <Text style={styles.keyText}>0</Text>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Delete last PIN digit"
                accessibilityState={{ disabled: lockoutSecs > 0 || unlockingVault || verifyingPin || pin.length === 0 }}
                style={[styles.keyButton, styles.deleteButton, verifyingPin && { opacity: 0.6 }]}
                onPress={handleDelete}
                disabled={lockoutSecs > 0 || unlockingVault || verifyingPin || pin.length === 0}
                activeOpacity={0.65}
              >
                <Ionicons name="backspace-outline" size={24} color={pin.length > 0 && !verifyingPin ? COLORS.textMain : '#CBD5E1'} />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Forgot PIN Action */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Forgot PIN"
          style={styles.forgotBtn}
          onPress={handleForgotPin}
          activeOpacity={0.7}
        >
          <Text style={styles.forgotText}>Forgot PIN?</Text>
        </TouchableOpacity>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F2E9',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  header: {
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  modeToggleRow: {
    flexDirection: 'row',
    borderRadius: 20,
    borderWidth: 1,
    padding: 3,
    gap: 4,
    marginBottom: SPACING.md,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E8F5EE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    borderWidth: 1.5,
    borderColor: '#C8E6D3',
    ...SHADOWS.header,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textMain,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  dotsContainer: {
    flexDirection: 'row',
    gap: 20,
    marginBottom: SPACING.md,
    height: 24,
    alignItems: 'center',
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  dotEmpty: {
    borderWidth: 2,
    borderColor: '#94A3B8',
    backgroundColor: 'transparent',
  },
  dotFilled: {
    backgroundColor: COLORS.primary,
  },
  dotError: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  messageBox: {
    height: 24,
    marginBottom: SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  promptText: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '600',
    textAlign: 'center',
  },
  keypad: {
    width: '100%',
    maxWidth: 280,
    gap: 14,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  keyButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.card,
  },
  keyButtonPlaceholder: {
    width: 72,
    height: 72,
  },
  keyText: {
    fontSize: 26,
    fontWeight: '600',
    color: COLORS.textMain,
  },
  bioButton: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  deleteButton: {
    backgroundColor: '#F8FAFC',
  },
  forgotBtn: {
    marginTop: SPACING.xl,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  forgotText: {
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
