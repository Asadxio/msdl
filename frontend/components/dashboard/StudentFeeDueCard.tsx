import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { collection, query, where, getDocs, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';
import { DEFAULT_ORGANIZATION_NAME } from '@/lib/tenantContext';
import { formatMonthlyDueDateLabel, isDonationPayment } from '@/lib/paymentAmount';

interface StudentFeeDueCardProps {
  organizationId?: string;
  organizationName?: string;
  monthlyFee?: number;
  feeDueDay?: number;
  upiConfigured: boolean;
  bankConfigured?: boolean;
}

export function StudentFeeDueCard({
  organizationId,
  organizationName,
  monthlyFee = 500,
  feeDueDay,
  upiConfigured,
  bankConfigured = false,
}: StudentFeeDueCardProps) {
  const manualPayConfigured = upiConfigured || bankConfigured;
  const router = useRouter();
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [isFeePaid, setIsFeePaid] = useState<boolean>(false);
  const [paidPaymentDate, setPaidPaymentDate] = useState<string | null>(null);

  const now = new Date();
  const monthName = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  useEffect(() => {
    let isMounted = true;

    async function checkCurrentMonthPayment() {
      if (!user?.uid) {
        if (isMounted) setLoading(false);
        return;
      }

      // Check if user has permanent scholarship or concession
      if ((profile as any)?.fee_status === 'exempt' || (profile as any)?.scholarship === true) {
        if (isMounted) {
          setIsFeePaid(true);
          setLoading(false);
        }
        return;
      }

      try {
        const paymentsRef = collection(db, 'payments');
        const q = query(
          paymentsRef,
          where('user_id', '==', user.uid),
          orderBy('created_at', 'desc'),
          limit(10)
        );

        const snap = await getDocs(q);
        let foundPaidThisMonth = false;
        let lastDate: string | null = null;

        snap.forEach((docSnap) => {
          const data = docSnap.data();
          if (isDonationPayment(data)) return;
          if (organizationId && data.organization_id && data.organization_id !== organizationId) return;
          const status = String(data.state || data.status || '').toLowerCase();
          const isSuccess = ['succeeded', 'approved', 'verified', 'completed'].includes(status);

          let paymentDate: Date | null = null;
          if (data.created_at?.toDate) {
            paymentDate = data.created_at.toDate();
          } else if (data.created_at) {
            paymentDate = new Date(data.created_at);
          }

          if (isSuccess && paymentDate && paymentDate >= startOfMonth) {
            foundPaidThisMonth = true;
            lastDate = paymentDate.toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            });
          }
        });

        if (isMounted) {
          setIsFeePaid(foundPaidThisMonth);
          setPaidPaymentDate(lastDate);
          setLoading(false);
        }
      } catch (err) {
        // Fallback: check profile payment_status
        if (isMounted) {
          if ((profile as any)?.payment_status === 'received' || (profile as any)?.payment_status === 'approved') {
            setIsFeePaid(true);
          } else {
            setIsFeePaid(false);
          }
          setLoading(false);
        }
      }
    }

    checkCurrentMonthPayment();

    return () => {
      isMounted = false;
    };
  }, [user?.uid, (profile as any)?.payment_status, (profile as any)?.fee_status]);

  if (!user || (profile?.role && profile.role !== 'student')) {
    return null;
  }

  if (loading) {
    return null;
  }

  const madrasaName = organizationName || DEFAULT_ORGANIZATION_NAME;

  if (isFeePaid) {
    return (
      <TouchableOpacity
        style={styles.paidRow}
        onPress={() => router.push('/payment')}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="Fee paid, view receipts"
      >
        <Ionicons name="checkmark-circle" size={16} color="#059669" />
        <Text style={styles.paidRowText} numberOfLines={1}>
          Fee paid · Receipts
        </Text>
        <Ionicons name="chevron-forward" size={14} color="#059669" />
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.dueContainer}>
      {/* Decorative Gold Header Bar */}
      <View style={styles.dueHeaderRow}>
        <View style={styles.dueTagWrap}>
          <Ionicons name="card-outline" size={15} color="#B45309" />
          <Text style={styles.dueTagText}>MONTHLY FEE DUE • ماہانہ فیس</Text>
        </View>
        <View style={styles.monthBadge}>
          <Text style={styles.monthBadgeText}>{monthName}</Text>
        </View>
      </View>

      <View style={styles.bodyRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.amountText}>₹{monthlyFee} <Text style={styles.amountSub}>/ Month · Due {formatMonthlyDueDateLabel(now, feeDueDay)}</Text></Text>
          <Text style={styles.dueTitle}>Academic Fee • {madrasaName}</Text>
          <Text style={styles.dueDescription}>
            {upiConfigured
              ? 'Support your madrasa education. Pay securely in 1-tap using Google Pay, PhonePe, Paytm, or BHIM UPI.'
              : bankConfigured
                ? 'Support your madrasa education. Transfer fees directly via Bank Account (NEFT / IMPS) and upload your reference.'
                : 'Support your madrasa education. Ask your madrasa admin to add a UPI ID or Bank account in Settings.'}
          </Text>
        </View>
      </View>

      {/* Action Buttons */}
      {!manualPayConfigured ? (
        <View style={{ backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 10, padding: 10, marginTop: 10 }}>
          <Text style={{ color: '#991B1B', fontSize: 13, fontWeight: '700' }}>
            Your madrasa has not added a UPI ID or Bank details yet
          </Text>
        </View>
      ) : null}

      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.payNowBtn, !manualPayConfigured && { opacity: 0.45 }]}
          onPress={() => router.push('/payment')}
          disabled={!manualPayConfigured}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={upiConfigured ? 'Pay Monthly Fee via Direct UPI' : 'Pay Monthly Fee via Bank Transfer'}
        >
          <Ionicons name={upiConfigured ? 'flash' : 'business'} size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.payNowBtnText}>
            {upiConfigured
              ? 'Pay via Direct UPI (GPay/PhonePe)'
              : bankConfigured
                ? 'Pay via Bank Transfer (NEFT/IMPS)'
                : 'Payment Not Configured'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.concessionBtn}
          onPress={() => router.push('/payment')}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Apply for Fee Concession"
        >
          <Text style={styles.concessionBtnText}>Concession (امداد)</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paidRow: {
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 48,
    backgroundColor: '#ECFDF5',
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  paidRowText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#065F46',
  },

  dueContainer: {
    marginHorizontal: SPACING.md,
    marginTop: SPACING.sm,
    marginBottom: SPACING.xs,
    padding: SPACING.md,
    backgroundColor: '#FFFBEB',
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    ...SHADOWS.card,
  },
  dueHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  dueTagWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dueTagText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.5,
  },
  monthBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  monthBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  bodyRow: {
    marginBottom: 10,
  },
  amountText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#064E3B',
  },
  amountSub: {
    fontSize: 13,
    fontWeight: '500',
    color: '#6B7280',
  },
  dueTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginTop: 2,
  },
  dueDescription: {
    fontSize: 14,
    color: '#4B5563',
    marginTop: 2,
    lineHeight: 20,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  payNowBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#059669',
    paddingVertical: 10,
    paddingHorizontal: 12,
    minHeight: 48,
    borderRadius: RADIUS.md,
    ...SHADOWS.card,
  },
  payNowBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  concessionBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: RADIUS.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  concessionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6B7280',
  },
});
