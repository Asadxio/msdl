import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Alert,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';
import { UserProfile } from '@/context/AuthContext';
import { useActiveOrganization, resolveOrgHelpline } from '@/lib/tenantContext';
import { getStudentPortalTag, getStudentRoleUrdu } from '@/lib/studentLabels';

export const OFFICIAL_SENDER_NUMBER = '+916366919122';
export const OFFICIAL_HELPLINE_URL = 'https://wa.me/916366919122';

export interface PremiumWelcomeCardProps {
  profile: UserProfile | null;
  onExplore?: () => void;
  onDismiss?: () => void;
  testID?: string;
}

export function PremiumWelcomeCard({
  profile,
  onExplore,
  onDismiss,
  testID = 'premium-welcome-card',
}: PremiumWelcomeCardProps) {
  const { colors, isDark } = useDesignTokens();
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fadeAnim] = useState(new Animated.Value(1));
  const { activeOrg, isDefaultOrg } = useActiveOrganization();

  const uid = profile?.uid || '';
  const studentName = profile?.name?.trim() || getStudentRoleUrdu(profile?.gender, activeOrg?.id);
  const portalTag = getStudentPortalTag(profile?.gender, activeOrg?.id);
  const isFemaleOrg = isDefaultOrg || profile?.gender === 'female';
  const isStudentVerified = profile?.status === 'approved';
  const storageKey = `@mslb_welcome_dismissed_${uid}`;

  useEffect(() => {
    if (!uid) return;
    AsyncStorage.getItem(storageKey)
      .then((val) => {
        if (val === 'true') {
          setDismissed(true);
        }
      })
      .catch(() => {});
  }, [uid, storageKey]);

  const handleDismiss = async () => {
    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 240,
      useNativeDriver: true,
    }).start(async () => {
      setDismissed(true);
      if (uid) {
        await AsyncStorage.setItem(storageKey, 'true').catch(() => {});
      }
      onDismiss?.();
    });
  };

  const handleExplore = () => {
    void handleDismiss();
    onExplore?.();
  };

  const handleWhatsAppContact = async () => {
    const prefilledText = `Assalamu Alaikum, main ${studentName} hoon. Maine ${activeOrg?.name || 'Madrasa'} mein registration kiya hai.`;
    const helpline = resolveOrgHelpline(activeOrg, prefilledText);

    if (!helpline.webUrl) {
      Alert.alert(
        'Madrasa Support',
        helpline.email
          ? `Apne madrasa (${helpline.orgName}) se rabta karne ke liye email karein: ${helpline.email}`
          : `${helpline.orgName} ne abhi WhatsApp helpline number add nahi kiya hai. Kripya apne madrasa administrator se rabta karein.`
      );
      return;
    }

    const fallbackNumber =
      helpline.displayPhone || (helpline.isDefaultOrg ? OFFICIAL_SENDER_NUMBER : helpline.digits);

    try {
      const canOpen = await Linking.canOpenURL(helpline.webUrl);
      if (canOpen) {
        await Linking.openURL(helpline.webUrl);
      } else {
        Alert.alert(
          'WhatsApp Helpline',
          `Madrasa helpline par rabta farmayein:\n${fallbackNumber}\n\n(WhatsApp application device par open nahi ho saki).`,
          [
            { text: 'Cancel', style: 'cancel' },
            ...(helpline.digits
              ? [
                  {
                    text: 'Call Helpline',
                    onPress: () => Linking.openURL(`tel:+${helpline.digits}`).catch(() => {}),
                  },
                ]
              : []),
          ]
        );
      }
    } catch {
      Alert.alert(
        'WhatsApp Helpline',
        `Helpline: ${fallbackNumber}\n\nKripya is contact par apne madrasa se rabta karein.`
      );
    }
  };

  if (dismissed) {
    return null;
  }

  const primaryAccent = isDark ? colors.goldBright : colors.primary;

  return (
    <Animated.View
      style={[
        styles.outerContainer,
        {
          opacity: fadeAnim,
          backgroundColor: colors.surface,
          borderColor: isDark ? colors.border : '#E8DFD1',
        },
      ]}
      testID={testID}
    >
      <View style={[styles.topGoldBar, { backgroundColor: colors.secondary }]} />

      <View style={styles.cardContent}>
        {/* Compact Dismissible Strip Header */}
        <View style={styles.compactRow}>
          <TouchableOpacity
            style={styles.compactLeft}
            onPress={() => setExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={
              expanded ? 'Collapse welcome details' : 'Expand welcome details'
            }
            accessibilityState={{ expanded }}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.portalTagPill,
                { backgroundColor: isDark ? colors.emeraldTint : 'rgba(7, 91, 73, 0.08)' },
              ]}
            >
              <Ionicons name="school-outline" size={12} color={primaryAccent} />
              <Text style={[styles.portalTagText, { color: primaryAccent }]} numberOfLines={1}>
                {isStudentVerified ? 'Admission Verified' : portalTag}
              </Text>
            </View>
            <Text style={[styles.compactTitle, { color: colors.textMain }]} numberOfLines={1}>
              {isStudentVerified
                ? `${activeOrg?.name || 'Suffah'} • Active`
                : `Welcome to ${activeOrg?.name || 'Suffah'}`}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.expandBtn,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
            onPress={() => setExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Hide welcome card' : 'Show welcome details'}
            accessibilityState={{ expanded }}
            activeOpacity={0.8}
          >
            <Text style={[styles.expandBtnText, { color: primaryAccent }]}>
              {expanded ? 'Less' : 'Details'}
            </Text>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={primaryAccent}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.closeButton, { backgroundColor: colors.surfaceAlt }]}
            onPress={handleDismiss}
            accessibilityRole="button"
            accessibilityLabel="Dismiss welcome message"
            activeOpacity={0.7}
            testID="welcome-card-dismiss-button"
          >
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {expanded && (
          <View style={styles.expandedBody}>
            <Text style={[styles.salamText, { color: colors.goldText }]}>
              السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللهِ وَبَرَكَاتُهُ
            </Text>

            <View style={styles.greetingContainer}>
              <Text style={[styles.welcomeEyebrow, { color: colors.goldText }]}>
                KHAIR MAQDAM • {activeOrg?.name ? activeOrg.name.toUpperCase() : 'SUFFAH'}
              </Text>
              <Text style={[styles.introParagraph, { color: colors.textSecondary }]}>
                {activeOrg?.name || 'Madrasa'} mein aapka dilli khair-maqdam hai!{' '}
                {isStudentVerified
                  ? 'Aapka dakhila mukammal aur tasdeeq shuda hai.'
                  : 'Aapka admission registration kamyabi ke saath receive ho gaya hai.'}
              </Text>
            </View>

            <View
              style={[
                styles.infoBox,
                {
                  backgroundColor: isDark ? colors.emeraldTint : '#F0F9F5',
                  borderStartColor: isStudentVerified ? '#059669' : colors.primary,
                },
              ]}
            >
              <View style={styles.infoBoxHeader}>
                <Ionicons
                  name={isStudentVerified ? 'checkmark-circle' : 'shield-checkmark'}
                  size={17}
                  color={isStudentVerified ? '#059669' : primaryAccent}
                />
                <Text
                  style={[
                    styles.infoBoxTitle,
                    { color: isStudentVerified ? (isDark ? '#6EE7B7' : '#059669') : primaryAccent },
                  ]}
                >
                  {isStudentVerified
                    ? 'Admission Verified & Enrolled Active'
                    : 'Admission & Verification Status'}
                </Text>
              </View>
              <Text style={[styles.infoBoxBody, { color: colors.textMain }]}>
                {isStudentVerified
                  ? isFemaleOrg
                    ? "Alhamdulillah! Idara ki janib se aapka dakhila tasdeeq shuda hai. Aapke darjaat, live interactive dars, audio library aur tamam talibat sahuliyat fa'al (active) hain."
                    : "Alhamdulillah! Idara ki janib se aapka dakhila tasdeeq shuda hai. Aapke darjaat, live classes, audio library aur tamam student sahuliyat fa'al (active) hain."
                  : 'Sharah aur Idara ke qawaid o zawabit ki tameel ke tehat intizamia aapki darkhwast ka jaiza le rahi hai. Verification ke baad aapke darjaat ke asbaaq aur live classes activate ho jayenge.'}
              </Text>
            </View>

            <View style={styles.featuresList}>
              <View style={styles.featureItem}>
                <View style={[styles.featureIconWrap, { backgroundColor: colors.surfaceAlt }]}>
                  <Ionicons name="radio-outline" size={16} color={primaryAccent} />
                </View>
                <View style={styles.featureTextWrap}>
                  <Text style={[styles.featureHeading, { color: colors.textMain }]}>
                    Live Audio Classes (Purdah)
                  </Text>
                  <Text style={[styles.featureSub, { color: colors.textMuted }]}>
                    {isFemaleOrg
                      ? 'Muallimat ke saath parde ke ehtemam ke tehat audio dars'
                      : 'Faculty ke saath live audio aur dars'}
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={[styles.featureIconWrap, { backgroundColor: colors.surfaceAlt }]}>
                  <Ionicons name="library-outline" size={16} color={colors.goldText} />
                </View>
                <View style={styles.featureTextWrap}>
                  <Text style={[styles.featureHeading, { color: colors.textMain }]}>
                    Recorded Lessons &amp; Library
                  </Text>
                  <Text style={[styles.featureSub, { color: colors.textMuted }]}>
                    Muntakhib kutub aur mehfooz audio asbaaq
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={[styles.featureIconWrap, { backgroundColor: colors.surfaceAlt }]}>
                  <Ionicons name="chatbubbles-outline" size={16} color={primaryAccent} />
                </View>
                <View style={styles.featureTextWrap}>
                  <Text style={[styles.featureHeading, { color: colors.textMain }]}>
                    Teacher Q&amp;A &amp; Guidance
                  </Text>
                  <Text style={[styles.featureSub, { color: colors.textMuted }]}>
                    Ilmi rehnumai aur sawal o jawab ki sahulat
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <View style={[styles.featureIconWrap, { backgroundColor: colors.surfaceAlt }]}>
                  <Ionicons name="time-outline" size={16} color={colors.goldText} />
                </View>
                <View style={styles.featureTextWrap}>
                  <Text style={[styles.featureHeading, { color: colors.textMain }]}>
                    Prayer Times, Qibla &amp; Quran
                  </Text>
                  <Text style={[styles.featureSub, { color: colors.textMuted }]}>
                    Namaz ke auqat aur Qurani darsgah
                  </Text>
                </View>
              </View>
            </View>

            {isDefaultOrg && (
              <View style={styles.levelsContainer}>
                <Text style={[styles.levelsEyebrow, { color: colors.textMuted }]}>
                  Academic Levels:
                </Text>
                <View style={styles.levelsRow}>
                  {['Rabiya', 'Ula', 'Aaidadiya', 'Salisa', 'Qirat'].map((level) => (
                    <View
                      key={level}
                      style={[
                        styles.levelBadge,
                        { backgroundColor: colors.goldBg, borderColor: colors.goldBorder },
                      ]}
                    >
                      <Text style={[styles.levelBadgeText, { color: colors.goldText }]}>
                        {level}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            <View style={styles.actionButtonsRow}>
              <TouchableOpacity
                style={[styles.exploreButton, { backgroundColor: colors.primary }]}
                onPress={handleExplore}
                accessibilityRole="button"
                accessibilityLabel="Explore the App"
                activeOpacity={0.85}
                testID="welcome-card-explore-button"
              >
                <Ionicons name="compass-outline" size={17} color="#FFFFFF" />
                <Text style={styles.exploreButtonText}>Explore App</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.whatsAppButton,
                  { backgroundColor: colors.surface, borderColor: '#25D366' },
                ]}
                onPress={handleWhatsAppContact}
                accessibilityRole="button"
                accessibilityLabel="WhatsApp par Rabta Karein"
                activeOpacity={0.85}
                testID="welcome-card-whatsapp-button"
              >
                <Ionicons name="logo-whatsapp" size={17} color="#25D366" />
                <Text
                  style={[
                    styles.whatsAppButtonText,
                    { color: isDark ? '#6EE7B7' : '#128C7E' },
                  ]}
                >
                  Helpline
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.disclaimerText, { color: colors.textMuted }]}>
              {activeOrg?.phone || activeOrg?.whatsapp_contact || isDefaultOrg
                ? `Rabta: ${activeOrg?.whatsapp_contact || activeOrg?.phone || OFFICIAL_SENDER_NUMBER} • ${activeOrg?.name || 'Suffah Digital Madrasa'}`
                : activeOrg?.email
                  ? `Rabta: ${activeOrg.email} • ${activeOrg?.name || 'Suffah Digital Madrasa'}`
                  : activeOrg?.name || 'Suffah Digital Madrasa'}
            </Text>
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.md,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    borderWidth: 1,
    ...SHADOWS.card,
  },
  topGoldBar: {
    height: 3,
    width: '100%',
  },
  cardContent: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compactLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  portalTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  portalTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  compactTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  expandBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  expandedBody: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(198, 161, 91, 0.35)',
  },
  salamText: {
    fontSize: 16,
    lineHeight: 30,
    fontFamily: SUFFAH_FONT_FAMILIES.quranArabic,
    textAlign: 'center',
    writingDirection: 'rtl',
    marginBottom: 4,
  },
  greetingContainer: {
    marginBottom: SPACING.sm,
  },
  welcomeEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  introParagraph: {
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 4,
  },
  infoBox: {
    borderStartWidth: 3,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.sm,
  },
  infoBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  infoBoxTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
  },
  infoBoxBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  featuresList: {
    marginVertical: SPACING.xs,
    gap: 6,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  featureIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  featureTextWrap: {
    flex: 1,
  },
  featureHeading: {
    fontSize: 13,
    fontWeight: '700',
  },
  featureSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  levelsContainer: {
    marginTop: 8,
    marginBottom: SPACING.sm,
  },
  levelsEyebrow: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  levelsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  levelBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
  },
  levelBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  exploreButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: RADIUS.md,
    ...SHADOWS.card,
  },
  exploreButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  whatsAppButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: RADIUS.md,
  },
  whatsAppButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  disclaimerText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
  },
});
