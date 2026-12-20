import React from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '@/constants/theme';

export interface BankAccountDetailsCardProps {
  organizationName?: string;
  accountHolder?: string;
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  feeInstructions?: string;
  copiedBankAcc: boolean;
  copiedIfsc: boolean;
  onCopyAccountNumber: () => void | Promise<void>;
  onCopyIfsc: () => void | Promise<void>;
}

export function BankAccountDetailsCard({
  organizationName,
  accountHolder,
  bankName,
  accountNumber,
  ifscCode,
  feeInstructions,
  copiedBankAcc,
  copiedIfsc,
  onCopyAccountNumber,
  onCopyIfsc,
}: BankAccountDetailsCardProps) {
  return (
    <View style={styles.bankAccountCard}>
      <View style={styles.bankHeaderRow}>
        <Ionicons name="business" size={18} color="#005F46" />
        <Text style={styles.bankHeaderTitle}>Official Madrasa Bank Account (NEFT / IMPS)</Text>
      </View>
      <Text style={styles.bankSubtitle}>
        You may also transfer fees directly via NetBanking / IMPS / NEFT to {organizationName || 'the Madrasa'}:
      </Text>

      {Boolean(accountHolder) && (
        <View style={styles.bankDetailRow}>
          <Text style={styles.bankDetailLabel}>Beneficiary Name:</Text>
          <Text style={styles.bankDetailValue} selectable>{accountHolder}</Text>
        </View>
      )}

      {Boolean(bankName) && (
        <View style={styles.bankDetailRow}>
          <Text style={styles.bankDetailLabel}>Bank Name:</Text>
          <Text style={styles.bankDetailValue}>{bankName}</Text>
        </View>
      )}

      {Boolean(accountNumber) && (
        <View style={styles.bankDetailRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bankDetailLabel}>Account Number:</Text>
            <Text
              style={[
                styles.bankDetailValue,
                { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontWeight: '800' },
              ]}
              selectable
            >
              {accountNumber}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.bankCopyBtn, copiedBankAcc && styles.bankCopyBtnActive]}
            accessibilityRole="button"
            accessibilityLabel={copiedBankAcc ? 'Bank account number copied' : 'Copy bank account number'}
            onPress={onCopyAccountNumber}
          >
            <Ionicons
              name={copiedBankAcc ? 'checkmark' : 'copy-outline'}
              size={14}
              color={copiedBankAcc ? '#10B981' : COLORS.primary}
            />
            <Text style={[styles.bankCopyBtnText, copiedBankAcc && { color: '#10B981' }]}>
              {copiedBankAcc ? 'Copied' : 'Copy'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {Boolean(ifscCode) && (
        <View style={styles.bankDetailRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.bankDetailLabel}>IFSC Code:</Text>
            <Text
              style={[
                styles.bankDetailValue,
                { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontWeight: '800' },
              ]}
              selectable
            >
              {ifscCode}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.bankCopyBtn, copiedIfsc && styles.bankCopyBtnActive]}
            accessibilityRole="button"
            accessibilityLabel={copiedIfsc ? 'IFSC code copied' : 'Copy IFSC code'}
            onPress={onCopyIfsc}
          >
            <Ionicons
              name={copiedIfsc ? 'checkmark' : 'copy-outline'}
              size={14}
              color={copiedIfsc ? '#10B981' : COLORS.primary}
            />
            <Text style={[styles.bankCopyBtnText, copiedIfsc && { color: '#10B981' }]}>
              {copiedIfsc ? 'Copied' : 'Copy'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {Boolean(feeInstructions) && (
        <View style={styles.feeInstructionsBox}>
          <Ionicons name="information-circle" size={16} color="#D97706" />
          <Text style={styles.feeInstructionsText}>{feeInstructions}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bankAccountCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  bankHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bankHeaderTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 14,
    color: '#065F46',
    fontWeight: '800',
  },
  bankSubtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 12,
    color: '#047857',
    marginTop: 4,
    marginBottom: 8,
  },
  bankDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  bankDetailLabel: {
    ...TYPOGRAPHY.label,
    fontSize: 11,
    color: COLORS.textMuted,
  },
  bankDetailValue: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    color: COLORS.text,
    fontWeight: '700',
    marginTop: 1,
  },
  bankCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  bankCopyBtnActive: {
    backgroundColor: '#DCFCE7',
    borderColor: '#10B981',
  },
  bankCopyBtnText: {
    ...TYPOGRAPHY.label,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  feeInstructionsBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFBEB',
    borderRadius: RADIUS.md,
    padding: 10,
    marginTop: 8,
    gap: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  feeInstructionsText: {
    ...TYPOGRAPHY.body,
    fontSize: 12,
    color: '#92400E',
    flex: 1,
    lineHeight: 17,
  },
});
