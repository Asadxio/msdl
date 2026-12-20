import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Share,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING, SHADOWS, TYPOGRAPHY } from '@/constants/theme';
import { VerifiedSanad, verifySanadById, getSanadVerificationUrl } from '@/lib/sanadVerification';
import { goBackOrReplace } from '@/lib/navigation';
import { useActiveOrganization, DEFAULT_ORGANIZATION_NAME } from '@/lib/tenantContext';
import { UniversalShareStudioModal } from '@/components/share/UniversalShareStudioModal';
import type { ShareStudioPayload } from '@/lib/shareStudioRenderer';

export default function VerifySanadScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { activeOrg } = useActiveOrganization();

  const [searchId, setSearchId] = useState(id || '');
  const [sanad, setSanad] = useState<VerifiedSanad | null>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [sharePayload, setSharePayload] = useState<ShareStudioPayload | null>(null);

  useEffect(() => {
    if (id) {
      setSearchId(id);
      handleVerify(id);
    }
  }, [id]);

  const handleVerify = async (certIdToVerify?: string) => {
    const target = (certIdToVerify || searchId).trim();
    if (!target) return;

    setLoading(true);
    setSearched(true);
    try {
      const result = await verifySanadById(target);
      setSanad(result);
    } catch {
      setSanad(null);
    } finally {
      setLoading(false);
    }
  };

  const handleShareVerification = () => {
    if (!sanad) return;
    const shareMsg =
      '📜 *' + (sanad.organizationName || activeOrg?.name || DEFAULT_ORGANIZATION_NAME) + ' — Official Sanad Verification*\n\n' +
      '✅ This certificate is officially authenticated and verified:\n' +
      'Student: ' + (sanad.studentName || 'Protected') + '\n' +
      'Course / Discipline: ' + (sanad.courseName || 'Verified Certificate') + '\n' +
      'Grade / Distinction: ' + (sanad.gradeLabel || 'Verified') + '\n' +
      'Completion Date: ' + (sanad.completionDate || 'Verified') + (sanad.hijriDate ? (' (' + sanad.hijriDate + ')') : '') + '\n' +
      'Certificate Serial: ' + sanad.certificateId + '\n\n' +
      '🔗 Live Verification Link: ' + getSanadVerificationUrl(sanad.certificateId);

    setSharePayload({
      contentType: 'certificate',
      badgeText: 'Official Sanad Verification',
      title: sanad.courseName || 'Verified Islamic Sanad',
      subtitle: `Student: ${sanad.studentName || 'Protected'} • Serial: ${sanad.certificateId}`,
      englishText: `Grade / Distinction: ${sanad.gradeLabel || 'Verified'}${sanad.completionDate ? `\nCompleted: ${sanad.completionDate}` : ''}\n${getSanadVerificationUrl(sanad.certificateId)}`,
      attribution: sanad.organizationName || activeOrg?.name || DEFAULT_ORGANIZATION_NAME,
      shareTitle: 'Sanad Verification - ' + (sanad.organizationName || activeOrg?.name || 'Suffah'),
      plainTextFallback: shareMsg,
    });
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => goBackOrReplace(router, '/(tabs)')}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.arabicHeader}>OFFICIAL VERIFICATION PORTAL</Text>
          <Text style={styles.headerTitle}>Official Sanad Verification</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Search Input Card */}
        <View style={styles.searchCard}>
          <Text style={styles.searchLabel}>Enter Certificate Serial Number:</Text>
          <View style={styles.searchRow}>
            <TextInput
              style={styles.searchInput}
              placeholder="e.g. SANAD-2026-..."
              placeholderTextColor="#94A3B8"
              value={searchId}
              onChangeText={setSearchId}
              autoCapitalize="characters"
              returnKeyType="search"
              onSubmitEditing={() => handleVerify()}
            />
            <TouchableOpacity
              style={[styles.verifyBtn, loading && { opacity: 0.6 }]}
              onPress={() => handleVerify()}
              disabled={loading}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Verify Sanad certificate"
              accessibilityState={{ disabled: loading, busy: loading }}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="search" size={16} color="#FFFFFF" />
                  <Text style={styles.verifyBtnText}>Verify Certificate</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#C8A84E" />
            <Text style={styles.loadingText}>Checking certificate registry...</Text>
          </View>
        ) : sanad ? (
          /* Verified Sanad Card */
          <View style={styles.verifiedCard}>
            {/* Islamic Header & Seal */}
            <View style={styles.bismillahBox}>
              <Text style={styles.bismillahText}>Bismillahir-Rahmanir-Rahim</Text>
              <Text style={styles.madrasaTitle}>{sanad.organizationName || activeOrg?.name || DEFAULT_ORGANIZATION_NAME}</Text>
              <Text style={styles.madrasaEng}>{sanad.organizationName || activeOrg?.name || 'Suffah Digital Sanad'}</Text>
            </View>

            {/* Verification Status Banner */}
            <View style={styles.statusBanner}>
              <Ionicons name="checkmark-circle" size={22} color="#007A58" />
              <View style={{ flex: 1 }}>
                <Text style={styles.statusTitle}>Official Certificate Authenticated ✓</Text>
                <Text style={styles.statusSub}>Officially Issued & Verified Sanad</Text>
              </View>
            </View>

            {/* Details Grid */}
            <View style={styles.detailsBox}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Student / Graduate Name:</Text>
                <Text style={styles.detailValue}>{sanad.studentName}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Course / Discipline:</Text>
                <Text style={styles.detailValue}>{sanad.courseName}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Grade & Distinction:</Text>
                <Text style={[styles.detailValue, { color: '#005F46', fontWeight: '800' }]}>
                  {sanad.gradeLabel || 'Verified'}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Completion Date:</Text>
                <Text style={styles.detailValue}>
                  {(sanad.completionDate || '—') + (sanad.hijriDate ? (' (' + sanad.hijriDate + ')') : '')}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Certificate Serial No:</Text>
                <Text style={[styles.detailValue, styles.serialText]}>{sanad.certificateId}</Text>
              </View>
            </View>

            {/* Authority Stamp */}
            <View style={styles.authorityRow}>
              <View style={styles.stampBadge}>
                <Text style={styles.stampText}>★ OFFICIAL SEAL ★</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.authorityLabel}>Issuing Authority:</Text>
                <Text style={styles.authorityValue}>{sanad.issuingAuthority}</Text>
              </View>
            </View>

            {/* Share Action */}
            <TouchableOpacity
              style={styles.shareVerificationBtn}
              onPress={handleShareVerification}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Share certificate verification link"
            >
              <Ionicons name="share-social" size={18} color="#FFFFFF" />
              <Text style={styles.shareVerificationBtnText}>Share Verification Link</Text>
            </TouchableOpacity>
          </View>
        ) : searched ? (
          /* Unverified / Not Found Card */
          <View style={styles.errorCard}>
            <Ionicons name="close-circle" size={54} color="#DC2626" />
            <Text style={styles.errorTitle}>Certificate Record Not Found</Text>
            <Text style={styles.errorSub}>
              No authenticated certificate was found matching this serial number. Please re-check the serial number and try again.
            </Text>
          </View>
        ) : (
          /* Initial State Card */
          <View style={styles.infoCard}>
            <Ionicons name="shield-checkmark-outline" size={48} color="#C8A84E" />
            <Text style={styles.infoTitle}>Official Sanad Verification</Text>
            <Text style={styles.infoSub}>
              Enter a certificate serial number above to verify authentic degrees, certificates, and authorizations issued by affiliated Madrasas on Suffah.
            </Text>
          </View>
        )}
      </ScrollView>

      <UniversalShareStudioModal
        visible={!!sharePayload}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#002E23',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    alignItems: 'center',
  },
  arabicHeader: {
    fontSize: 14,
    color: '#C8A84E',
    fontWeight: '800',
    fontFamily: Platform.select({ ios: 'Geeza Pro', default: 'sans-serif' }),
  },
  headerTitle: {
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  scrollContent: {
    padding: SPACING.md,
    gap: 14,
    paddingBottom: 40,
  },
  searchCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: 8,
    ...SHADOWS.card,
  },
  searchLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    fontWeight: '600',
  },
  verifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#005F46',
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  verifyBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 13,
  },
  verifiedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 2,
    borderColor: '#C8A84E',
    gap: 12,
    ...SHADOWS.card,
  },
  bismillahBox: {
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 10,
    gap: 2,
  },
  bismillahText: {
    fontSize: 15,
    color: '#005F46',
    fontWeight: '700',
  },
  madrasaTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  madrasaEng: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    padding: 10,
    borderRadius: RADIUS.lg,
    gap: 10,
  },
  statusTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#007A58',
  },
  statusSub: {
    fontSize: 10,
    color: '#047857',
    fontWeight: '600',
  },
  detailsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.lg,
    padding: 12,
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 6,
  },
  detailLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  detailValue: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  serialText: {
    color: '#005F46',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  authorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFBEB',
    padding: 10,
    borderRadius: RADIUS.md,
  },
  stampBadge: {
    backgroundColor: '#C8A84E',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  stampText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#002E23',
  },
  authorityLabel: {
    fontSize: 10,
    color: '#92400E',
    fontWeight: '700',
  },
  authorityValue: {
    fontSize: 11,
    color: '#78350F',
    fontWeight: '600',
  },
  shareVerificationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#005F46',
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    gap: 8,
    marginTop: 4,
  },
  shareVerificationBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  errorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: '#FCA5A5',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#DC2626',
  },
  errorSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  infoSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
});
