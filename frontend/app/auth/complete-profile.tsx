import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useColorScheme,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SPACING, getThemeColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useActiveOrganization, getOrgDisplayBranding } from '@/lib/tenantContext';
import { safeReplace } from '@/lib/navigation';
import { FadeInView } from '@/components/ui';

const COUNTRY_DIAL_CODES = [
  { flag: '🇮🇳', code: '+91', label: 'India (+91)', minDigits: 10, maxDigits: 10 },
  { flag: '🇦🇪', code: '+971', label: 'UAE (+971)', minDigits: 7, maxDigits: 12 },
  { flag: '🇸🇦', code: '+966', label: 'Saudi Arabia (+966)', minDigits: 7, maxDigits: 12 },
  { flag: '🇬🇧', code: '+44', label: 'UK (+44)', minDigits: 7, maxDigits: 13 },
  { flag: '🇺🇸', code: '+1', label: 'USA / Canada (+1)', minDigits: 10, maxDigits: 10 },
  { flag: '🇵🇰', code: '+92', label: 'Pakistan (+92)', minDigits: 7, maxDigits: 12 },
  { flag: '🇧🇩', code: '+880', label: 'Bangladesh (+880)', minDigits: 7, maxDigits: 12 },
  { flag: '🇲🇾', code: '+60', label: 'Malaysia (+60)', minDigits: 7, maxDigits: 12 },
  { flag: '🇿🇦', code: '+27', label: 'South Africa (+27)', minDigits: 7, maxDigits: 12 },
  { flag: '🌍', code: '+', label: 'Other (+Intl)', minDigits: 7, maxDigits: 15 },
] as const;

export default function CompleteProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const isDarkMode = colorScheme === 'dark';
  const colors = getThemeColors(isDarkMode);
  const searchParams = useLocalSearchParams<{ orgId?: string; orgName?: string }>();
  const { activeOrg, activeOrgId, isDefaultOrg, switchOrganization } = useActiveOrganization();
  const { user, completeGoogleProfile, signOut } = useAuth();
  const scrollViewRef = useRef<ScrollView>(null);

  const [name, setName] = useState(user?.displayName || '');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [selectedCountry, setSelectedCountry] = useState<(typeof COUNTRY_DIAL_CODES)[number]>(COUNTRY_DIAL_CODES[0]);
  const [countryModalVisible, setCountryModalVisible] = useState(false);
  const [mobile, setMobile] = useState('');
  const [ageCategory, setAgeCategory] = useState<'adult' | 'minor'>('adult');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [joiningAsTeacher, setJoiningAsTeacher] = useState(false);
  const [teacherCode, setTeacherCode] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (searchParams.orgId) {
      void switchOrganization(searchParams.orgId);
    }
  }, [searchParams.orgId, switchOrganization]);

  useEffect(() => {
    if (!name && user?.displayName) {
      setName(user.displayName);
    }
  }, [name, user?.displayName]);

  const isValidDialDigits = useCallback(
    (rawDigits: string) =>
      /^\d+$/.test(rawDigits) &&
      rawDigits.length >= selectedCountry.minDigits &&
      rawDigits.length <= selectedCountry.maxDigits,
    [selectedCountry]
  );

  const orgBranding = useMemo(
    () => getOrgDisplayBranding(activeOrg, searchParams.orgId || activeOrgId),
    [activeOrg, activeOrgId, searchParams.orgId]
  );

  const handleComplete = async () => {
    Keyboard.dismiss();
    const cleanedMobile = mobile.replace(/\s+/g, '');
    const cleanedGuardianPhone = guardianPhone.replace(/\s+/g, '');

    if (name.trim().length < 3 || /\d/.test(name)) {
      setError('Please enter a valid full name (letters only, at least 3 characters).');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (gender !== 'male' && gender !== 'female') {
      setError('Please select Talib (Male) or Taliba (Female).');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (!isValidDialDigits(cleanedMobile)) {
      setError(
        selectedCountry.code === '+91'
          ? 'Please enter a valid 10-digit mobile number.'
          : `Please enter a valid mobile number (${selectedCountry.minDigits}-${selectedCountry.maxDigits} digits).`
      );
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (ageCategory === 'minor') {
      if (guardianName.trim().length < 3 || /\d/.test(guardianName)) {
        setError('Please enter a valid parent/guardian full name.');
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (!isValidDialDigits(cleanedGuardianPhone)) {
        setError('Please enter a valid parent/guardian mobile number.');
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (!guardianConsent) {
        setError('Parent/guardian consent is required for students under 18.');
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
    }
    if (!termsAccepted) {
      setError('Please accept the Terms & Conditions and Privacy Policy.');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await completeGoogleProfile({
        name: name.trim(),
        gender,
        phone: `${selectedCountry.code}${cleanedMobile}`,
        is_minor: ageCategory === 'minor',
        age_bracket: ageCategory === 'minor' ? 'under_18' : '18_plus',
        ...(ageCategory === 'minor'
          ? {
              guardian_name: guardianName.trim(),
              guardian_phone: `${selectedCountry.code}${cleanedGuardianPhone}`,
            }
          : {}),
        whatsapp_consent: Boolean(whatsappConsent),
        organization_id: searchParams.orgId || activeOrg?.id,
        teacher_code: joiningAsTeacher ? teacherCode.trim() : undefined,
      });

      if (result.error) {
        setError(result.error);
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }

      if (result.teacherWarning) {
        Alert.alert('Account Ready', result.teacherWarning, [
          { text: 'Continue', onPress: () => safeReplace(router, '/') },
        ]);
        return;
      }

      safeReplace(router, '/');
    } catch (err: any) {
      setError(err?.message || 'Could not complete your profile. Please try again.');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    } finally {
      setLoading(false);
    }
  };

  const handleUseAnotherAccount = async () => {
    await signOut();
    safeReplace(router, '/auth/login');
  };

  const inputSurface = isDarkMode ? '#132C23' : '#FAFCFB';
  const inputBorder = isDarkMode ? '#2E5043' : '#CBD5E1';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'right', 'bottom', 'left']}>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
        enabled={Platform.OS === 'ios'}
        style={styles.flex}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) + 32 }]}
          keyboardShouldPersistTaps="always"
          showsVerticalScrollIndicator={false}
        >
          <FadeInView style={styles.headerSection}>
            <View style={styles.logoContainer}>
              <Image
                source={require('../../assets/images/emblem_pure.png')}
                style={styles.logoImage}
                contentFit="contain"
                accessibilityLabel="SUFFAH emblem"
              />
            </View>
            <Text style={[styles.bismillahHeader, { color: isDarkMode ? '#34D399' : '#005F46' }]}>
              بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْم
            </Text>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              Complete Your Profile
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              One quick step to finish setting up your verified Google account.
            </Text>
          </FadeInView>

          <View style={[styles.accountBadge, { backgroundColor: isDarkMode ? '#102820' : '#ECFDF5', borderColor: isDarkMode ? '#1E4D3A' : '#A7F3D0' }]}>
            <Ionicons name="checkmark-circle" size={20} color="#10B981" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.accountBadgeTitle, { color: colors.text }]} numberOfLines={1}>
                {user?.displayName || 'Google Account'}
              </Text>
              <Text style={[styles.accountBadgeEmail, { color: colors.textMuted }]} numberOfLines={1}>
                {user?.email || 'Verified email'}
              </Text>
            </View>
            <View style={styles.verifiedPill}>
              <Text style={styles.verifiedPillText}>Verified</Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/select-madrasa')}
            style={[
              styles.campusSelectorCard,
              {
                backgroundColor: isDarkMode ? '#132C23' : '#FFFFFF',
                borderColor: isDarkMode ? '#2E5043' : '#E2E8E5',
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Select Madrasa Campus"
          >
            <View style={styles.campusIconCircle}>
              <Ionicons name="school" size={15} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.campusLabel, { color: colors.textMuted }]}>Enrolling for Madrasa:</Text>
              <Text style={[styles.campusName, { color: colors.text }]} numberOfLines={1}>
                {searchParams.orgName || orgBranding.name}
              </Text>
            </View>
            <View style={styles.campusChangePill}>
              <Text style={styles.campusChangeText}>Change</Text>
            </View>
          </TouchableOpacity>

          <View style={[styles.formCard, { backgroundColor: isDarkMode ? '#102820' : '#FFFFFF', borderColor: colors.border }]}>
            {error ? (
              <View style={[styles.errorBox, { backgroundColor: isDarkMode ? '#2D0A0A' : '#FEE4E2' }]} testID="complete-profile-error">
                <Ionicons name="alert-circle" size={18} color={COLORS.error} />
                <Text style={[styles.errorText, { color: COLORS.error }]}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Full Name</Text>
              <View style={[styles.inputRow, { backgroundColor: inputSurface, borderColor: inputBorder }]}>
                <Ionicons name="person-outline" size={18} color={colors.textMuted} style={{ marginRight: 10 }} />
                <TextInput
                  style={[styles.textInput, { color: colors.text }]}
                  value={name}
                  onChangeText={setName}
                  placeholder="Enter your full name"
                  placeholderTextColor={isDarkMode ? '#64748B' : '#94A3B8'}
                  autoCapitalize="words"
                  editable={!loading}
                  accessibilityLabel="Full Name"
                  testID="complete-profile-name-input"
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Gender / صنف (Talib / Taliba)</Text>
              <View style={styles.toggleRow}>
                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    {
                      borderColor: gender === 'male' ? '#005F46' : inputBorder,
                      backgroundColor: gender === 'male' ? '#005F46' : inputSurface,
                    },
                  ]}
                  onPress={() => {
                    try { void Haptics.selectionAsync(); } catch {}
                    setGender('male');
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel="Gender male"
                  accessibilityState={{ selected: gender === 'male' }}
                  disabled={loading}
                  testID="complete-profile-gender-male"
                >
                  <Ionicons name="man" size={16} color={gender === 'male' ? '#FFFFFF' : colors.textMuted} />
                  <Text style={[styles.toggleText, { color: gender === 'male' ? '#FFFFFF' : colors.text }]}>Talib (Male)</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    {
                      borderColor: gender === 'female' ? '#005F46' : inputBorder,
                      backgroundColor: gender === 'female' ? '#005F46' : inputSurface,
                    },
                  ]}
                  onPress={() => {
                    try { void Haptics.selectionAsync(); } catch {}
                    setGender('female');
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel="Gender female"
                  accessibilityState={{ selected: gender === 'female' }}
                  disabled={loading}
                  testID="complete-profile-gender-female"
                >
                  <Ionicons name="woman" size={16} color={gender === 'female' ? '#FFFFFF' : colors.textMuted} />
                  <Text style={[styles.toggleText, { color: gender === 'female' ? '#FFFFFF' : colors.text }]}>Taliba (Female)</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Mobile Number</Text>
              <View style={[styles.inputRow, { backgroundColor: inputSurface, borderColor: inputBorder }]}>
                <TouchableOpacity
                  style={styles.countryBtn}
                  onPress={() => setCountryModalVisible(true)}
                  disabled={loading}
                  accessibilityRole="button"
                  accessibilityLabel={`Country code ${selectedCountry.code}, tap to change`}
                >
                  <Text style={{ fontSize: 16 }}>{selectedCountry.flag}</Text>
                  <Text style={[styles.countryCodeText, { color: colors.text }]}>{selectedCountry.code}</Text>
                  <Ionicons name="chevron-down" size={12} color={colors.textMuted} />
                </TouchableOpacity>
                <View style={[styles.dividerVert, { backgroundColor: inputBorder }]} />
                <TextInput
                  style={[styles.textInput, { color: colors.text }]}
                  value={mobile}
                  onChangeText={setMobile}
                  placeholder={selectedCountry.code === '+91' ? '00000 00000' : 'Mobile number'}
                  placeholderTextColor={isDarkMode ? '#64748B' : '#94A3B8'}
                  keyboardType="numeric"
                  editable={!loading}
                  accessibilityLabel="Mobile Number"
                  testID="complete-profile-mobile-input"
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>Student Age Group (Google Play Child Safety)</Text>
              <View style={styles.toggleRow}>
                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    {
                      borderColor: ageCategory === 'adult' ? '#005F46' : inputBorder,
                      backgroundColor: ageCategory === 'adult' ? '#005F46' : inputSurface,
                    },
                  ]}
                  onPress={() => setAgeCategory('adult')}
                  accessibilityRole="radio"
                  accessibilityLabel="Age category adult"
                  accessibilityState={{ selected: ageCategory === 'adult' }}
                  disabled={loading}
                  testID="complete-profile-age-adult"
                >
                  <Ionicons name="person" size={15} color={ageCategory === 'adult' ? '#FFFFFF' : colors.textMuted} />
                  <Text style={[styles.toggleText, { color: ageCategory === 'adult' ? '#FFFFFF' : colors.text }]}>18+ Years</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.toggleBtn,
                    {
                      borderColor: ageCategory === 'minor' ? '#005F46' : inputBorder,
                      backgroundColor: ageCategory === 'minor' ? '#005F46' : inputSurface,
                    },
                  ]}
                  onPress={() => setAgeCategory('minor')}
                  accessibilityRole="radio"
                  accessibilityLabel="Age category minor"
                  accessibilityState={{ selected: ageCategory === 'minor' }}
                  disabled={loading}
                  testID="complete-profile-age-minor"
                >
                  <Ionicons name="school" size={15} color={ageCategory === 'minor' ? '#FFFFFF' : colors.textMuted} />
                  <Text style={[styles.toggleText, { color: ageCategory === 'minor' ? '#FFFFFF' : colors.text }]}>Under 18</Text>
                </TouchableOpacity>
              </View>

              {ageCategory === 'minor' && (
                <View style={[styles.guardianCard, { backgroundColor: isDarkMode ? '#0E231B' : '#F0FDF4', borderColor: isDarkMode ? '#1E4D3A' : '#DCFCE7' }]}>
                  <Text style={styles.guardianTitle}>Parent / Guardian Consent Required</Text>
                  <View style={[styles.inputRow, { backgroundColor: inputSurface, borderColor: inputBorder }]}>
                    <Ionicons name="person-circle-outline" size={18} color={colors.textMuted} style={{ marginRight: 10 }} />
                    <TextInput
                      style={[styles.textInput, { color: colors.text }]}
                      value={guardianName}
                      onChangeText={setGuardianName}
                      placeholder="Parent / Guardian full name"
                      placeholderTextColor={isDarkMode ? '#64748B' : '#94A3B8'}
                      autoCapitalize="words"
                      editable={!loading}
                      accessibilityLabel="Parent or Guardian Full Name"
                      testID="complete-profile-guardian-name"
                    />
                  </View>
                  <View style={[styles.inputRow, { backgroundColor: inputSurface, borderColor: inputBorder }]}>
                    <Ionicons name="call-outline" size={18} color={colors.textMuted} style={{ marginRight: 10 }} />
                    <TextInput
                      style={[styles.textInput, { color: colors.text }]}
                      value={guardianPhone}
                      onChangeText={setGuardianPhone}
                      placeholder="Parent / Guardian mobile number"
                      placeholderTextColor={isDarkMode ? '#64748B' : '#94A3B8'}
                      keyboardType="numeric"
                      editable={!loading}
                      accessibilityLabel="Parent or Guardian Mobile Number"
                      testID="complete-profile-guardian-phone"
                    />
                  </View>
                  <View style={styles.consentRow}>
                    <Pressable
                      onPress={() => !loading && setGuardianConsent((v) => !v)}
                      style={styles.checkboxTouch}
                      accessibilityRole="checkbox"
                      accessibilityLabel="Parental Consent Acceptance"
                      accessibilityState={{ checked: guardianConsent }}
                      testID="complete-profile-guardian-consent"
                    >
                      <Ionicons
                        name={guardianConsent ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={guardianConsent ? '#10B981' : colors.textMuted}
                      />
                    </Pressable>
                    <Text style={[styles.consentLabel, { color: colors.text }]}>
                      I am the parent/guardian or have parental consent for this student to enroll at {searchParams.orgName || orgBranding.name}.
                    </Text>
                  </View>
                </View>
              )}
            </View>

            <TouchableOpacity
              style={[
                styles.teacherTogglePill,
                {
                  backgroundColor: isDarkMode ? '#132C23' : '#FFFBEB',
                  borderColor: joiningAsTeacher ? '#D97706' : (isDarkMode ? '#2E5043' : '#FDE68A'),
                },
              ]}
              onPress={() => setJoiningAsTeacher((v) => !v)}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Toggle joining as teacher with access code"
            >
              <Ionicons name="key-outline" size={16} color="#D97706" />
              <Text style={[styles.teacherToggleText, { color: isDarkMode ? '#FCD34D' : '#92400E' }]}>
                {joiningAsTeacher ? 'Hide Teacher Code' : 'Joining as a Teacher? Enter Access Code'}
              </Text>
              <Ionicons name={joiningAsTeacher ? 'chevron-up' : 'chevron-down'} size={16} color="#D97706" />
            </TouchableOpacity>

            {joiningAsTeacher && (
              <View style={[styles.inputRow, { backgroundColor: inputSurface, borderColor: inputBorder }]}>
                <Ionicons name="ribbon-outline" size={18} color={colors.textMuted} style={{ marginRight: 10 }} />
                <TextInput
                  style={[styles.textInput, { color: colors.text }]}
                  value={teacherCode}
                  onChangeText={setTeacherCode}
                  placeholder="e.g. TCH-0001"
                  placeholderTextColor={isDarkMode ? '#64748B' : '#94A3B8'}
                  autoCapitalize="characters"
                  editable={!loading}
                  accessibilityLabel="Teacher Access Code"
                  testID="complete-profile-teacher-code"
                />
              </View>
            )}

            <View style={styles.consentRow}>
              <Pressable
                onPress={() => !loading && setTermsAccepted((v) => !v)}
                style={styles.checkboxTouch}
                accessibilityRole="checkbox"
                accessibilityLabel="Accept Terms and Conditions and Privacy Policy"
                accessibilityState={{ checked: termsAccepted }}
                testID="complete-profile-terms-checkbox"
              >
                <Ionicons
                  name={termsAccepted ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={termsAccepted ? '#10B981' : colors.textMuted}
                />
              </Pressable>
              <Text style={[styles.consentLabel, { color: colors.text }]}>
                I agree to the{' '}
                <Text style={styles.hyperlink} onPress={() => router.push('/terms')}>
                  Terms &amp; Conditions
                </Text>{' '}
                and{' '}
                <Text style={styles.hyperlink} onPress={() => router.push('/privacy')}>
                  Privacy Policy
                </Text>.
              </Text>
            </View>

            <View style={styles.consentRow}>
              <Pressable
                onPress={() => !loading && setWhatsappConsent((v) => !v)}
                style={styles.checkboxTouch}
                accessibilityRole="checkbox"
                accessibilityLabel="Agree to receive WhatsApp Madrasa updates"
                accessibilityState={{ checked: whatsappConsent }}
                testID="complete-profile-whatsapp-checkbox"
              >
                <Ionicons
                  name={whatsappConsent ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={whatsappConsent ? '#10B981' : colors.textMuted}
                />
              </Pressable>
              <Text style={[styles.consentLabel, { color: colors.text }]}>
                {isDefaultOrg && !searchParams.orgId
                  ? 'I agree to receive admission & Madrasa updates on WhatsApp (+91 63669 19122).'
                  : `I agree to receive admission & Madrasa updates from ${searchParams.orgName || orgBranding.name} on WhatsApp.`}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              style={[styles.primaryBtn, { backgroundColor: '#005F46', opacity: loading ? 0.72 : 1 }]}
              onPress={handleComplete}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Complete setup and continue"
              testID="complete-profile-submit-btn"
            >
              {loading ? (
                <View style={styles.loaderRow}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Saving profile…</Text>
                </View>
              ) : (
                <View style={styles.loaderRow}>
                  <Text style={styles.primaryBtnText}>Complete Setup &amp; Continue</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                </View>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.switchAccountBtn}
            onPress={handleUseAnotherAccount}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel="Use a different account"
            testID="complete-profile-signout-btn"
          >
            <Ionicons name="log-out-outline" size={16} color={colors.textMuted} />
            <Text style={[styles.switchAccountText, { color: colors.textMuted }]}>Use a different account</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        transparent
        visible={countryModalVisible}
        animationType="fade"
        onRequestClose={() => setCountryModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: isDarkMode ? '#102820' : '#FFFFFF', borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Select Country Dial Code</Text>
            <ScrollView style={{ width: '100%' }}>
              {COUNTRY_DIAL_CODES.map((c) => {
                const selected = c.label === selectedCountry.label;
                return (
                  <TouchableOpacity
                    key={c.label}
                    style={[
                      styles.countryOptionRow,
                      selected && { backgroundColor: isDarkMode ? '#132C23' : '#ECFDF5', borderColor: '#10B981' },
                    ]}
                    onPress={() => {
                      setSelectedCountry(c);
                      setCountryModalVisible(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${c.label}`}
                  >
                    <Text style={{ fontSize: 18 }}>{c.flag}</Text>
                    <Text style={[styles.countryOptionLabel, { color: colors.text }]}>{c.label}</Text>
                    {selected && <Ionicons name="checkmark-circle" size={18} color="#10B981" />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: '#64748B', marginTop: 10 }]}
              onPress={() => setCountryModalVisible(false)}
            >
              <Text style={styles.primaryBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 14,
  },
  logoContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    marginBottom: 8,
  },
  logoImage: { width: '100%', height: '100%' },
  bismillahHeader: { fontSize: 13.5, fontWeight: '700', marginBottom: 4 },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center', marginBottom: 4 },
  subtitle: { fontSize: 13, textAlign: 'center', lineHeight: 19, paddingHorizontal: 12 },
  accountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  accountBadgeTitle: { fontSize: 14, fontWeight: '700' },
  accountBadgeEmail: { fontSize: 12, fontWeight: '500' },
  verifiedPill: {
    backgroundColor: '#10B981',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  verifiedPillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  campusSelectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    gap: 10,
  },
  campusIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  campusLabel: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase' },
  campusName: { fontSize: 13.5, fontWeight: '700' },
  campusChangePill: {
    backgroundColor: '#F0F9F5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C2E5D9',
  },
  campusChangeText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  formCard: {
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    gap: 16,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDA29B',
  },
  errorText: { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  fieldGroup: { gap: 8 },
  fieldLabel: { fontSize: 13, fontWeight: '700', paddingLeft: 2 },
  inputRow: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  textInput: { flex: 1, fontSize: 15, fontWeight: '500', paddingVertical: 10 },
  countryBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 10, paddingRight: 8 },
  countryCodeText: { fontSize: 14, fontWeight: '700' },
  dividerVert: { width: 1, height: 22, marginRight: 10 },
  toggleRow: { flexDirection: 'row', gap: 8 },
  toggleBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  toggleText: { fontSize: 12.5, fontWeight: '700' },
  guardianCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 10,
    marginTop: 4,
  },
  guardianTitle: { fontSize: 13.5, fontWeight: '800', color: '#059669' },
  teacherTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  teacherToggleText: { flex: 1, fontSize: 13, fontWeight: '700' },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  checkboxTouch: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8 },
  consentLabel: { flex: 1, fontSize: 13.5, lineHeight: 19, fontWeight: '500' },
  hyperlink: { fontWeight: '700', textDecorationLine: 'underline' },
  primaryBtn: {
    minHeight: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  loaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800' },
  switchAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    marginTop: 14,
  },
  switchAccountText: { fontSize: 13.5, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '75%',
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  countryOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 4,
  },
  countryOptionLabel: { flex: 1, fontSize: 14, fontWeight: '600' },
});
