import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { triggerLightHaptic, triggerSuccessHaptic } from '@/lib/motion';

export interface PerforatedPassInfo {
  title: string;
  subtitle?: string;
  teacherName?: string;
  studentName?: string;
  badgeText?: string;
  statusLabel?: string;
}

interface PerforatedPassModalProps {
  visible: boolean;
  pass: PerforatedPassInfo | null;
  onClose: () => void;
  /** Called ONLY after tear gesture or accessible button confirms pass entry */
  onProceed: () => void;
}

const TEAR_THRESHOLD = 95;

/**
 * Interactive perforated class-entry pass modal (#5 Ticket Tear).
 * Users can swipe left or right across the dotted tear line OR tap
 * the accessible "Enter Class" button alternative. Never alters backend
 * enrollment status by itself; only launches already-verified enrolled entry.
 */
export function PerforatedPassModal({
  visible,
  pass,
  onClose,
  onProceed,
}: PerforatedPassModalProps) {
  const { colors, reduceMotion } = useTheme();
  const [torn, setTorn] = useState(false);

  const swipeX = useRef(new Animated.Value(0)).current;
  const splitProgress = useRef(new Animated.Value(0)).current;
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  const tornRef = useRef(false);
  tornRef.current = torn;

  useEffect(() => {
    if (visible) {
      setTorn(false);
      swipeX.setValue(0);
      splitProgress.setValue(0);
    }
  }, [splitProgress, swipeX, visible]);

  const completeTear = useCallback(() => {
    if (tornRef.current) return;
    setTorn(true);
    triggerSuccessHaptic();
    if (reduceMotionRef.current) {
      onProceed();
      return;
    }
    Animated.timing(splitProgress, {
      toValue: 1,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      onProceed();
    });
  }, [onProceed, splitProgress]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        !tornRef.current && Math.abs(gs.dx) > 12 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.4,
      onPanResponderMove: (_, gs) => {
        if (reduceMotionRef.current || tornRef.current) return;
        const clamped = Math.max(-160, Math.min(160, gs.dx));
        swipeX.setValue(clamped);
      },
      onPanResponderRelease: (_, gs) => {
        if (tornRef.current) return;
        if (Math.abs(gs.dx) >= TEAR_THRESHOLD) {
          completeTear();
        } else {
          Animated.spring(swipeX, {
            toValue: 0,
            friction: 6,
            tension: 120,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        if (!tornRef.current) {
          Animated.spring(swipeX, {
            toValue: 0,
            friction: 6,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  if (!pass) return null;

  const topTranslateY = splitProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -18],
  });
  const topRotate = splitProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-3deg'],
  });
  const bottomTranslateY = splitProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 24],
  });
  const bottomRotate = splitProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '4deg'],
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.background }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalHeading, { color: colors.text }]}>
              Madrasa Class Entry Pass
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close class pass"
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Top Ticket Body */}
          <Animated.View
            style={[
              styles.ticketTop,
              {
                backgroundColor: colors.primaryDeep,
                borderColor: colors.gold,
                transform: [
                  { translateY: topTranslateY },
                  { rotate: topRotate },
                ],
              },
            ]}
          >
            <View style={styles.ticketBadgeRow}>
              <Text style={styles.ticketBadge}>{pass.badgeText || 'VERIFIED ENROLLMENT PASS'}</Text>
              <Ionicons name="shield-checkmark" size={16} color={colors.gold} />
            </View>
            <Text style={styles.ticketTitle} numberOfLines={2}>
              {pass.title}
            </Text>
            {pass.teacherName ? (
              <Text style={styles.ticketMeta}>Ustaadha: {pass.teacherName}</Text>
            ) : null}
            {pass.studentName ? (
              <Text style={styles.ticketMeta}>Student: {pass.studentName}</Text>
            ) : null}
          </Animated.View>

          {/* Perforated Tear Line Zone */}
          <View
            style={styles.perforationZone}
            {...panResponder.panHandlers}
            accessible
            accessibilityLabel="Perforated ticket tear line. Swipe horizontally to tear pass, or use Enter Class button below."
          >
            <View style={[styles.notchLeft, { backgroundColor: colors.background }]} />
            <View style={styles.dottedTrack}>
              {Array.from({ length: 18 }).map((_, idx) => (
                <View key={idx} style={[styles.dotSegment, { backgroundColor: colors.gold }]} />
              ))}
            </View>
            <Animated.View
              style={[
                styles.scissorHandle,
                {
                  backgroundColor: colors.gold,
                  transform: [{ translateX: swipeX }],
                },
              ]}
            >
              <Ionicons name="cut-outline" size={15} color="#043C32" />
              <Text style={styles.tearHintText}>
                {torn ? 'Torn ✓' : 'Swipe across to tear'}
              </Text>
            </Animated.View>
            <View style={[styles.notchRight, { backgroundColor: colors.background }]} />
          </View>

          {/* Bottom Detachable Ticket Stub */}
          <Animated.View
            style={[
              styles.ticketStub,
              {
                backgroundColor: colors.surface,
                borderColor: colors.gold,
                transform: [
                  { translateY: bottomTranslateY },
                  { rotate: bottomRotate },
                ],
              },
            ]}
          >
            <View>
              <Text style={[styles.stubLabel, { color: colors.textSecondary }]}>STATUS</Text>
              <Text style={[styles.stubValue, { color: colors.primary }]}>
                {pass.statusLabel || 'Active Enrolled Sabaq'}
              </Text>
            </View>
            <View style={[styles.stubChip, { backgroundColor: colors.goldBg, borderColor: colors.goldBorder }]}>
              <Text style={[styles.stubChipText, { color: colors.goldText }]}>ADMIT ONE</Text>
            </View>
          </Animated.View>

          {/* Accessible Button Alternative */}
          <TouchableOpacity
            style={[styles.enterBtn, { backgroundColor: colors.primary }]}
            onPress={() => {
              triggerLightHaptic();
              completeTear();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Enter class for ${pass.title}`}
            activeOpacity={0.85}
          >
            <Ionicons name="enter-outline" size={18} color={colors.white} />
            <Text style={[styles.enterBtnText, { color: colors.white }]}>
              Tear &amp; Enter Class
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  sheet: {
    borderRadius: 24,
    padding: SPACING.lg,
    ...SHADOWS.premiumCard,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  modalHeading: {
    fontSize: 16,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  ticketTop: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    padding: SPACING.md,
  },
  ticketBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  ticketBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#D8C28A',
    letterSpacing: 1,
  },
  ticketTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  ticketMeta: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  perforationZone: {
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  notchLeft: {
    position: 'absolute',
    left: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  notchRight: {
    position: 'absolute',
    right: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  dottedTrack: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dotSegment: {
    width: 6,
    height: 2,
    borderRadius: 1,
    opacity: 0.7,
  },
  scissorHandle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 14,
  },
  tearHintText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#043C32',
  },
  ticketStub: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    borderWidth: 1.5,
    borderTopWidth: 0,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  stubLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  stubValue: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  stubChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  stubChipText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  enterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: RADIUS.full,
    paddingVertical: 14,
  },
  enterBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
