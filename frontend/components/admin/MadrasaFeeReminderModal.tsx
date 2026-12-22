import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING, SHADOWS } from '@/constants/theme';
import { Organization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { SUFFAH_SUPPORT_EMAIL } from '@/lib/links';

const OWNER_BILLING_WHATSAPP = '916366919122';

export function isOrgFeePending(org: Organization | null | undefined, orgId?: string | null): boolean {
  const resolvedId = (org?.id || orgId || '').trim();
  if (!resolvedId || resolvedId === DEFAULT_ORGANIZATION_ID) return false;
  if (!org) return false;
  const payStatus = (org.payment_status || 'pending').trim().toLowerCase();
  return payStatus !== 'received' && payStatus !== 'waived' && payStatus !== 'not_required';
}

interface MadrasaFeeReminderModalProps {
  visible: boolean;
  organization: Organization | null;
  adminEmail?: string | null;
  onDismiss: () => void;
}

export function MadrasaFeeReminderModal({
  visible,
  organization,
  adminEmail,
  onDismiss,
}: MadrasaFeeReminderModalProps) {
  if (!visible || !organization) return null;

  const orgName = organization.name || 'Your Madrasa';
  const orgId = organization.id;

  const handleOpenWhatsAppBilling = async () => {
    const message = [
      'Assalamu Alaikum Suffah Team,',
      '',
      `Main apne Madrasa *${orgName}* (ID: ${orgId}) ki platform fee pay karke permanent activation karwana chahta/chahti hoon.`,
      adminEmail ? `Admin Email: ${adminEmail}` : '',
      '',
      'Kripya payment details share karein.',
    ]
      .filter(Boolean)
      .join('\n');

    const webUrl = `https://wa.me/${OWNER_BILLING_WHATSAPP}?text=${encodeURIComponent(message)}`;
    const directUrl = `whatsapp://send?phone=${OWNER_BILLING_WHATSAPP}&text=${encodeURIComponent(message)}`;

    try {
      if (Platform.OS === 'android') {
        await Linking.openURL(webUrl);
      } else {
        const canOpen = await Linking.canOpenURL(directUrl);
        await Linking.openURL(canOpen ? directUrl : webUrl);
      }
    } catch {
      Alert.alert(
        'Contact Suffah Platform Team',
        `WhatsApp: +91 63669 19122\nEmail: ${SUFFAH_SUPPORT_EMAIL}\n\nMadrasa ID: ${orgId}`
      );
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card} testID="madrasa-fee-reminder-modal">
          <View style={styles.topAccent} />

          <View style={styles.headerRow}>
            <View style={styles.iconCircle}>
              <Ionicons name="notifications-circle" size={26} color="#B45309" />
            </View>
            <TouchableOpacity
              onPress={onDismiss}
              style={styles.closeIconBtn}
              accessibilityRole="button"
              accessibilityLabel="Close reminder for now"
            >
              <Ionicons name="close" size={20} color="#71817B" />
            </TouchableOpacity>
          </View>

          <View style={styles.badge}>
            <Text style={styles.badgeText}>MADRASA ACTIVATION & FEE REMINDER</Text>
          </View>

          <Text style={styles.title}>Platform Fee Payment Pending</Text>
          <Text style={styles.urduSubtitle}>اپنا مدرسہ مکمل طور پر فعال کرنے کے لیے فیس کی ادائیگی کریں</Text>

          <Text style={styles.bodyText}>
            Aapka madrasa <Text style={styles.boldText}>{orgName}</Text> abhi full access ke saath chal raha hai, lekin platform activation fee abhi <Text style={styles.pendingHighlight}>Pending</Text> hai.
          </Text>

          <View style={styles.infoBox}>
            <Ionicons name="information-circle" size={18} color="#075B49" style={{ marginTop: 1 }} />
            <Text style={styles.infoBoxText}>
              Admissions, live classes, aur direct UPI fee collection bina kisi rukawat ke chalte rahenge. Activation confirm hone ke baad ye reminder hat jayega — details ke liye WhatsApp par baat karein.
            </Text>
          </View>

          <Text style={styles.metaLine}>
            Madrasa ID: <Text style={styles.metaCode}>{orgId}</Text>
          </Text>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleOpenWhatsAppBilling}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Pay madrasa fee on WhatsApp"
          >
            <Ionicons name="logo-whatsapp" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text style={styles.primaryBtnText}>Pay Fee & Activate Madrasa</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={onDismiss}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Remind me later about madrasa fee"
          >
            <Text style={styles.secondaryBtnText}>Remind Me Later (Continue Using)</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    overflow: 'hidden',
    ...SHADOWS.card,
  },
  topAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: '#D97706',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 12,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeIconBtn: {
    padding: 6,
    borderRadius: 16,
    backgroundColor: '#F0ECE1',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    marginBottom: 8,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#17332C',
    marginBottom: 4,
  },
  urduSubtitle: {
    fontSize: 14,
    color: '#075B49',
    fontWeight: '600',
    marginBottom: 12,
  },
  bodyText: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    marginBottom: 12,
  },
  boldText: {
    fontWeight: '700',
    color: '#17332C',
  },
  pendingHighlight: {
    fontWeight: '800',
    color: '#B45309',
  },
  infoBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: RADIUS.md,
    padding: 12,
    marginBottom: 10,
  },
  infoBoxText: {
    flex: 1,
    fontSize: 12.5,
    color: '#075B49',
    lineHeight: 18,
  },
  metaLine: {
    fontSize: 12,
    color: '#71817B',
    marginBottom: 16,
  },
  metaCode: {
    fontWeight: '700',
    color: '#17332C',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    marginBottom: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: RADIUS.lg,
    backgroundColor: '#F7F5EF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
  },
  secondaryBtnText: {
    color: '#71817B',
    fontSize: 13.5,
    fontWeight: '600',
  },
});
