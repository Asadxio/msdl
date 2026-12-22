import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING } from '@/constants/theme';
import { type AgoraConnectionStatus } from '@/lib/agoraVoice';

export interface LiveClassVoiceGuideBannerProps {
  voiceConnected: boolean;
  voiceStatus: AgoraConnectionStatus;
  voiceErrorMsg: string | null;
  remoteCount: number;
  isEchoTesting: boolean;
  onShowDiagnostics: () => void;
  onToggleEchoTest: () => void;
}

export function LiveClassVoiceGuideBanner({
  voiceConnected,
  voiceStatus,
  voiceErrorMsg,
  remoteCount,
  isEchoTesting,
  onShowDiagnostics,
  onToggleEchoTest,
}: LiveClassVoiceGuideBannerProps) {
  return (
    <View style={styles.voiceGuideBanner}>
      <TouchableOpacity
        style={styles.voiceGuideIconBox}
        accessibilityRole="button"
        accessibilityLabel="Show live audio diagnostics"
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        onPress={onShowDiagnostics}
      >
        <Ionicons
          name={voiceConnected ? 'volume-high' : voiceStatus === 'failed' ? 'alert-circle' : 'hourglass'}
          size={20}
          color={voiceConnected ? '#059669' : voiceStatus === 'failed' ? '#DC2626' : '#D97706'}
        />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <View style={styles.voiceGuideTitleRow}>
          <Text style={styles.voiceGuideTitle}>Live Audio • لائیو آواز</Text>
          <TouchableOpacity
            onPress={onShowDiagnostics}
            accessibilityRole="button"
            accessibilityLabel={
              voiceConnected
                ? `Voice online, ${remoteCount + 1} connected. Tap for audio diagnostics`
                : voiceStatus === 'failed'
                ? 'Audio error. Tap for diagnostics'
                : 'Connecting audio. Tap for diagnostics'
            }
            style={[
              styles.voiceLiveBadge,
              voiceConnected && { backgroundColor: '#ECFDF5' },
              voiceStatus === 'failed' && { backgroundColor: '#FEE2E2' },
            ]}
          >
            <View
              style={[
                styles.voiceLiveDot,
                voiceConnected && { backgroundColor: '#10B981' },
                voiceStatus === 'failed' && { backgroundColor: '#EF4444' },
              ]}
            />
            <Text
              style={[
                styles.voiceLiveBadgeText,
                voiceConnected && { color: '#075B49' },
                voiceStatus === 'failed' && { color: '#B91C1C' },
              ]}
            >
              {voiceConnected
                ? remoteCount === 0
                  ? 'Voice Online (1 in Room)'
                  : `Voice Online (${remoteCount + 1} Connected)`
                : voiceStatus === 'failed'
                ? 'Audio Error (Tap Info)'
                : 'Connecting Audio...'}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.voiceGuideSub}>
          {voiceConnected
            ? remoteCount === 0
              ? 'Aapki live aawaz connect hai (Room mein sirf aap hain). Dosre sathi ke aane par dono taraf aawaz aayegi.'
              : 'Live aawaz chal rahi hai. Bolne ya chup rehne ke liye Microphone button use karein.'
            : voiceStatus === 'failed'
            ? voiceErrorMsg || 'Audio connect nahi ho saki. Info button tap karein.'
            : 'In-app voice engine se connection قائم ho raha hai...'}
        </Text>
      </View>
      <TouchableOpacity
        style={styles.voiceGuideActionBtn}
        accessibilityRole="button"
        accessibilityLabel={isEchoTesting ? 'Stop microphone test' : 'Start microphone test'}
        accessibilityState={{ selected: isEchoTesting }}
        onPress={onToggleEchoTest}
      >
        <Ionicons name={isEchoTesting ? 'stop-circle' : 'mic'} size={13} color="#fff" />
        <Text style={styles.voiceGuideActionBtnText}>{isEchoTesting ? 'Stop Test' : 'Mic Test'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  voiceGuideBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: RADIUS.lg,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 10,
    marginTop: 4,
  },
  voiceGuideIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceGuideTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  voiceGuideTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E40AF',
  },
  voiceLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    gap: 4,
  },
  voiceLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#2563EB',
  },
  voiceLiveBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#1E40AF',
  },
  voiceGuideSub: {
    fontSize: 11,
    color: '#1E3A8A',
    lineHeight: 16,
  },
  voiceGuideActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    gap: 5,
  },
  voiceGuideActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fff',
  },
});
