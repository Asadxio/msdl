import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { triggerLightHaptic, triggerSuccessHaptic } from '@/lib/motion';
import { useActiveOrganization } from '@/lib/tenantContext';
import {
  exportAndShareReceipt,
  shareReceiptToWhatsApp,
  formatCategoryLabel,
  type FeeReceiptData,
} from '@/lib/receiptGenerator';

interface IslamicReceiptModalProps {
  visible: boolean;
  receipt: FeeReceiptData | null;
  onClose: () => void;
}

export const IslamicReceiptModal: React.FC<IslamicReceiptModalProps> = ({
  visible,
  receipt,
  onClose,
}) => {
  const [exporting, setExporting] = useState(false);
  const { activeOrg } = useActiveOrganization();
  const { reduceMotion } = useTheme();
  const unrollY = useRef(new Animated.Value(0)).current;
  const unrollOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible || !receipt) return;
    if (reduceMotion) {
      unrollY.setValue(0);
      unrollOpacity.setValue(1);
      triggerSuccessHaptic();
      return;
    }

    unrollY.stopAnimation();
    unrollOpacity.stopAnimation();
    unrollY.setValue(-130);
    unrollOpacity.setValue(0.25);
    triggerLightHaptic();

    Animated.parallel([
      Animated.timing(unrollY, {
        toValue: 0,
        duration: 580,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }),
      Animated.timing(unrollOpacity, {
        toValue: 1,
        duration: 420,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        triggerSuccessHaptic();
      }
    });
  }, [receipt, reduceMotion, unrollOpacity, unrollY, visible]);

  if (!receipt) return null;

  const handleExportShare = async () => {
    setExporting(true);
    try {
      await exportAndShareReceipt(receipt);
    } catch (err: any) {
      Alert.alert('Export Error', err?.message || 'Failed to export receipt.');
    } finally {
      setExporting(false);
    }
  };

  const handleWhatsAppShare = async () => {
    try {
      await shareReceiptToWhatsApp(receipt);
    } catch (err: any) {
      Alert.alert('WhatsApp Error', err?.message || 'Failed to open WhatsApp.');
    }
  };

  const categoryLabel = formatCategoryLabel(receipt.category);

  return (
    <Modal visible={visible} animationType={reduceMotion ? 'none' : 'fade'} transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.receiptIconCircle}>
                <Ionicons name="receipt" size={18} color={COLORS.secondary} />
              </View>
              <View>
                <Text style={styles.headerTitle}>Official Fee Receipt</Text>
                <Text style={styles.headerSub}>{activeOrg?.name || 'Suffah Digital Madrasa'}</Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Close payment receipt">
              <Ionicons name="close" size={22} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* Printer Output Slot */}
            <View style={styles.printerSlotWrap} accessible={false}>
              <View style={styles.printerSlotBar} />
            </View>

            {/* Unrolling Parchment Receipt Body */}
            <View style={styles.printerMask}>
              <Animated.View
                style={[
                  styles.receiptPaper,
                  {
                    opacity: unrollOpacity,
                    transform: [{ translateY: unrollY }],
                  },
                ]}
              >
              {/* Islamic Calligraphy Top */}
              <View style={styles.paperHeader}>
                <Text style={styles.bismillahText}>بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيم</Text>
                <Text style={styles.madrasaNameText}>
                  {activeOrg?.name_arabic || (activeOrg?.slug === 'mslb' || !activeOrg ? 'مدرسۃ السالکات للبنات' : activeOrg.name)}
                </Text>
                <Text style={styles.voucherBadgeText}>VERIFIED ELECTRONIC RECEIPT</Text>
              </View>

              {/* Receipt Metadata Row */}
              <View style={styles.metaRow}>
                <View>
                  <Text style={styles.metaLabel}>RECEIPT NO.</Text>
                  <Text style={styles.metaSerial}>{receipt.receiptId}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.metaLabel}>DATE</Text>
                  <Text style={styles.metaVal}>{receipt.issueDateGregorian}</Text>
                  {receipt.issueDateHijri ? (
                    <Text style={styles.metaHijri}>{receipt.issueDateHijri}</Text>
                  ) : null}
                </View>
              </View>

              {/* Student Name Card */}
              <View style={styles.studentCard}>
                <Text style={styles.metaLabel}>RECEIVED FROM</Text>
                <Text style={styles.studentName}>{receipt.studentName}</Text>
                {receipt.studentEmail ? (
                  <Text style={styles.studentEmail}>{receipt.studentEmail}</Text>
                ) : null}
                {receipt.studentId ? (
                  <Text style={styles.studentId}>Roll / UID: {receipt.studentId}</Text>
                ) : null}
              </View>

              {/* Purpose & Breakdown Table */}
              <View style={styles.tableCard}>
                <View style={styles.tableRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.purposeTitle}>{categoryLabel}</Text>
                    {receipt.courseName ? (
                      <Text style={styles.courseSubtitle}>{receipt.courseName}</Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.methodVal}>{receipt.paymentMethod}</Text>
                    {receipt.transactionId ? (
                      <Text style={styles.txId} numberOfLines={1}>
                        Ref: {receipt.transactionId.slice(-8)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>

              {/* Amount Paid Box */}
              <View style={styles.amountBox}>
                <View>
                  <Text style={styles.amountLabel}>TOTAL PAID</Text>
                  <View style={styles.statusPill}>
                    <Ionicons name="checkmark-circle" size={12} color="#FFF" />
                    <Text style={styles.statusPillText}>{receipt.status || 'Verified'}</Text>
                  </View>
                </View>
                <Text style={styles.amountTotal}>₹{receipt.amount.toLocaleString()}</Text>
              </View>

              {/* Seal Footer */}
              <View style={styles.paperFooter}>
                <View>
                  <Text style={styles.footerBrand}>{activeOrg?.name || 'Suffah'}</Text>
                  <Text style={styles.footerNote}>Authorized Electronic Voucher</Text>
                </View>
                <View style={styles.sealCircle}>
                  <Text style={styles.sealText}>{activeOrg?.slug ? activeOrg.slug.toUpperCase() : 'SUFFAH'}{'\n'}SEAL</Text>
                </View>
              </View>
              </Animated.View>
            </View>
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.whatsappBtn}
              onPress={handleWhatsAppShare}
              accessibilityRole="button"
              accessibilityLabel="Send receipt to parent on WhatsApp"
            >
              <Ionicons name="logo-whatsapp" size={18} color="#FFF" />
              <Text style={styles.whatsappBtnText}>Send to Parent WhatsApp</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.shareBtn}
              onPress={handleExportShare}
              disabled={exporting}
              accessibilityRole="button"
              accessibilityLabel="Export HTML receipt"
              accessibilityState={{ disabled: exporting, busy: exporting }}
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#005F46" />
              ) : (
                <>
                  <Ionicons name="download-outline" size={18} color="#005F46" />
                  <Text style={styles.shareBtnText}>HTML Receipt</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
    paddingBottom: SPACING.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  receiptIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#005F46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textMain,
  },
  headerSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  closeBtn: {
    padding: 6,
  },
  scrollContent: {
    padding: SPACING.lg,
  },
  printerSlotWrap: {
    alignItems: 'center',
    marginBottom: -2,
    zIndex: 2,
  },
  printerSlotBar: {
    width: '86%',
    height: 8,
    borderRadius: 4,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#C8A84E',
  },
  printerMask: {
    overflow: 'hidden',
    borderRadius: RADIUS.lg,
  },
  receiptPaper: {
    backgroundColor: '#FDFBF7',
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: '#C8A84E',
    padding: SPACING.lg,
    ...SHADOWS.card,
  },
  paperHeader: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200, 168, 78, 0.3)',
    paddingBottom: SPACING.sm,
    marginBottom: SPACING.md,
  },
  bismillahText: {
    fontSize: 16,
    color: '#005F46',
    fontWeight: '700',
  },
  madrasaNameText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#C8A84E',
    marginTop: 2,
  },
  voucherBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#005F46',
    marginTop: 6,
    backgroundColor: '#E8F5EE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6B7280',
    textTransform: 'uppercase',
  },
  metaSerial: {
    fontSize: 13,
    fontWeight: '800',
    color: '#005F46',
    marginTop: 2,
  },
  metaVal: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMain,
    marginTop: 2,
  },
  metaHijri: {
    fontSize: 10,
    color: '#C8A84E',
    fontWeight: '600',
  },
  studentCard: {
    backgroundColor: '#FFF',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: SPACING.md,
  },
  studentName: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textMain,
    marginTop: 2,
  },
  studentEmail: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  studentId: {
    fontSize: 10,
    color: '#9CA3AF',
    marginTop: 2,
  },
  tableCard: {
    backgroundColor: '#FFF',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: SPACING.md,
  },
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  purposeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  courseSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  methodVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#005F46',
  },
  txId: {
    fontSize: 10,
    color: '#9CA3AF',
    marginTop: 2,
  },
  amountBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#10B981',
    padding: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  amountLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#065F46',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#047857',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    gap: 4,
    marginTop: 4,
  },
  statusPillText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFF',
  },
  amountTotal: {
    fontSize: 24,
    fontWeight: '900',
    color: '#065F46',
  },
  paperFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: 'rgba(200, 168, 78, 0.3)',
    paddingTop: SPACING.sm,
  },
  footerBrand: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  footerNote: {
    fontSize: 9,
    color: COLORS.textSecondary,
  },
  sealCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#C8A84E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sealText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#C8A84E',
    textAlign: 'center',
    lineHeight: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginTop: 8,
    gap: 10,
  },
  whatsappBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#25D366',
    borderRadius: RADIUS.full,
    paddingVertical: 13,
    gap: 8,
    ...SHADOWS.card,
  },
  whatsappBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFF',
  },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: RADIUS.full,
    paddingVertical: 12,
    gap: 6,
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#005F46',
  },
});
