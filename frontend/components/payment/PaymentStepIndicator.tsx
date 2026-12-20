import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDesignTokens } from '@/theme/designSystem';

const STEP_LABELS = ['Select', 'Review', 'Pay', 'Receipt'] as const;

export function PaymentStepIndicator({ currentStep }: { currentStep: 1 | 2 | 3 | 4 }) {
  const { colors } = useDesignTokens();

  return (
    <View style={styles.wrap} accessibilityLabel={`Payment step ${currentStep} of 4`}>
      <View style={styles.dotsRow}>
        {[1, 2, 3, 4].map((stepNum) => {
          const active = currentStep >= stepNum;
          return (
            <View
              key={stepNum}
              style={[
                styles.bar,
                { backgroundColor: active ? colors.primary : colors.border },
              ]}
            />
          );
        })}
      </View>
      <View style={styles.labelsRow}>
        {STEP_LABELS.map((label, idx) => {
          const stepNum = idx + 1;
          const active = currentStep >= stepNum;
          return (
            <Text
              key={label}
              style={[
                styles.stepLabel,
                { color: active ? colors.primary : colors.textMuted },
              ]}
            >
              {stepNum}. {label}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 14, gap: 6 },
  dotsRow: { flexDirection: 'row', gap: 8 },
  bar: { flex: 1, height: 5, borderRadius: 3 },
  labelsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  stepLabel: { fontSize: 11, fontWeight: '700' },
});
