import React from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SPACING } from '@/constants/theme';
import { DEFAULT_ORGANIZATION_NAME } from '@/lib/tenantContext';
import { formatMonthlyDueDateLabel } from '@/lib/paymentAmount';

export interface PaymentStepConfigureProps {
  activeDomain: 'academic_fee' | 'donation';
  activeOrgName?: string;
  feeDueDay?: number;
  monthlyFeeVal: number;
  upiLoading: boolean;
  hasUpiConfigured: boolean;
  hasBankConfigured: boolean;
  hasManualPayMethod: boolean;
  isMslbOrg: boolean;
  courses: any[];
  selectedCourseId: string;
  selectedCourse: any;
  feesAmount: number;
  orgStandardFee: number;
  isFreeCourse: boolean;
  freeEnrolling: boolean;
  academicType: 'course_fee' | 'admission_fee';
  courseFeeVal: number;
  admissionFeeVal: number;
  payableAcademicAmount: number;
  donationType: 'sadqah' | 'zakat' | 'fitrah' | 'langar' | 'donation_other';
  donationAmount: string;
  donorNote: string;
  payableDonationAmount: number;
  onSelectCourse: (courseId: string) => void;
  onSelectAcademicType: (type: 'course_fee' | 'admission_fee') => void;
  onLaunchUpiApp: (app: 'phonepe' | 'gpay' | 'paytm', amount: number, note: string) => void;
  onOpenDirectUpiModal: (amount?: number, note?: string) => void;
  onFreeEnroll: () => void;
  onSelectDonationType: (type: 'sadqah' | 'zakat' | 'fitrah' | 'langar' | 'donation_other') => void;
  onChangeDonationAmount: (value: string) => void;
  onChangeDonorNote: (value: string) => void;
  onContinueToReview: () => void;
  headerBanner?: React.ReactNode;
  styles: any;
}

export const PaymentStepConfigure = React.memo(function PaymentStepConfigure({
  activeDomain,
  activeOrgName,
  feeDueDay,
  monthlyFeeVal,
  upiLoading,
  hasUpiConfigured,
  hasBankConfigured,
  hasManualPayMethod,
  isMslbOrg,
  courses,
  selectedCourseId,
  selectedCourse,
  feesAmount,
  orgStandardFee,
  isFreeCourse,
  freeEnrolling,
  academicType,
  courseFeeVal,
  admissionFeeVal,
  payableAcademicAmount,
  donationType,
  donationAmount,
  donorNote,
  payableDonationAmount,
  onSelectCourse,
  onSelectAcademicType,
  onLaunchUpiApp,
  onOpenDirectUpiModal,
  onFreeEnroll,
  onSelectDonationType,
  onChangeDonationAmount,
  onChangeDonorNote,
  onContinueToReview,
  headerBanner,
  styles,
}: PaymentStepConfigureProps) {
  const monthNote = `Monthly Fee (${new Date().toLocaleString('en-US', { month: 'short', year: 'numeric' })})`;

  return (
    <View style={styles.card}>
      {activeDomain === 'academic_fee' ? (
        <>
          {headerBanner}

          <View style={styles.sectionHeaderRow}>
            <Ionicons name="school" size={20} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Academic Course &amp; Fee Selection</Text>
          </View>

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

          {monthlyFeeVal > 0 ? (
            <View style={styles.quickFeePayCard}>
              <View style={styles.quickFeeHeaderRow}>
                <View style={styles.quickFeeIconBox}>
                  <Ionicons name="card" size={20} color="#059669" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.quickFeeTitle}>
                    {activeOrgName || DEFAULT_ORGANIZATION_NAME}
                  </Text>
                  <Text style={styles.quickFeeSub}>
                    Monthly Madrasa Fee • ماہانہ فیس ({new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })}) · Due {formatMonthlyDueDateLabel(new Date(), feeDueDay)}
                  </Text>
                </View>
                <View style={styles.quickFeeAmountBadge}>
                  <Text style={styles.quickFeeAmountBadgeText}>₹{monthlyFeeVal}</Text>
                </View>
              </View>

              <Text style={styles.quickFeeNotice}>
                Instant fee clearance via your UPI app (Google Pay, PhonePe, Paytm, BHIM). No forms, no waiting timers.
              </Text>

              <View style={styles.quickUpiAppRow}>
                <TouchableOpacity
                  style={[styles.quickUpiAppBtn, { borderColor: '#5F259F' }, !hasUpiConfigured && styles.primaryBtnDisabled]}
                  onPress={() => onLaunchUpiApp('phonepe', monthlyFeeVal, monthNote)}
                  disabled={!hasUpiConfigured}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Pay ${monthlyFeeVal} rupees with PhonePe`}
                >
                  <Ionicons name="flash" size={13} color="#5F259F" />
                  <Text style={[styles.quickUpiAppBtnText, { color: '#5F259F' }]}>PhonePe</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.quickUpiAppBtn, { borderColor: '#1A73E8' }, !hasUpiConfigured && styles.primaryBtnDisabled]}
                  onPress={() => onLaunchUpiApp('gpay', monthlyFeeVal, monthNote)}
                  disabled={!hasUpiConfigured}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Pay ${monthlyFeeVal} rupees with Google Pay`}
                >
                  <Ionicons name="logo-google" size={13} color="#1A73E8" />
                  <Text style={[styles.quickUpiAppBtnText, { color: '#1A73E8' }]}>GPay</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.quickUpiAppBtn, { borderColor: '#00B9F5' }, !hasUpiConfigured && styles.primaryBtnDisabled]}
                  onPress={() => onLaunchUpiApp('paytm', monthlyFeeVal, monthNote)}
                  disabled={!hasUpiConfigured}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Pay ${monthlyFeeVal} rupees with Paytm`}
                >
                  <Ionicons name="wallet-outline" size={13} color="#00B9F5" />
                  <Text style={[styles.quickUpiAppBtnText, { color: '#00B9F5' }]}>Paytm</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.quickUpiAppBtn, { borderColor: '#059669' }, !hasUpiConfigured && styles.primaryBtnDisabled]}
                  onPress={() => onOpenDirectUpiModal(monthlyFeeVal, monthNote)}
                  disabled={!hasUpiConfigured}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Pay ${monthlyFeeVal} rupees using any UPI app or QR code`}
                >
                  <Ionicons name="qr-code-outline" size={13} color="#059669" />
                  <Text style={[styles.quickUpiAppBtnText, { color: '#059669' }]}>Any UPI</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.instantPayNowBtn, !hasManualPayMethod && styles.primaryBtnDisabled]}
                onPress={() => onOpenDirectUpiModal(monthlyFeeVal, monthNote)}
                disabled={!hasManualPayMethod}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={hasUpiConfigured ? `Pay ₹${monthlyFeeVal} via UPI` : `Pay ₹${monthlyFeeVal} via bank transfer`}
                accessibilityState={{ disabled: !hasManualPayMethod }}
              >
                <Ionicons name={hasUpiConfigured ? 'flash' : 'business'} size={18} color="#FFFFFF" />
                <Text style={styles.instantPayNowBtnText}>
                  {hasUpiConfigured
                    ? `1-Tap Pay ₹${monthlyFeeVal} via UPI (فوری فیس ادا کریں)`
                    : hasBankConfigured
                      ? `Pay ₹${monthlyFeeVal} via Bank Transfer (NEFT / IMPS)`
                      : 'Your madrasa has not added a UPI ID or Bank details yet'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <Text style={[styles.label, { marginTop: SPACING.md }]}>
            Or Select Specific Course / Exam (دیگر کورس منتخب کریں)
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.courseChipsScroll}>
            {courses.map((course) => {
              const isSelected = selectedCourseId === course.id;
              const fee = course.course_fee ?? (isMslbOrg ? 500 : (feesAmount || orgStandardFee || 0));
              return (
                <TouchableOpacity
                  key={course.id}
                  style={[styles.courseCardChip, isSelected && styles.courseCardChipActive]}
                  onPress={() => onSelectCourse(course.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${course.name}, ${fee === 0 ? 'free' : `${fee} rupees`}`}
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.courseCardName, isSelected && styles.courseCardNameActive]}>
                    {course.name}
                  </Text>
                  <View style={[styles.courseFeeBadge, isSelected && styles.courseFeeBadgeActive]}>
                    <Text style={[styles.courseFeeText, isSelected && styles.courseFeeTextActive]}>
                      {fee === 0 ? 'FREE' : `₹${fee}`}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {isFreeCourse ? (
            <View style={styles.freeCourseBox}>
              <Ionicons name="sparkles" size={24} color="#059669" />
              <View style={{ flex: 1 }}>
                <Text style={styles.freeCourseTitle}>100% Free Short Course!</Text>
                <Text style={styles.freeCourseSubtitle}>
                  No payment or gateway fee required. Click below to enroll immediately.
                </Text>
              </View>
              <TouchableOpacity
                style={styles.freeEnrollBtn}
                onPress={onFreeEnroll}
                disabled={freeEnrolling}
                accessibilityRole="button"
                accessibilityLabel="Enroll in free course"
              >
                {freeEnrolling ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.freeEnrollBtnText}>Enroll Free</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <Text style={styles.label}>2. Fee Component (فیس کی مد)</Text>
              <View style={styles.choiceRow}>
                <TouchableOpacity
                  style={[styles.choiceChip, academicType === 'course_fee' && styles.choiceChipActive]}
                  onPress={() => onSelectAcademicType('course_fee')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: academicType === 'course_fee' }}
                  accessibilityLabel={`Course fee ${courseFeeVal} rupees`}
                >
                  <Text style={[styles.choiceText, academicType === 'course_fee' && styles.choiceTextActive]}>
                    Course Fee (₹{courseFeeVal})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.choiceChip, academicType === 'admission_fee' && styles.choiceChipActive]}
                  onPress={() => onSelectAcademicType('admission_fee')}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: academicType === 'admission_fee' }}
                  accessibilityLabel={`Admission fee ${admissionFeeVal} rupees`}
                >
                  <Text style={[styles.choiceText, academicType === 'admission_fee' && styles.choiceTextActive]}>
                    Admission Fee (₹{admissionFeeVal})
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.breakdownBox}>
                <Text style={styles.breakdownTitle}>Official Fee Breakdown</Text>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Selected Course:</Text>
                  <Text style={styles.breakdownValue}>{selectedCourse?.name || 'Course'}</Text>
                </View>
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>
                    {academicType === 'admission_fee' ? 'Admission Fee:' : 'Tuition / Course Fee:'}
                  </Text>
                  <Text style={styles.breakdownValue}>₹{payableAcademicAmount}</Text>
                </View>
                <View style={[styles.breakdownRow, styles.breakdownTotalRow]}>
                  <Text style={styles.breakdownTotalLabel}>Total Payable (کل رقم):</Text>
                  <Text style={styles.breakdownTotalValue}>₹{payableAcademicAmount}</Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, (!hasManualPayMethod && !isMslbOrg) && styles.primaryBtnDisabled]}
                onPress={onContinueToReview}
                disabled={!hasManualPayMethod && !isMslbOrg}
                accessibilityRole="button"
                accessibilityLabel={`Continue to payment review for ₹${payableAcademicAmount}`}
                accessibilityState={{ disabled: !hasManualPayMethod && !isMslbOrg }}
              >
                <Text style={styles.primaryBtnText}>
                  {upiLoading
                    ? 'Loading payment settings...'
                    : (!hasManualPayMethod && !isMslbOrg)
                      ? 'Your madrasa has not added a UPI ID or Bank details yet'
                      : `Continue to Review (₹${payableAcademicAmount})`}
                </Text>
              </TouchableOpacity>
            </>
          )}
        </>
      ) : (
        <>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="heart-circle" size={22} color={COLORS.primary} />
            <Text style={styles.cardTitle}>Islamic Welfare Funds &amp; Donations</Text>
          </View>
          <Text style={styles.islamicBismillah}>بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيم</Text>

          <Text style={styles.label}>1. Choose Fund / Category (شعبہ منتخب کریں)</Text>
          <View style={styles.choiceRow}>
            {[
              { key: 'sadqah', label: 'Sadqah Jariyah (صدقہ جاریہ)' },
              { key: 'zakat', label: 'Zakat Fund (زکوٰۃ فنڈ)' },
              { key: 'fitrah', label: 'Sadaqat-ul-Fitr (فطرہ)' },
              { key: 'langar', label: 'Student Food / Langar (طعام)' },
              { key: 'donation_other', label: 'General Madrasa Support (عام عطیہ)' },
            ].map((f) => (
              <TouchableOpacity
                key={f.key}
                style={[styles.choiceChip, donationType === f.key && styles.choiceChipActive]}
                onPress={() => onSelectDonationType(f.key as any)}
                accessibilityRole="radio"
                accessibilityState={{ selected: donationType === f.key }}
                accessibilityLabel={f.label}
              >
                <Text style={[styles.choiceText, donationType === f.key && styles.choiceTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>2. Donation Amount (عطیہ کی رقم - INR)</Text>
          <View style={styles.presetsRow}>
            {['500', '1000', '2500', '5000'].map((preset) => (
              <TouchableOpacity
                key={preset}
                style={[styles.presetBtn, donationAmount === preset && styles.presetBtnActive]}
                onPress={() => onChangeDonationAmount(preset)}
                accessibilityRole="button"
                accessibilityState={{ selected: donationAmount === preset }}
                accessibilityLabel={`Select ${preset} rupees`}
              >
                <Text style={[styles.presetBtnText, donationAmount === preset && styles.presetBtnTextActive]}>
                  ₹{Number(preset).toLocaleString()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={donationAmount}
            onChangeText={onChangeDonationAmount}
            placeholder="Enter custom amount (min ₹10)"
            placeholderTextColor={COLORS.textMuted}
            accessibilityLabel="Custom donation amount in rupees"
          />

          <Text style={styles.label}>3. Donor Note / Intention (اختیاری نیت یا دعا)</Text>
          <TextInput
            style={styles.input}
            value={donorNote}
            onChangeText={onChangeDonorNote}
            placeholder="e.g. Sadqah on behalf of parents"
            placeholderTextColor={COLORS.textMuted}
            accessibilityLabel="Optional donor note or intention"
          />

          <View style={styles.donationNoticeBox}>
            <Ionicons name="shield-checkmark" size={20} color="#075B49" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.donationNoticeText, { fontWeight: '700', color: '#075B49', marginBottom: 2 }]}>
                100% Confidential Donation • صدقہ خفیہ
              </Text>
              <Text style={styles.donationNoticeText}>
                Your donation is strictly private. In accordance with Islamic principles of sincere charity (Ikhlas), donor identity and contribution amounts are never displayed on public feeds or shared with other users. Only the authorized madrasa administration can access incoming contributions.
              </Text>
            </View>
          </View>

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
            style={[styles.primaryBtn, !hasManualPayMethod && styles.primaryBtnDisabled]}
            onPress={onContinueToReview}
            disabled={!hasManualPayMethod}
            accessibilityRole="button"
            accessibilityLabel={hasManualPayMethod ? `Continue to donate ${payableDonationAmount} rupees` : 'Madrasa payment method not configured'}
          >
            <Text style={styles.primaryBtnText}>
              {upiLoading
                ? 'Loading payment settings...'
                : hasManualPayMethod
                  ? `Continue to Donate (₹${payableDonationAmount.toLocaleString()})`
                  : 'Your madrasa has not added a UPI ID or Bank details yet'}
            </Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
});
