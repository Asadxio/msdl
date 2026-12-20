import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '@/constants/theme';

export interface PaymentStepReviewProps {
  activeDomain: 'academic_fee' | 'donation';
  selectedCourseName: string;
  academicType: 'course_fee' | 'admission_fee';
  donationType: string;
  donorNote: string;
  currentTotalAmount: number;
  upiLoading: boolean;
  hasManualPayMethod: boolean;
  hasUpiConfigured: boolean;
  hasBankConfigured: boolean;
  bankName?: string;
  isMslbOrg: boolean;
  openingPayment: boolean;
  concessionLoading: boolean;
  hasDonationUrl: boolean;
  onOpenDirectUpiModal: () => void;
  onInitiateRazorpay: () => void;
  onRequestConcession: () => void;
  onContactAdmissions: () => void;
  onProceedToDonationWeb: () => void;
  onModifySelection: () => void;
  styles: any;
}

export const PaymentStepReview = React.memo(function PaymentStepReview({
  activeDomain,
  selectedCourseName,
  academicType,
  donationType,
  donorNote,
  currentTotalAmount,
  upiLoading,
  hasManualPayMethod,
  hasUpiConfigured,
  hasBankConfigured,
  bankName,
  isMslbOrg,
  openingPayment,
  concessionLoading,
  hasDonationUrl,
  onOpenDirectUpiModal,
  onInitiateRazorpay,
  onRequestConcession,
  onContactAdmissions,
  onProceedToDonationWeb,
  onModifySelection,
  styles,
}: PaymentStepReviewProps) {
  return (
    <View style={styles.card}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="checkmark-done-circle-outline" size={22} color={COLORS.primary} />
        <Text style={styles.cardTitle}>
          {activeDomain === 'academic_fee'
            ? 'Course Admission Review'
            : 'Charitable Contribution Review'}
        </Text>
      </View>

      <View style={styles.reviewBox}>
        <View style={styles.reviewRow}>
          <Text style={styles.reviewLabel}>Domain:</Text>
          <Text style={styles.reviewValue}>
            {activeDomain === 'academic_fee'
              ? 'Academic Tuition Fee'
              : 'Islamic Charitable Donation'}
          </Text>
        </View>

        {activeDomain === 'academic_fee' ? (
          <>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Course:</Text>
              <Text style={styles.reviewValue}>{selectedCourseName}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Fee Type:</Text>
              <Text style={styles.reviewValue}>
                {academicType === 'admission_fee' ? 'Admission Fee' : 'Tuition Fee'}
              </Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Standard Course Fee:</Text>
              <Text style={styles.reviewAmount}>₹{currentTotalAmount.toLocaleString()}</Text>
            </View>
          </>
        ) : (
          <>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Fund Category:</Text>
              <Text style={styles.reviewValue}>{donationType.toUpperCase()}</Text>
            </View>
            {donorNote ? (
              <View style={styles.reviewRow}>
                <Text style={styles.reviewLabel}>Note:</Text>
                <Text style={styles.reviewValue}>{donorNote}</Text>
              </View>
            ) : null}
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Donation Total:</Text>
              <Text style={styles.reviewAmount}>₹{currentTotalAmount.toLocaleString()}</Text>
            </View>
            <View style={styles.reviewRow}>
              <Text style={styles.reviewLabel}>Channel:</Text>
              <Text style={styles.reviewValue}>External Web Browser (Play Store Policy)</Text>
            </View>
          </>
        )}
      </View>

      <View style={styles.paymentMethodsContainer}>
        <Text style={styles.paymentMethodsHeading}>Choose Payment Method (طریقہ کار منتخب کریں)</Text>

        {upiLoading ? (
          <View style={styles.donationNoticeBox}>
            <ActivityIndicator size="small" color={COLORS.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.donationNoticeText}>
                Loading your madrasa payment settings...
              </Text>
            </View>
          </View>
        ) : !hasManualPayMethod ? (
          <View style={styles.donationNoticeBox}>
            <Ionicons name="alert-circle" size={20} color="#B45309" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.donationNoticeText, { fontWeight: '700', color: '#92400E' }]}>
                Your madrasa has not added a UPI ID or Bank details yet
              </Text>
            </View>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.directUpiCard, !hasManualPayMethod && styles.primaryBtnDisabled]}
          onPress={onOpenDirectUpiModal}
          disabled={!hasManualPayMethod}
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel={hasUpiConfigured ? `Pay ₹${currentTotalAmount.toLocaleString()} via direct UPI apps` : `Pay ₹${currentTotalAmount.toLocaleString()} via direct bank transfer`}
          accessibilityState={{ disabled: !hasManualPayMethod }}
        >
          <View style={styles.directUpiHeaderRow}>
            <View style={styles.upiBadgeRow}>
              <View style={styles.directUpiIconWrap}>
                <Ionicons name={hasUpiConfigured ? 'flash' : 'business'} size={18} color="#FFFFFF" />
              </View>
              <View>
                <Text style={styles.directUpiCardTitle}>
                  {hasUpiConfigured ? '1-Tap Direct UPI Apps' : 'Direct Bank Transfer (NEFT / IMPS)'}
                </Text>
                <Text style={styles.directUpiCardSubtitle}>
                  {hasUpiConfigured
                    ? `Google Pay • PhonePe • Paytm • BHIM${hasBankConfigured ? ' • Bank Transfer' : ''}`
                    : `${bankName || 'Official Madrasa Bank'} • Account & IFSC + Screenshot`}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#059669" />
          </View>

          {hasUpiConfigured ? (
            <View style={styles.upiAppsPillsRow}>
              <View style={[styles.upiAppPill, { borderColor: '#5F259F' }]}>
                <Text style={[styles.upiAppPillText, { color: '#5F259F' }]}>PhonePe</Text>
              </View>
              <View style={[styles.upiAppPill, { borderColor: '#1A73E8' }]}>
                <Text style={[styles.upiAppPillText, { color: '#1A73E8' }]}>Google Pay</Text>
              </View>
              <View style={[styles.upiAppPill, { borderColor: '#00B9F5' }]}>
                <Text style={[styles.upiAppPillText, { color: '#00B9F5' }]}>Paytm</Text>
              </View>
              <View style={[styles.upiAppPill, { borderColor: '#E05E2B' }]}>
                <Text style={[styles.upiAppPillText, { color: '#E05E2B' }]}>BHIM UPI</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.directUpiBtn}>
            <Ionicons
              name={hasUpiConfigured ? 'phone-portrait-outline' : 'business-outline'}
              size={16}
              color="#FFFFFF"
            />
            <Text style={styles.directUpiBtnText}>
              {hasUpiConfigured
                ? `Pay ₹${currentTotalAmount.toLocaleString()} via UPI Apps`
                : `Pay ₹${currentTotalAmount.toLocaleString()} via Bank Transfer`}
            </Text>
          </View>
        </TouchableOpacity>

        {isMslbOrg ? (
          <TouchableOpacity
            style={[styles.razorpayCard, openingPayment && styles.primaryBtnDisabled]}
            onPress={onInitiateRazorpay}
            disabled={openingPayment}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel={`Pay ₹${currentTotalAmount.toLocaleString()} with Razorpay gateway`}
            accessibilityState={{ disabled: openingPayment, busy: openingPayment }}
          >
            <View style={styles.directUpiHeaderRow}>
              <View style={styles.upiBadgeRow}>
                <View style={[styles.directUpiIconWrap, { backgroundColor: COLORS.primary }]}>
                  <Ionicons name="card" size={18} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={styles.directUpiCardTitle}>Razorpay Gateway</Text>
                  <Text style={styles.directUpiCardSubtitle}>
                    Instant Auto-Access • Cards, UPI, NetBanking
                  </Text>
                </View>
              </View>
              {openingPayment ? (
                <ActivityIndicator size="small" color={COLORS.primary} />
              ) : (
                <Ionicons name="chevron-forward" size={18} color={COLORS.primary} />
              )}
            </View>

            <View style={styles.upiAppsPillsRow}>
              <View style={styles.razorpayPill}>
                <Ionicons name="card-outline" size={12} color={COLORS.textMuted} />
                <Text style={styles.razorpayPillText}>Debit / Credit Card</Text>
              </View>
              <View style={styles.razorpayPill}>
                <Ionicons name="business-outline" size={12} color={COLORS.textMuted} />
                <Text style={styles.razorpayPillText}>Net Banking</Text>
              </View>
              <View style={styles.razorpayPill}>
                <Ionicons name="wallet-outline" size={12} color={COLORS.textMuted} />
                <Text style={styles.razorpayPillText}>Wallets</Text>
              </View>
            </View>

            <View style={[styles.primaryBtn, { marginTop: 4 }]}>
              <View style={styles.btnRow}>
                <Ionicons name="shield-checkmark" size={16} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>
                  Pay ₹{currentTotalAmount.toLocaleString()} with Razorpay
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        ) : null}
      </View>

      {activeDomain === 'academic_fee' ? (
        <>
          <TouchableOpacity
            style={[styles.secondaryConcessionBtn, concessionLoading && styles.primaryBtnDisabled]}
            onPress={onRequestConcession}
            disabled={concessionLoading}
            accessibilityRole="button"
            accessibilityLabel="Apply for financial aid or fee concession"
            accessibilityState={{ disabled: concessionLoading, busy: concessionLoading }}
          >
            {concessionLoading ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <View style={styles.btnRow}>
                <Ionicons name="school-outline" size={16} color={COLORS.primary} />
                <Text style={styles.secondaryConcessionText}>
                  Need Financial Aid / Concession? Apply Here
                </Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.contactAdmissionsLink} onPress={onContactAdmissions} accessibilityRole="button" accessibilityLabel="Contact admissions desk">
            <Ionicons name="mail-outline" size={14} color={COLORS.textMuted} />
            <Text style={styles.contactAdmissionsText}>Contact Admissions Desk</Text>
          </TouchableOpacity>
        </>
      ) : hasDonationUrl ? (
        <TouchableOpacity style={styles.secondaryBtn} onPress={onProceedToDonationWeb} accessibilityRole="button" accessibilityLabel="Donate via external web browser">
          <View style={styles.btnRow}>
            <Ionicons name="open-outline" size={16} color={COLORS.textMuted} />
            <Text style={styles.secondaryBtnText}>Or Donate via External Web Browser</Text>
          </View>
        </TouchableOpacity>
      ) : null}

      <TouchableOpacity style={styles.secondaryBtn} onPress={onModifySelection} accessibilityRole="button" accessibilityLabel="Modify payment selection">
        <Text style={styles.secondaryBtnText}>Modify Selection</Text>
      </TouchableOpacity>
    </View>
  );
});
