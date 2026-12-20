import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING } from '@/constants/theme';

export interface PaymentStepSuccessProps {
  activeDomain: 'academic_fee' | 'donation';
  selectedCourseName?: string;
  payableDonationAmount: number;
  donationType: string;
  onViewReceipt: () => void;
  onGoToCourses: () => void;
  onBackToHome: () => void;
  onMakeAnother: () => void;
  styles: any;
}

export const PaymentStepSuccess = React.memo(function PaymentStepSuccess({
  activeDomain,
  selectedCourseName,
  payableDonationAmount,
  donationType,
  onViewReceipt,
  onGoToCourses,
  onBackToHome,
  onMakeAnother,
  styles,
}: PaymentStepSuccessProps) {
  return (
    <View style={styles.card}>
      <View style={styles.statusCenter}>
        <View style={styles.successBadge}>
          <Ionicons name="checkmark-circle" size={60} color="#10B981" />
        </View>

        {activeDomain === 'academic_fee' ? (
          <>
            <Text style={styles.successTitle}>Academic Fee Paid Successfully!</Text>
            <Text style={styles.successSubtitle}>
              Mubarak! Your enrollment in {selectedCourseName || 'your course'} is now active. Lessons and quizzes are unlocked.
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.successTitle}>Jazakumullahu Khairan!</Text>
            <Text style={styles.islamicDuaText}>جَزَاكُمُ اللَّهُ خَيْرًا وَأَحْسَنَ الْجَزَاء</Text>
            <Text style={styles.successSubtitle}>
              Your donation of ₹{payableDonationAmount.toLocaleString()} has been received and dedicated to the {donationType.toUpperCase()} fund.
            </Text>
          </>
        )}

        <TouchableOpacity
          style={[styles.primaryBtn, { width: '100%', marginTop: SPACING.md, marginBottom: SPACING.xs }]}
          onPress={onViewReceipt}
          accessibilityRole="button"
          accessibilityLabel="View my private payment receipt"
        >
          <View style={styles.btnRow}>
            <Ionicons name="document-text-outline" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>View My Private Receipt</Text>
          </View>
        </TouchableOpacity>

        {activeDomain === 'academic_fee' ? (
          <TouchableOpacity
            style={[styles.secondaryBtn, { width: '100%', marginTop: 6 }]}
            onPress={onGoToCourses}
            accessibilityRole="button"
            accessibilityLabel="Go to my courses"
          >
            <Text style={styles.secondaryBtnText}>Go to My Courses</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.secondaryBtn, { width: '100%', marginTop: 6 }]}
            onPress={onBackToHome}
            accessibilityRole="button"
            accessibilityLabel="Back to home"
          >
            <Text style={styles.secondaryBtnText}>Back to Home</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={{ marginTop: 12, padding: 8 }} onPress={onMakeAnother} accessibilityRole="button" accessibilityLabel="Make another contribution">
          <Text style={{ fontSize: 13, color: COLORS.textMuted, fontWeight: '600' }}>
            Make Another Contribution
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
});
