import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Linking,
  Modal,
  useColorScheme,
  Alert,
  TextInput,
  Pressable,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useActiveOrganization, getOrgDisplayBranding, resolveOrgHelpline } from '@/lib/tenantContext';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, SPACING, RADIUS, TYPOGRAPHY, getThemeColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePlatformConfig } from '@/lib/platformConfig';
import type { OnboardingRole } from '@/lib/roles';
import { FadeInView, ScalePressable } from '@/components/ui';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { WHATSAPP_HELP_URL } from '@/lib/links';
import { safeReplace } from '@/lib/navigation';
import {
  markSignupStarted,
  markVerificationModalContinue,
  markVerificationModalShown,
  trackEmailVerificationError,
} from '@/lib/emailVerificationAnalytics';

// FUTURE ARCHITECTURE PREPARATION CONFIG
const FUTURE_CHANNELS_CONFIG = {
  persistence: {
    phonePersistenceEnabled: true, 
    guardianContactEnabled: true,
    parentAccountsEnabled: false,
  },
  verification: {
    otpLoginEnabled: false,
    whatsappVerificationEnabled: false,
    smsNotificationsEnabled: false,
  }
};

type PremiumInputProps = {
  label: string;
  leftIcon: keyof typeof Ionicons.glyphMap;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  error?: string;
  success?: boolean;
  secureTextEntry?: boolean;
  rightElement?: React.ReactNode;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  disabled?: boolean;
  prefix?: React.ReactNode;
  testID?: string;
  onSubmitEditing?: () => void;
  returnKeyType?: 'next' | 'done' | 'go' | 'search' | 'send';
  blurOnSubmit?: boolean;
  autoComplete?: 'email' | 'password' | 'current-password' | 'new-password' | 'username' | 'name' | 'tel' | 'off';
  textContentType?: 'emailAddress' | 'password' | 'name' | 'telephoneNumber' | 'none';
};

const PremiumInput = React.forwardRef<TextInput, PremiumInputProps>(function PremiumInput({
  label,
  leftIcon,
  value,
  onChangeText,
  placeholder,
  error,
  success,
  secureTextEntry,
  rightElement,
  keyboardType = 'default',
  autoCapitalize = 'none',
  disabled = false,
  prefix,
  testID,
  onSubmitEditing,
  returnKeyType,
  blurOnSubmit,
  autoComplete = 'off',
  textContentType = 'none',
}: PremiumInputProps, ref) {
  const colorScheme = useColorScheme();
  const isDarkMode = colorScheme === 'dark';
  const colors = getThemeColors(isDarkMode);
  const [isFocused, setIsFocused] = useState(false);

  const activeBorderColor = error 
    ? colors.error 
    : isFocused 
      ? '#005F46' 
      : (isDarkMode ? '#2E3D5C' : '#E2E8E5');

  const activeBgColor = isDarkMode 
    ? (isFocused ? '#132C23' : '#102820') 
    : (isFocused ? '#FFFFFF' : '#FAFCFB');

  const labelColor = error 
    ? colors.error 
    : isFocused 
      ? (isDarkMode ? '#10B981' : '#005F46') 
      : colors.textMuted;

  return (
    <View style={styles.inputContainer} collapsable={false}>
      <Text style={[styles.inputLabel, { color: labelColor }]}>
        {label}
      </Text>
      <View 
        collapsable={false}
        style={[
          styles.inputRow,
          { 
            borderColor: activeBorderColor, 
            backgroundColor: activeBgColor,
            shadowColor: isFocused ? '#005F46' : 'transparent',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: isFocused ? 0.06 : 0,
            shadowRadius: 4,
          },
          disabled && styles.inputRowDisabled
        ]}
      >
        <Ionicons 
          name={leftIcon} 
          size={20} 
          color={error ? colors.error : (isFocused ? (isDarkMode ? '#10B981' : '#005F46') : colors.textMuted)} 
          style={styles.leftIcon} 
        />
        {prefix ? <View style={styles.prefixContainer}>{prefix}</View> : null}
        <TextInput
          ref={ref}
          collapsable={false}
          style={[styles.textInput, { color: colors.text }]}
          placeholder={placeholder}
          placeholderTextColor={isDarkMode ? '#71817B' : '#94A3B8'}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          spellCheck={false}
          editable={!disabled}
          autoComplete={autoComplete}
          textContentType={textContentType}
          importantForAutofill={autoComplete !== 'off' ? 'yes' : 'no'}
          returnKeyType={returnKeyType ?? (secureTextEntry ? 'done' : 'next')}
          blurOnSubmit={blurOnSubmit ?? !!secureTextEntry}
          onSubmitEditing={onSubmitEditing}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          testID={testID}
          accessibilityLabel={label}
        />
        {rightElement}
      </View>
      {error ? (
        <Text style={[styles.inputErrorText, { color: colors.error }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
});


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

const PENDING_TEACHER_CODE_KEY = '@suffah_pending_teacher_code_v1';

export default function SignupScreen() {
  const router = useRouter();
  const searchParams = useLocalSearchParams<{ orgId?: string; orgName?: string; mode?: string }>();
  const { activeOrg, activeOrgId, isDefaultOrg, switchOrganization } = useActiveOrganization();
  const platformConfig = usePlatformConfig();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const isDarkMode = colorScheme === 'dark';
  const colors = getThemeColors(isDarkMode);
  
  const { user, signUp, signInWithGoogle, showSignupVerificationPrompt, acknowledgeSignupVerificationPrompt } = useAuth();
  const modalShownTrackedRef = useRef(false);

  // Field refs for focus chain (prevents autofill jump)
  const mobileRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);

  // Form State
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [selectedCountry, setSelectedCountry] = useState<(typeof COUNTRY_DIAL_CODES)[number]>(COUNTRY_DIAL_CODES[0]);
  const [countryModalVisible, setCountryModalVisible] = useState(false);
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [joiningAsTeacher, setJoiningAsTeacher] = useState(searchParams.mode === 'teacher');
  const [teacherCode, setTeacherCode] = useState('');
  const role: OnboardingRole = 'student';
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [whatsappConsent, setWhatsappConsent] = useState(true);

  // Age & Guardian Consent State (Phase 45A Child Safety)
  const [ageCategory, setAgeCategory] = useState<'adult' | 'minor'>('adult');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);

  // UI State
  const [step, setStep] = useState<1 | 2>(1);
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);

  // Name Validation derived cleanly
  const nameError = useMemo(() => {
    if (!submitted || name.length === 0) return '';
    if (name.trim().length < 3) return 'Name must be at least 3 characters';
    if (/\d/.test(name)) return 'Name cannot contain numbers';
    return '';
  }, [submitted, name]);

  const isValidDialDigits = useCallback(
    (rawDigits: string) => {
      if (!/^\d+$/.test(rawDigits)) return false;
      return rawDigits.length >= selectedCountry.minDigits && rawDigits.length <= selectedCountry.maxDigits;
    },
    [selectedCountry]
  );

  // Mobile Validation derived cleanly
  const mobileError = useMemo(() => {
    const cleaned = mobile.replace(/\s+/g, '');
    if (!submitted || cleaned.length === 0) return '';
    if (!/^\d*$/.test(cleaned)) return 'Mobile number must contain digits only';
    if (!isValidDialDigits(cleaned)) {
      return selectedCountry.code === '+91'
        ? 'Mobile number must be exactly 10 digits'
        : `Enter ${selectedCountry.minDigits}-${selectedCountry.maxDigits} digits (${selectedCountry.code})`;
    }
    return '';
  }, [submitted, mobile, isValidDialDigits, selectedCountry]);

  // Guardian Validations (for minors)
  const guardianNameError = useMemo(() => {
    if (ageCategory !== 'minor') return '';
    if (!submitted || guardianName.length === 0) return '';
    if (guardianName.trim().length < 3) return 'Parent/Guardian name must be at least 3 characters';
    if (/\d/.test(guardianName)) return 'Guardian name cannot contain numbers';
    return '';
  }, [submitted, ageCategory, guardianName]);

  const guardianPhoneError = useMemo(() => {
    if (ageCategory !== 'minor') return '';
    const cleaned = guardianPhone.replace(/\s+/g, '');
    if (!submitted || cleaned.length === 0) return '';
    if (!/^\d*$/.test(cleaned)) return 'Guardian mobile number must contain digits only';
    if (!isValidDialDigits(cleaned)) {
      return selectedCountry.code === '+91'
        ? 'Guardian mobile number must be exactly 10 digits'
        : `Enter ${selectedCountry.minDigits}-${selectedCountry.maxDigits} digits`;
    }
    return '';
  }, [submitted, ageCategory, guardianPhone, isValidDialDigits, selectedCountry]);

  // Email Validation derived cleanly
  const emailValid = useMemo(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), [email]);
  const emailError = useMemo(() => {
    if (!submitted || email.length === 0 || emailValid) return '';
    return 'Please enter a valid email address';
  }, [submitted, email, emailValid]);

  // Password Strength
  const passwordValidation = useMemo(() => {
    const hasMinLen = password.length >= 8;
    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);

    return {
      hasMinLen,
      hasUpper,
      hasLower,
      hasNumber,
      hasSpecial,
      isValid: hasMinLen && hasUpper && hasLower && hasNumber && hasSpecial,
    };
  }, [password]);

  // Confirm Password Validation derived cleanly
  const confirmPasswordMessage = useMemo(() => {
    if (!submitted || confirmPassword.length === 0) return '';
    return confirmPassword === password ? '✓ Passwords Match' : '❌ Passwords Do Not Match';
  }, [submitted, password, confirmPassword]);

  const confirmPasswordIsError = useMemo(() => {
    if (!submitted || confirmPassword.length === 0) return false;
    return confirmPassword !== password;
  }, [submitted, password, confirmPassword]);

  // Determine if Step 1 is ready to advance
  const step1IsValid = useMemo(() => {
    const cleanedMobile = mobile.replace(/\s+/g, '');
    return (
      name.trim().length >= 3 &&
      !/\d/.test(name) &&
      (gender === 'male' || gender === 'female') &&
      isValidDialDigits(cleanedMobile) &&
      emailValid &&
      passwordValidation.isValid &&
      confirmPassword === password &&
      !loading
    );
  }, [name, gender, mobile, isValidDialDigits, emailValid, passwordValidation.isValid, confirmPassword, password, loading]);

  const handleNextStep = () => {
    Keyboard.dismiss();
    setSubmitted(true);
    const cleanedMobile = mobile.replace(/\s+/g, '');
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
    if (!emailValid) {
      setError('Please enter a valid email address.');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (!passwordValidation.isValid) {
      setError('Password does not meet the security requirements.');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setError('');
    setSubmitted(false);
    setStep(2);
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  };

  // Determine if form is ready to submit
  const formIsValid = useMemo(() => {
    const cleanedMobile = mobile.replace(/\s+/g, '');
    const basicValid =
      name.trim().length >= 3 &&
      !/\d/.test(name) &&
      (gender === 'male' || gender === 'female') &&
      isValidDialDigits(cleanedMobile) &&
      emailValid &&
      passwordValidation.isValid &&
      confirmPassword === password &&
      termsAccepted &&
      !loading;

    if (!basicValid) return false;

    if (ageCategory === 'minor') {
      const cleanedGuardianPhone = guardianPhone.replace(/\s+/g, '');
      return (
        guardianName.trim().length >= 3 &&
        !/\d/.test(guardianName) &&
        isValidDialDigits(cleanedGuardianPhone) &&
        guardianConsent
      );
    }

    return true;
  }, [
    name,
    gender,
    mobile,
    isValidDialDigits,
    emailValid,
    passwordValidation.isValid,
    confirmPassword,
    password,
    termsAccepted,
    loading,
    ageCategory,
    guardianName,
    guardianPhone,
    guardianConsent,
  ]);

  useEffect(() => {
    if (searchParams.orgId) {
      void switchOrganization(searchParams.orgId);
    }
  }, [searchParams.orgId, switchOrganization]);

  useEffect(() => {
    if (!showSignupVerificationPrompt || modalShownTrackedRef.current) return;
    modalShownTrackedRef.current = true;
    void markVerificationModalShown(user?.uid || '');
    const timer = setTimeout(() => {
      acknowledgeSignupVerificationPrompt();
      safeReplace(router, '/auth/pending');
    }, 2800);
    return () => clearTimeout(timer);
  }, [showSignupVerificationPrompt, acknowledgeSignupVerificationPrompt, router, user]);

  const handleContinueToVerification = useCallback(() => {
    void markVerificationModalContinue(user?.uid);
    acknowledgeSignupVerificationPrompt();
    try {
      safeReplace(router, '/auth/pending');
    } catch (err) {
      trackEmailVerificationError('verification_navigation_failed', err, { uid: user?.uid || '', target: '/auth/pending' });
    }
  }, [acknowledgeSignupVerificationPrompt, router, user?.uid]);

  const handleSignup = async () => {
    Keyboard.dismiss();
    if (!platformConfig.signups_enabled) {
      setError('New account registrations are temporarily paused. Please try again later.');
      return;
    }
    setSubmitted(true);
    if (!formIsValid) {
      const cleanedMobile = mobile.replace(/\s+/g, '');
      if (name.trim().length < 3 || /\d/.test(name)) {
        setError('Please enter a valid full name (letters only, at least 3 characters).');
      } else if (gender !== 'male' && gender !== 'female') {
        setError('Please select Talib (Male) or Taliba (Female).');
      } else if (!emailValid) {
        setError('Please enter a valid email address.');
      } else if (!isValidDialDigits(cleanedMobile)) {
        setError(
          selectedCountry.code === '+91'
            ? 'Please enter a valid 10-digit mobile number.'
            : `Please enter a valid mobile number (${selectedCountry.minDigits}-${selectedCountry.maxDigits} digits).`
        );
      } else if (!passwordValidation.isValid) {
        setError('Password does not meet the security requirements.');
      } else if (password !== confirmPassword) {
        setError('Passwords do not match.');
      } else if (!termsAccepted) {
        setError('Please accept the Terms & Conditions and Privacy Policy.');
      } else if (ageCategory === 'minor') {
        const cleanedGuardianPhone = guardianPhone.replace(/\s+/g, '');
        if (guardianName.trim().length < 3 || /\d/.test(guardianName)) {
          setError('Please enter a valid guardian name.');
        } else if (!isValidDialDigits(cleanedGuardianPhone)) {
          setError('Please enter a valid guardian mobile number.');
        } else if (!guardianConsent) {
          setError('Parent/guardian consent is required for students under 18.');
        } else {
          setError('Please review all fields and correct the highlighted errors.');
        }
      } else {
        setError('Please fill all required fields correctly.');
      }
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    if (loading) return;

    markSignupStarted();
    setLoading(true);
    setError('');

    // Format international phone number cleanly
    const cleanedMobile = mobile.replace(/\s+/g, '');
    const cleanedGuardianPhone = guardianPhone.replace(/\s+/g, '');
    const fullPhone = cleanedMobile ? `${selectedCountry.code}${cleanedMobile}` : '';
    const fullGuardianPhone = cleanedGuardianPhone ? `${selectedCountry.code}${cleanedGuardianPhone}` : '';
    try {
      const cleanPendingCode = joiningAsTeacher ? teacherCode.trim() : '';

      const complianceData = {
        is_minor: ageCategory === 'minor',
        age_bracket: ageCategory === 'minor' ? 'under_18' : '18_plus',
        phone: fullPhone,
        gender: gender as 'male' | 'female',
        whatsapp_consent: Boolean(whatsappConsent),
        organization_id: searchParams.orgId || activeOrg?.id,
        ...(ageCategory === 'minor'
          ? {
              guardian_name: guardianName.trim(),
              guardian_phone: fullGuardianPhone,
            }
          : {}),
      };

      const err = await signUp(
        name.trim(),
        email.trim().toLowerCase(),
        password,
        role,
        '',
        complianceData
      );
      if (err) {
        await AsyncStorage.removeItem(PENDING_TEACHER_CODE_KEY).catch(() => {});
        setError(err);
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      } else {
        if (cleanPendingCode) {
          await AsyncStorage.setItem(PENDING_TEACHER_CODE_KEY, cleanPendingCode).catch(() => {});
        } else {
          await AsyncStorage.removeItem(PENDING_TEACHER_CODE_KEY).catch(() => {});
        }
        // Account created successfully. The AuthContext showSignupVerificationPrompt modal
        // will be shown. The modal button and timeout will transition the user cleanly to /auth/pending.
      }
    } catch (e: any) {
      await AsyncStorage.removeItem(PENDING_TEACHER_CODE_KEY).catch(() => {});
      setError(e?.message || 'Signup failed. Please try again.');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    } finally {
      setLoading(false);
    }
  };

  const phonePrefix = useMemo(() => (
    <TouchableOpacity
      style={styles.countrySelector}
      onPress={() => setCountryModalVisible(true)}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={`Country code ${selectedCountry.code}, tap to change`}
      testID="signup-country-code-btn"
    >
      <Text style={styles.flagText}>{selectedCountry.flag}</Text>
      <Text style={[styles.codeText, { color: colors.text }]}>{selectedCountry.code}</Text>
      <Ionicons name="chevron-down" size={12} color={colors.textMuted} style={{ marginLeft: 2 }} />
      <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
    </TouchableOpacity>
  ), [colors, selectedCountry, loading]);

  const handleGoogleSignup = async () => {
    if (loading || googleLoading) return;
    if (!platformConfig.signups_enabled) {
      setError('New account registrations are temporarily paused. Please try again later.');
      return;
    }
    Keyboard.dismiss();
    setGoogleLoading(true);
    setError('');
    try {
      const res = await signInWithGoogle();
      if (res.cancelled) return;
      if (res.error) {
        setError(res.error);
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
      if (res.needsProfileCompletion) {
        safeReplace(router, '/auth/complete-profile' as any);
      }
    } catch (e: any) {
      setError(e?.message || 'Google Sign-In failed. Please try again.');
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    } finally {
      setGoogleLoading(false);
    }
  };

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
          keyboardDismissMode="on-drag"
          removeClippedSubviews={false}
          showsVerticalScrollIndicator={false}
        >
          <FadeInView style={styles.headerSection}>
            <View style={styles.emblemAura}>
              <View style={styles.logoContainer}>
                <Image
                  source={require('../../assets/images/emblem_pure.png')}
                  style={styles.logoImage}
                  contentFit="contain"
                  accessibilityLabel="SUFFAH emblem"
                />
              </View>
            </View>
            
            <Text style={[styles.bismillahHeader, { color: isDarkMode ? '#34D399' : '#005F46' }]}>بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْم</Text>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Create Account</Text>
            <Text style={[styles.institutionArabic, { color: isDarkMode ? '#34D399' : '#005F46' }]}>صُـفَّـة • بوابة المدارس الإسلامية</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              Begin your sacred learning journey with your Madrasa
            </Text>
          </FadeInView>

          {step === 1 && (
            <FadeInView delay={40}>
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
                accessibilityLabel="Select Madrasa Campus"
              >
                <View style={styles.campusIconCircle}>
                  <Ionicons name="school" size={15} color="#FFFFFF" />
                </View>
                <View style={styles.campusInfo}>
                  <Text style={[styles.campusLabel, { color: colors.textMuted }]}>
                    Enrolling for Madrasa Campus:
                  </Text>
                  <Text style={[styles.campusName, { color: colors.text }]} numberOfLines={1}>
                    {searchParams.orgName || getOrgDisplayBranding(activeOrg, searchParams.orgId || activeOrgId).name}
                  </Text>
                </View>
                <View style={styles.campusChangePill}>
                  <Text style={styles.campusChangeText}>Change</Text>
                  <Ionicons name="swap-horizontal" size={12} color={COLORS.primary} style={{ marginLeft: 3 }} />
                </View>
              </TouchableOpacity>
            </FadeInView>
          )}

          <FadeInView delay={60}>
            <View style={[styles.formCard, { backgroundColor: isDarkMode ? '#102820' : '#FFFFFF', borderColor: colors.border }]}>

              {/* Compact 2-Step Indicator */}
              <View style={styles.stepHeader}>
                <View style={styles.stepTitleRow}>
                  <Text style={[styles.stepBadgeText, { color: isDarkMode ? '#34D399' : '#005F46' }]}>
                    STEP {step} OF 2
                  </Text>
                  <Text style={[styles.stepSubtitleText, { color: colors.textMuted }]}>
                    {step === 1 ? 'Account Details' : 'Age Group & Consent'}
                  </Text>
                </View>
                <View style={[styles.stepTrack, { backgroundColor: isDarkMode ? '#1B2E26' : '#E2E8E5' }]}>
                  <View
                    style={[
                      styles.stepFill,
                      { width: step === 1 ? '50%' : '100%', backgroundColor: isDarkMode ? '#10B981' : '#005F46' },
                    ]}
                  />
                </View>
              </View>
              
              {error ? (
                <View style={[styles.errorBox, { backgroundColor: isDarkMode ? '#2D0A0A' : '#FEE4E2' }]} testID="signup-error">
                  <Ionicons name="alert-circle" size={18} color={COLORS.error} />
                  <Text style={[styles.errorText, { color: COLORS.error }]}>{error}</Text>
                </View>
              ) : null}

              {step === 1 ? (
                <>
                  <GoogleSignInButton
                    label="Continue with Google"
                    dividerLabel="or create account with email"
                    loading={googleLoading}
                    disabled={loading}
                    onPress={handleGoogleSignup}
                    testID="signup-google-btn"
                  />

                  {/* 1. Full Name */}
                  <PremiumInput
                    label="Full Name"
                    leftIcon="person-outline"
                    placeholder="Enter your full name"
                    value={name}
                    onChangeText={setName}
                    error={nameError}
                    success={name.length >= 3 && !nameError}
                    disabled={loading}
                    autoCapitalize="words"
                    autoComplete="name"
                    textContentType="name"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => mobileRef.current?.focus()}
                    testID="signup-name-input"
                  />

                  {/* 1B. Gender Selection (Talib / Taliba) */}
                  <View style={styles.ageSection}>
                    <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                      Gender / صنف (Talib / Taliba)
                    </Text>
                    <View style={styles.ageToggleRow}>
                      <TouchableOpacity
                        style={[
                          styles.ageToggleBtn,
                          gender === 'male' && styles.ageToggleBtnActive,
                          {
                            borderColor: gender === 'male' ? '#005F46' : (isDarkMode ? '#2E3D5C' : '#E7E4DA'),
                            backgroundColor: gender === 'male' ? '#005F46' : (isDarkMode ? '#132C23' : '#FFFFFF'),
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
                        testID="signup-gender-male-btn"
                      >
                        <Ionicons
                          name="man"
                          size={16}
                          color={gender === 'male' ? '#FFFFFF' : colors.textMuted}
                        />
                        <Text style={[styles.ageToggleText, { color: gender === 'male' ? '#FFFFFF' : colors.text }]}>
                          Talib (Male)
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[
                          styles.ageToggleBtn,
                          gender === 'female' && styles.ageToggleBtnActive,
                          {
                            borderColor: gender === 'female' ? '#005F46' : (isDarkMode ? '#2E3D5C' : '#E7E4DA'),
                            backgroundColor: gender === 'female' ? '#005F46' : (isDarkMode ? '#132C23' : '#FFFFFF'),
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
                        testID="signup-gender-female-btn"
                      >
                        <Ionicons
                          name="woman"
                          size={16}
                          color={gender === 'female' ? '#FFFFFF' : colors.textMuted}
                        />
                        <Text style={[styles.ageToggleText, { color: gender === 'female' ? '#FFFFFF' : colors.text }]}>
                          Taliba (Female)
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* 2. Mobile Number */}
                  <PremiumInput
                    ref={mobileRef}
                    label="Mobile Number"
                    leftIcon="phone-portrait-outline"
                    placeholder={selectedCountry.code === '+91' ? '00000 00000' : 'Mobile number'}
                    value={mobile}
                    onChangeText={setMobile}
                    prefix={phonePrefix}
                    keyboardType="numeric"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    error={mobileError}
                    success={isValidDialDigits(mobile.replace(/\s+/g, '')) && !mobileError}
                    disabled={loading}
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => emailRef.current?.focus()}
                    testID="signup-mobile-input"
                  />

                  {/* 3. Email Address */}
                  <PremiumInput
                    ref={emailRef}
                    label="Email Address"
                    leftIcon="mail-outline"
                    placeholder="Enter your email address"
                    value={email}
                    onChangeText={setEmail}
                    error={emailError}
                    success={emailValid}
                    disabled={loading}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoComplete="email"
                    textContentType="emailAddress"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    testID="signup-email-input"
                  />

                  {/* 4. Password */}
                  <View>
                    <PremiumInput
                      ref={passwordRef}
                      label="Password"
                      leftIcon="lock-closed-outline"
                      placeholder="Create password"
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!showPass}
                      disabled={loading}
                      success={passwordValidation.isValid}
                      autoCapitalize="none"
                      autoComplete="new-password"
                      textContentType="password"
                      returnKeyType="next"
                      blurOnSubmit={false}
                      onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                      rightElement={
                        <TouchableOpacity 
                          onPress={() => setShowPass(v => !v)} 
                          style={styles.eyeBtn} 
                          accessibilityLabel={showPass ? 'Hide password' : 'Show password'}
                          accessibilityRole="button"
                          focusable={false}
                        >
                          <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
                        </TouchableOpacity>
                      }
                      testID="signup-password-input"
                    />

                    {/* Password Strength Checklist */}
                    {password.length > 0 && (
                      <View style={[styles.strengthContainer, { backgroundColor: isDarkMode ? '#132C23' : '#F7F5EF' }]}>
                        <Text style={[styles.strengthTitle, { color: colors.text }]}>Password Requirements:</Text>
                        <View style={styles.requirementRow}>
                          <Ionicons name={passwordValidation.hasMinLen ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={passwordValidation.hasMinLen ? '#10B981' : colors.textMuted} />
                          <Text style={[styles.requirementText, { color: colors.textMuted }, passwordValidation.hasMinLen && styles.requirementActive]}>✓ Minimum 8 characters</Text>
                        </View>
                        <View style={styles.requirementRow}>
                          <Ionicons name={passwordValidation.hasUpper ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={passwordValidation.hasUpper ? '#10B981' : colors.textMuted} />
                          <Text style={[styles.requirementText, { color: colors.textMuted }, passwordValidation.hasUpper && styles.requirementActive]}>✓ One uppercase</Text>
                        </View>
                        <View style={styles.requirementRow}>
                          <Ionicons name={passwordValidation.hasLower ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={passwordValidation.hasLower ? '#10B981' : colors.textMuted} />
                          <Text style={[styles.requirementText, { color: colors.textMuted }, passwordValidation.hasLower && styles.requirementActive]}>✓ One lowercase</Text>
                        </View>
                        <View style={styles.requirementRow}>
                          <Ionicons name={passwordValidation.hasNumber ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={passwordValidation.hasNumber ? '#10B981' : colors.textMuted} />
                          <Text style={[styles.requirementText, { color: colors.textMuted }, passwordValidation.hasNumber && styles.requirementActive]}>✓ One number</Text>
                        </View>
                        <View style={styles.requirementRow}>
                          <Ionicons name={passwordValidation.hasSpecial ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={passwordValidation.hasSpecial ? '#10B981' : colors.textMuted} />
                          <Text style={[styles.requirementText, { color: colors.textMuted }, passwordValidation.hasSpecial && styles.requirementActive]}>✓ One special character</Text>
                        </View>
                      </View>
                    )}
                  </View>

                  {/* 5. Confirm Password */}
                  <View>
                    <PremiumInput
                      ref={confirmPasswordRef}
                      label="Confirm Password"
                      leftIcon="lock-closed-outline"
                      placeholder="Repeat password"
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showConfirmPass}
                      disabled={loading}
                      success={confirmPassword.length > 0 && confirmPassword === password}
                      error={confirmPasswordIsError ? 'Passwords do not match' : undefined}
                      autoCapitalize="none"
                      autoComplete="new-password"
                      textContentType="password"
                      returnKeyType="done"
                      blurOnSubmit={true}
                      onSubmitEditing={handleNextStep}
                      rightElement={
                        <TouchableOpacity 
                          onPress={() => setShowConfirmPass(v => !v)} 
                          style={styles.eyeBtn} 
                          accessibilityLabel={showConfirmPass ? 'Hide confirm password' : 'Show confirm password'}
                          accessibilityRole="button"
                          focusable={false}
                        >
                          <Ionicons name={showConfirmPass ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
                        </TouchableOpacity>
                      }
                      testID="signup-confirm-password-input"
                    />
                    
                    {confirmPasswordMessage ? (
                      <Text style={[
                        styles.confirmMessageText, 
                        { color: confirmPasswordIsError ? colors.error : '#10B981' }
                      ]}>
                        {confirmPasswordMessage}
                      </Text>
                    ) : null}
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    style={[
                      styles.primaryBtn,
                      {
                        backgroundColor: step1IsValid
                          ? '#005F46'
                          : (isDarkMode ? '#1B2E26' : '#DCE6E2'),
                        borderWidth: step1IsValid ? 0 : 1.5,
                        borderColor: step1IsValid ? 'transparent' : (isDarkMode ? '#355A4B' : '#94A3B8'),
                        shadowColor: step1IsValid ? '#005F46' : 'transparent',
                        shadowOffset: { width: 0, height: 6 },
                        shadowOpacity: step1IsValid ? 0.35 : 0,
                        shadowRadius: 12,
                        elevation: step1IsValid ? 5 : 0,
                      },
                    ]}
                    onPress={() => {
                      try { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
                      handleNextStep();
                    }}
                    disabled={loading}
                    testID="signup-next-step-btn"
                    accessibilityRole="button"
                    accessibilityLabel="Continue to Age Group and Consent"
                  >
                    <View style={styles.primaryBtnInnerRow}>
                      <Text style={[styles.primaryBtnText, { color: step1IsValid ? '#FFFFFF' : (isDarkMode ? '#A7F3D0' : '#17332C') }]}>
                        Continue
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={18}
                        color={step1IsValid ? '#FFFFFF' : (isDarkMode ? '#A7F3D0' : '#17332C')}
                        style={{ marginLeft: 8 }}
                      />
                    </View>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  {/* Step 2 Header Bar with Back & Summary */}
                  <View style={styles.stepBackBar}>
                    <TouchableOpacity
                      onPress={() => {
                        setError('');
                        setStep(1);
                        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
                      }}
                      disabled={loading}
                      style={[
                        styles.backStepBtn,
                        {
                          backgroundColor: isDarkMode ? '#132C23' : '#F0ECE1',
                          borderColor: isDarkMode ? '#2E5043' : '#E7E4DA',
                        },
                      ]}
                      testID="signup-prev-step-btn"
                      accessibilityRole="button"
                      accessibilityLabel="Back to Account Details"
                    >
                      <Ionicons name="arrow-back" size={16} color={isDarkMode ? '#34D399' : '#005F46'} />
                      <Text style={[styles.backStepText, { color: isDarkMode ? '#34D399' : '#005F46' }]}>
                        Back
                      </Text>
                    </TouchableOpacity>
                    <View style={styles.stepSummaryChip}>
                      <Text style={[styles.stepSummaryText, { color: colors.textMuted }]} numberOfLines={1}>
                        {name.trim()} · {email.trim()}
                      </Text>
                    </View>
                  </View>

                  {/* 6. Student Age Category & Child Safety (Phase 45A) */}
                  {role === 'student' && (
                    <View style={styles.ageSection}>
                      <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                        Student Age Group (Google Play Child Safety)
                      </Text>
                      <View style={styles.ageToggleRow}>
                        <TouchableOpacity
                          style={[
                            styles.ageToggleBtn,
                            ageCategory === 'adult' && styles.ageToggleBtnActive,
                            { 
                              borderColor: ageCategory === 'adult' ? '#005F46' : (isDarkMode ? '#2E3D5C' : '#E7E4DA'),
                              backgroundColor: ageCategory === 'adult' ? '#005F46' : (isDarkMode ? '#132C23' : '#FFFFFF'),
                            }
                          ]}
                          onPress={() => {
                            if (ageCategory !== 'adult') {
                              try { void Haptics.selectionAsync(); } catch {}
                              setAgeCategory('adult');
                            }
                          }}
                          accessibilityRole="radio"
                          accessibilityLabel="Age category adult"
                          accessibilityState={{ selected: ageCategory === 'adult' }}
                          disabled={loading}
                          testID="signup-age-adult-btn"
                        >
                          <Ionicons
                            name="person"
                            size={15}
                            color={ageCategory === 'adult' ? '#FFFFFF' : colors.textMuted}
                          />
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.ageToggleText,
                              { color: ageCategory === 'adult' ? '#FFFFFF' : colors.text }
                            ]}
                          >
                            18+ Years (Adult)
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.ageToggleBtn,
                            ageCategory === 'minor' && styles.ageToggleBtnActive,
                            { 
                              borderColor: ageCategory === 'minor' ? '#005F46' : (isDarkMode ? '#2E3D5C' : '#E7E4DA'),
                              backgroundColor: ageCategory === 'minor' ? '#005F46' : (isDarkMode ? '#132C23' : '#FFFFFF'),
                            }
                          ]}
                          onPress={() => {
                            if (ageCategory !== 'minor') {
                              try { void Haptics.selectionAsync(); } catch {}
                              setAgeCategory('minor');
                            }
                          }}
                          accessibilityRole="radio"
                          accessibilityLabel="Age category minor"
                          accessibilityState={{ selected: ageCategory === 'minor' }}
                          disabled={loading}
                          testID="signup-age-minor-btn"
                        >
                          <Ionicons
                            name="school"
                            size={15}
                            color={ageCategory === 'minor' ? '#FFFFFF' : colors.textMuted}
                          />
                          <Text
                            numberOfLines={2}
                            style={[
                              styles.ageToggleText,
                              { color: ageCategory === 'minor' ? '#FFFFFF' : colors.text }
                            ]}
                          >
                            Under 18 (Minor / Child)
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {ageCategory === 'minor' && (
                        <View style={[styles.guardianCard, { backgroundColor: isDarkMode ? '#0E231B' : '#F0FDF4', borderColor: isDarkMode ? '#1E4D3A' : '#DCFCE7' }]}>
                          <View style={styles.guardianCardHeader}>
                            <Ionicons name="shield-checkmark" size={16} color="#059669" />
                            <Text style={styles.guardianCardTitle}>Parent / Guardian Consent Required</Text>
                          </View>
                          <Text style={[styles.guardianCardDesc, { color: colors.textMuted }]}>
                            For student safety and institutional supervision, parent or guardian contact details are required.
                          </Text>

                          <PremiumInput
                            label="Parent / Guardian Full Name"
                            leftIcon="person-circle-outline"
                            placeholder="Enter parent or guardian name"
                            value={guardianName}
                            onChangeText={setGuardianName}
                            error={guardianNameError}
                            success={guardianName.trim().length >= 3 && !guardianNameError}
                            disabled={loading}
                            autoCapitalize="words"
                            testID="signup-guardian-name-input"
                          />

                          <PremiumInput
                            label="Parent / Guardian Mobile Number"
                            leftIcon="call-outline"
                            placeholder={selectedCountry.code === '+91' ? '10-digit mobile number' : 'Mobile number'}
                            value={guardianPhone}
                            onChangeText={setGuardianPhone}
                            prefix={phonePrefix}
                            keyboardType="numeric"
                            error={guardianPhoneError}
                            success={isValidDialDigits(guardianPhone.replace(/\s+/g, '')) && !guardianPhoneError}
                            disabled={loading}
                            testID="signup-guardian-phone-input"
                          />

                          <View style={styles.consentRow}>
                            <Pressable
                              onPress={() => !loading && setGuardianConsent(v => !v)}
                              style={styles.checkboxTouch}
                              accessibilityRole="checkbox"
                              accessibilityLabel="Parental Consent Acceptance"
                              accessibilityState={{ checked: guardianConsent }}
                              disabled={loading}
                              testID="signup-guardian-consent-checkbox"
                            >
                              <Ionicons
                                name={guardianConsent ? 'checkbox' : 'square-outline'}
                                size={22}
                                color={guardianConsent ? (isDarkMode ? '#10B981' : '#0F7660') : colors.textMuted}
                              />
                            </Pressable>
                            <Text style={[styles.consentLabel, { color: colors.textMain }]}>
                              I am the parent/guardian or have parental consent for this student to enroll at {searchParams.orgName || getOrgDisplayBranding(activeOrg, searchParams.orgId || activeOrgId).name}.
                            </Text>
                          </View>
                        </View>
                      )}
                    </View>
                  )}

                  {/* Optional Teacher Code for Faculty Onboarding */}
                  <View style={styles.ageSection}>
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
                      testID="signup-teacher-code-toggle"
                      accessibilityRole="button"
                      accessibilityLabel="Toggle joining as teacher with access code"
                      accessibilityState={{ selected: joiningAsTeacher, disabled: loading }}
                    >
                      <Ionicons name="key-outline" size={16} color="#D97706" />
                      <Text style={[styles.teacherToggleText, { color: isDarkMode ? '#FCD34D' : '#92400E' }]}>
                        {joiningAsTeacher ? 'Hide Teacher Code' : 'Joining as a Teacher? Enter Access Code'}
                      </Text>
                      <Ionicons name={joiningAsTeacher ? 'chevron-up' : 'chevron-down'} size={16} color="#D97706" />
                    </TouchableOpacity>
                    {joiningAsTeacher && (
                      <View style={{ marginTop: 8 }}>
                        <PremiumInput
                          label="Teacher Access Code (Optional)"
                          leftIcon="ribbon-outline"
                          placeholder="e.g. TCH-0001 (applied after email verify)"
                          value={teacherCode}
                          onChangeText={setTeacherCode}
                          autoCapitalize="characters"
                          disabled={loading}
                          testID="signup-teacher-code-input"
                        />
                      </View>
                    )}
                  </View>

                  {/* Required Consent checkbox */}
                  <View style={styles.consentRow}>
                    <Pressable
                      onPress={() => !loading && setTermsAccepted(v => !v)}
                      style={styles.checkboxTouch}
                      accessibilityRole="checkbox"
                      accessibilityLabel="Accept Terms and Conditions and Privacy Policy"
                      accessibilityState={{ checked: termsAccepted }}
                      disabled={loading}
                      testID="signup-terms-checkbox"
                    >
                      <Ionicons 
                        name={termsAccepted ? 'checkbox' : 'square-outline'} 
                        size={22} 
                        color={termsAccepted ? (isDarkMode ? '#10B981' : '#0F7660') : colors.textMuted} 
                      />
                    </Pressable>
                    <Text style={[styles.consentLabel, { color: colors.textMain }]}>
                      I agree to the{' '}
                      <Text style={styles.hyperlink} onPress={() => router.push('/terms')}>
                        Terms & Conditions
                      </Text>{' '}
                      and{' '}
                      <Text style={styles.hyperlink} onPress={() => router.push('/privacy')}>
                        Privacy Policy
                      </Text>.
                    </Text>
                  </View>

                  {/* 8B. WhatsApp Communication Consent (Optional / Transparent) */}
                  <View style={[styles.consentRow, { marginTop: 10 }]}>
                    <Pressable
                      onPress={() => !loading && setWhatsappConsent(v => !v)}
                      style={styles.checkboxTouch}
                      accessibilityRole="checkbox"
                      accessibilityLabel="I agree to receive important admission and Madrasa updates on WhatsApp"
                      accessibilityState={{ checked: whatsappConsent }}
                      disabled={loading}
                      testID="signup-whatsapp-consent-checkbox"
                    >
                      <Ionicons 
                        name={whatsappConsent ? 'checkbox' : 'square-outline'} 
                        size={22} 
                        color={whatsappConsent ? (isDarkMode ? '#10B981' : '#0F7660') : colors.textMuted} 
                      />
                    </Pressable>
                    <Text style={[styles.consentLabel, { color: colors.textMain }]}>
                      {isDefaultOrg && !searchParams.orgId
                        ? 'I agree to receive admission & Madrasa updates on WhatsApp (+91 63669 19122).'
                        : `I agree to receive admission & Madrasa updates from ${searchParams.orgName || getOrgDisplayBranding(activeOrg, searchParams.orgId || activeOrgId).name} on WhatsApp.`}
                    </Text>
                  </View>

                  {/* Submit Button & Creating Account Loader overlay details */}
                  <TouchableOpacity 
                    activeOpacity={0.85}
                    style={[
                      styles.primaryBtn, 
                      { 
                        backgroundColor: formIsValid 
                          ? '#005F46' 
                          : (isDarkMode ? '#1B2E26' : '#DCE6E2'),
                        borderWidth: formIsValid ? 0 : 1.5,
                        borderColor: formIsValid ? 'transparent' : (isDarkMode ? '#355A4B' : '#94A3B8'),
                        shadowColor: formIsValid ? '#005F46' : 'transparent',
                        shadowOffset: { width: 0, height: 6 },
                        shadowOpacity: formIsValid ? 0.35 : 0,
                        shadowRadius: 12,
                        elevation: formIsValid ? 5 : 0,
                      },
                    ]} 
                    onPress={() => {
                      try { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch {}
                      handleSignup();
                    }} 
                    disabled={loading} 
                    testID="signup-submit-btn"
                    accessibilityLabel="Create Account button"
                  >
                    {loading ? (
                      <View style={styles.loaderContainer}>
                        <ActivityIndicator color="#FFFFFF" size="small" />
                        <Text style={styles.loaderText}>Creating your account...</Text>
                      </View>
                    ) : (
                      <View style={styles.primaryBtnInnerRow}>
                        <Text style={[styles.primaryBtnText, { color: formIsValid ? '#FFFFFF' : (isDarkMode ? '#A7F3D0' : '#17332C') }]}>Create Account</Text>
                        <Ionicons name="arrow-forward" size={18} color={formIsValid ? '#FFFFFF' : (isDarkMode ? '#A7F3D0' : '#17332C')} style={{ marginLeft: 8 }} />
                      </View>
                    )}
                  </TouchableOpacity>

                  {loading && (
                    <Text style={[styles.loaderSubtext, { color: colors.textMuted }]}>
                      Please wait...
                    </Text>
                  )}
                </>
              )}

            </View>
          </FadeInView>

          {/* Secondary Footer */}
          <View style={styles.footerRow}>
            <Text style={[styles.footerText, { color: colors.textMuted }]}>Already have an account? </Text>
            <TouchableOpacity 
              style={styles.inlineLinkTouch}
              onPress={() => router.replace('/auth/login')} 
              testID="goto-login-btn"
              accessibilityRole="button"
              accessibilityLabel="Sign In to existing account"
            >
              <Text style={[styles.footerLink, { color: isDarkMode ? '#10B981' : '#005F46' }]}>Sign In</Text>
            </TouchableOpacity>
          </View>

          {/* Institutional Customer Onboarding Link */}
          <View style={[styles.footerRow, { marginTop: 0, marginBottom: 4 }]}>
            <Text style={[styles.footerText, { color: colors.textMuted, fontSize: 13 }]}>Setting up for your Madrasa? </Text>
            <TouchableOpacity
              style={styles.inlineLinkTouch}
              onPress={() => router.push('/register-madrasa')}
              testID="start-madrasa-btn"
              accessibilityRole="button"
              accessibilityLabel="Register Madrasa"
            >
              <Text style={[styles.footerLink, { color: isDarkMode ? '#34D399' : '#005F46', fontWeight: '700', fontSize: 13 }]}>Register Madrasa</Text>
            </TouchableOpacity>
          </View>
          
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Need Help? Contact WhatsApp Support"
            style={[
              styles.helpBtn, 
              { 
                backgroundColor: isDarkMode ? '#132C23' : '#F0FDF4',
                borderColor: isDarkMode ? '#1E4D3A' : '#BBF7D0',
                borderWidth: 1,
              }
            ]}
            onPress={async () => {
              try { void Haptics.selectionAsync(); } catch {}
              const orgName = searchParams.orgName || getOrgDisplayBranding(activeOrg, searchParams.orgId || activeOrgId).name;
              const text = `Salam. I need assistance with registration for ${orgName} on Suffah.`;
              const helpline = resolveOrgHelpline(activeOrg, text);
              if (!helpline.webUrl) {
                Alert.alert(
                  'Madrasa Support',
                  helpline.email
                    ? `Please contact ${helpline.orgName} directly at ${helpline.email}.`
                    : `Your madrasa (${helpline.orgName}) has not added a WhatsApp support number yet. Please contact your madrasa administrator.`
                );
                return;
              }
              try {
                if (Platform.OS === 'android') {
                  await Linking.openURL(helpline.webUrl);
                } else {
                  const canOpen = await Linking.canOpenURL(helpline.directUrl);
                  if (canOpen) {
                    await Linking.openURL(helpline.directUrl);
                  } else {
                    await Linking.openURL(helpline.webUrl);
                  }
                }
              } catch {
                Alert.alert('WhatsApp Unavailable', 'Could not open WhatsApp. Please contact us directly.');
              }
            }}
          >
            <View style={styles.helpBtnInner}>
              <Ionicons name="logo-whatsapp" size={17} color="#25D366" style={{ marginRight: 8 }} />
              <Text style={[styles.helpBtnText, { color: isDarkMode ? '#34D399' : '#15803D' }]}>
                Need Help? WhatsApp Support
              </Text>
            </View>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Success Flow Verification Modal Redesign */}
      <Modal transparent visible={showSignupVerificationPrompt} animationType="fade" onRequestClose={handleContinueToVerification}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: isDarkMode ? '#102820' : '#FFFFFF', borderColor: colors.border }]} testID="signup-verification-modal">
            <View style={[styles.modalIconCircle, { backgroundColor: isDarkMode ? '#213B31' : '#E6F7EE' }]}>
              <Ionicons name="checkmark-circle-outline" size={32} color="#10B981" />
            </View>
            <Text style={[styles.modalTitle, { color: colors.text }]}>✅ Account Created Successfully</Text>
            <Text style={[styles.modalMessage, { color: colors.textMuted }]}>
              Your account has been created successfully.
            </Text>
            
            <View style={[styles.modalBulletBox, { backgroundColor: isDarkMode ? '#132C23' : '#F7F5EF', borderColor: colors.border }]}>
              <Text style={[styles.modalBulletText, { color: colors.text }]}>• Please verify your email using the link sent to your inbox.</Text>
              <Text style={[styles.modalBulletText, { color: colors.text }]}>• Once verified, your Madrasa account activates automatically.</Text>
            </View>

            <ScalePressable style={[styles.modalButton, { backgroundColor: isDarkMode ? '#10B981' : '#0F7660' }]} onPress={handleContinueToVerification} testID="signup-verification-continue-btn" accessibilityRole="button" accessibilityLabel="Continue to email verification">
              <Text style={styles.modalButtonText}>Continue</Text>
            </ScalePressable>
          </View>
        </View>
      </Modal>

      {/* Country Code Picker Modal */}
      <Modal
        transparent
        visible={countryModalVisible}
        animationType="fade"
        onRequestClose={() => setCountryModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: isDarkMode ? '#102820' : '#FFFFFF', borderColor: colors.border, maxHeight: '75%' }]}>
            <Text style={[styles.modalTitle, { color: colors.text, marginBottom: 8 }]}>Select Country Dial Code</Text>
            <ScrollView style={{ width: '100%' }}>
              {COUNTRY_DIAL_CODES.map((c) => {
                const selected = c.code === selectedCountry.code && c.label === selectedCountry.label;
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
                    accessibilityLabel={`Select country ${c.label}`}
                    accessibilityState={{ selected }}
                  >
                    <Text style={{ fontSize: 18 }}>{c.flag}</Text>
                    <Text style={[styles.countryOptionLabel, { color: colors.text }]}>{c.label}</Text>
                    {selected && <Ionicons name="checkmark-circle" size={18} color="#10B981" />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              style={[styles.modalButton, { backgroundColor: '#71817B', marginTop: 10 }]}
              onPress={() => setCountryModalVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Close country picker"
            >
              <Text style={styles.modalButtonText}>Close</Text>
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
    justifyContent: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 32,
  },
  headerSection: { 
    alignItems: 'center', 
    marginBottom: 12, 
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  emblemAura: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212,175,55,0.08)',
    shadowColor: '#D4AF37',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 3,
    marginBottom: 6,
  },
  logoContainer: {
    width: 54,
    height: 54,
    borderRadius: 27,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: 'rgba(212,175,55,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  bismillahHeader: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#005F46',
    letterSpacing: 0.4,
    textAlign: 'center',
    marginBottom: 2,
  },
  title: { 
    fontSize: 22, 
    fontWeight: '800', 
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  institutionArabic: {
    fontSize: 14,
    fontWeight: '700',
    color: '#005F46',
    textAlign: 'center',
    marginBottom: 2,
  },
  subtitle: { 
    fontSize: 12.5,
    textAlign: 'center', 
    lineHeight: 17,
    paddingHorizontal: 16,
  },
  campusSelectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  campusIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  campusInfo: {
    flex: 1,
  },
  campusLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  campusName: {
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 1,
  },
  campusChangePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F9F5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C2E5D9',
  },
  campusChangeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  formCard: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    shadowColor: '#005F46',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 4,
    gap: 18,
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
  errorText: { 
    ...TYPOGRAPHY.body, 
    flex: 1, 
    fontWeight: '600' 
  },
  
  // Premium Inputs styles
  inputContainer: { 
    gap: 6,
    width: '100%',
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
    paddingLeft: 4,
  },
  inputRow: {
    height: 54,
    borderRadius: 14,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  inputRowFocused: {
    // Only border color is updated on focus to prevent Android native elevation focus jump
  },
  inputRowDisabled: {
    opacity: 0.65,
  },
  leftIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 0,
  },
  inputErrorText: {
    fontSize: 12,
    fontWeight: '600',
    paddingLeft: 4,
    marginTop: 2,
  },
  confirmMessageText: {
    fontSize: 12,
    fontWeight: '600',
    paddingLeft: 4,
    marginTop: 4,
  },
  helperText: {
    fontSize: 12,
    fontWeight: '500',
    paddingLeft: 4,
    marginTop: -14,
  },

  // Country prefix selector
  prefixContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countrySelector: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8,
    gap: 6,
  },
  flagText: {
    fontSize: 18,
  },
  codeText: {
    fontSize: 15,
    fontWeight: '700',
  },
  dividerLine: {
    width: 1,
    height: 20,
    marginLeft: 6,
  },

  // Show/Hide Password Eye Button
  eyeBtn: {
    height: '100%',
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 8,
  },

  // Password Requirements checklists
  strengthContainer: {
    padding: 12,
    borderRadius: 12,
    marginTop: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  strengthTitle: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  requirementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  requirementText: {
    fontSize: 12,
    fontWeight: '500',
  },
  requirementActive: {
    color: '#10B981',
    fontWeight: '600',
  },

  // Consent checkbox
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    width: '100%',
    paddingHorizontal: 4,
  },
  checkboxTouch: {
    paddingVertical: 2,
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -8,
  },
  consentLabel: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  hyperlink: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },

  // Submit button
  primaryBtn: {
    borderRadius: 14,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    marginTop: 8,
  },
  primaryBtnInnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  loaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loaderText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  loaderSubtext: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    marginTop: -8,
  },

  // Footer & Help
  footerRow: { 
    flexDirection: 'row', 
    justifyContent: 'center', 
    marginTop: 10,
    alignItems: 'center',
  },
  inlineLinkTouch: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  footerText: { 
    ...TYPOGRAPHY.body,
    fontSize: 14,
  },
  footerLink: { 
    ...TYPOGRAPHY.label, 
    fontWeight: '800',
    fontSize: 14,
  },
  helpBtn: { 
    alignSelf: 'center', 
    marginTop: 10, 
    paddingHorizontal: 18, 
    paddingVertical: 10, 
    borderRadius: 20, 
    minHeight: 48,
    justifyContent: 'center',
    shadowColor: '#25D366',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 2,
  },
  helpBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpBtnText: { 
    fontSize: 13, 
    fontWeight: '700',
  },

  // Success Modal
  modalBackdrop: { 
    flex: 1, 
    backgroundColor: 'rgba(0, 0, 0, 0.45)', 
    alignItems: 'center', 
    justifyContent: 'center', 
    padding: 20,
  },
  modalCard: { 
    width: '100%', 
    maxWidth: 420, 
    borderRadius: 24, 
    padding: 24, 
    alignItems: 'center', 
    gap: 16, 
    borderWidth: 1, 
  },
  modalIconCircle: { 
    width: 64, 
    height: 64, 
    borderRadius: 32, 
    alignItems: 'center', 
    justifyContent: 'center',
    marginBottom: 8,
  },
  modalTitle: { 
    ...TYPOGRAPHY.heading, 
    fontSize: 22,
    textAlign: 'center', 
    fontWeight: '800',
  },
  modalMessage: { 
    ...TYPOGRAPHY.body, 
    textAlign: 'center', 
    lineHeight: 20,
  },
  modalBulletBox: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    gap: 8,
    marginVertical: 4,
  },
  modalBulletText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  modalButton: { 
    borderRadius: 12, 
    minHeight: 52, 
    width: '100%', 
    alignItems: 'center', 
    justifyContent: 'center', 
    marginTop: 8,
  },
  modalButtonText: { 
    color: '#FFFFFF', 
    fontSize: 16, 
    fontWeight: '700',
  },

  // Stepper & Age Styles
  stepHeader: {
    gap: 6,
    marginBottom: 2,
  },
  stepTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  stepSubtitleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  stepTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  stepFill: {
    height: '100%',
    borderRadius: 2,
  },
  stepBackBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backStepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
  },
  backStepText: {
    fontSize: 13,
    fontWeight: '700',
  },
  stepSummaryChip: {
    flex: 1,
    alignItems: 'flex-end',
  },
  stepSummaryText: {
    fontSize: 12,
    fontWeight: '600',
  },

  // Phase 45A Age & Guardian Consent Styles
  ageSection: {
    gap: 8,
    marginVertical: 4,
  },
  ageToggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ageToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1.2,
  },
  ageToggleBtnActive: {
    borderColor: '#005F46',
  },
  ageToggleText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'center',
    lineHeight: 16,
  },
  guardianCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
    marginTop: 6,
  },
  guardianCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  guardianCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#059669',
  },
  guardianCardDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 4,
  },
  teacherTogglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  teacherToggleText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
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
  countryOptionLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
});
