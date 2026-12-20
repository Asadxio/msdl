import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING } from '@/constants/theme';

export interface PaymentStepGatewayProps {
  verifyingPayment: boolean;
  currentTotalAmount: number;
  waitingTimeout: boolean;
  onOpenCheckout: () => void;
  onCheckStatus: () => void;
  onBackToReview: () => void;
  styles: any;
}

export const PaymentStepGateway = React.memo(function PaymentStepGateway({
  verifyingPayment,
  currentTotalAmount,
  waitingTimeout,
  onOpenCheckout,
  onCheckStatus,
  onBackToReview,
  styles,
}: PaymentStepGatewayProps) {
  return (
    <View style={styles.card}>
      <View style={styles.statusCenter}>
        {verifyingPayment ? (
          <>
            <ActivityIndicator size="large" color="#10B981" />
            <Text style={styles.statusTitle}>Verifying Payment &amp; Granting Access...</Text>
            <Text style={styles.statusDescription}>
              Mubarak! Razorpay payment received. Finalizing your course enrollment now.
            </Text>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.statusTitle}>Razorpay Gateway Active</Text>
            <Text style={styles.statusDescription}>
              Please complete your payment of ₹{currentTotalAmount.toLocaleString()} in the Razorpay window. Your access will unlock automatically.
            </Text>

            <TouchableOpacity
              style={[styles.primaryBtn, { width: '100%', marginTop: SPACING.md }]}
              onPress={onOpenCheckout}
              accessibilityRole="button"
              accessibilityLabel="Open Razorpay checkout window"
            >
              <View style={styles.btnRow}>
                <Ionicons name="open-outline" size={18} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Open Razorpay Window</Text>
              </View>
            </TouchableOpacity>

            {waitingTimeout ? (
              <View style={styles.timeoutNotice}>
                <Ionicons name="time-outline" size={18} color="#92400E" />
                <Text style={styles.timeoutText}>
                  Payment verification is taking a moment. If you completed the payment, your course access will update automatically.
                </Text>
                <TouchableOpacity style={styles.refreshBtn} onPress={onCheckStatus} accessibilityRole="button" accessibilityLabel="Check payment status">
                  <Ionicons name="refresh" size={14} color={COLORS.primary} />
                  <Text style={styles.refreshBtnText}>Check Payment Status</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <TouchableOpacity style={styles.cancelLink} onPress={onBackToReview} accessibilityRole="button" accessibilityLabel="Back to payment review">
              <Text style={styles.cancelLinkText}>Back to Review</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
});
