import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { functions, db, storage } from '@/lib/firebase';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import { ScreenRefreshControl } from '@/components/ui';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID, getOrganizationMetadata } from '@/lib/tenantContext';
import { CustomerSupportModal } from '@/components/CustomerSupportModal';
import { goBackOrReplace } from '@/lib/navigation';
import { useToast } from '@/components/ui/ToastProvider';

export default function OrganizationSettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();
  const { colors, isDark } = useTheme();
  const { profile, user, customClaims } = useAuth();
  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });
  const isAdmin = isSuperAdmin || profile?.role === 'admin';
  const { activeOrgId, activeOrg, loading: orgLoading } = useActiveOrganization();

  const [name, setName] = useState('');
  const [nameArabic, setNameArabic] = useState('');
  const [tagline, setTagline] = useState('');
  const [aboutMadrasa, setAboutMadrasa] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [country, setCountry] = useState('India');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [primaryColor, setPrimaryColor] = useState('#075B49');
  const [secondaryColor, setSecondaryColor] = useState('#C6A15B');
  const [upiId, setUpiId] = useState('');
  const [upiName, setUpiName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [feeInstructions, setFeeInstructions] = useState('');
  const [standardFee, setStandardFee] = useState('');
  const [donationContent, setDonationContent] = useState('');
  const [website, setWebsite] = useState('');
  const [whatsappChannel, setWhatsappChannel] = useState('');
  const [whatsappContact, setWhatsappContact] = useState('');
  const [instagram, setInstagram] = useState('');
  const [youtubeLink, setYoutubeLink] = useState('');
  const [telegramLink, setTelegramLink] = useState('');
  const [autoApproveVerified, setAutoApproveVerified] = useState(true);
  const [razorpayEnabled, setRazorpayEnabled] = useState(true);
  const [directUpiEnabled, setDirectUpiEnabled] = useState(true);
  const [minAttendancePercent, setMinAttendancePercent] = useState('75');
  const [passingScorePercent, setPassingScorePercent] = useState('40');
  const [feeDueDay, setFeeDueDay] = useState('5');

  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [supportModalVisible, setSupportModalVisible] = useState(false);

  useEffect(() => {
    if (activeOrg) {
      setName(activeOrg.name || '');
      setNameArabic(activeOrg.name_arabic || '');
      setTagline(activeOrg.tagline || '');
      setAboutMadrasa(activeOrg.about_madrasa || '');
      setLogoUrl(activeOrg.logo_url || '');
      setPhone(activeOrg.phone || '');
      setEmail(activeOrg.email || '');
      setAddress(activeOrg.address || '');
      setCity(activeOrg.city || '');
      setStateName(activeOrg.state || '');
      setCountry(activeOrg.country || 'India');
      setTimezone(activeOrg.timezone || 'Asia/Kolkata');
      setPrimaryColor(activeOrg.primary_color || '#075B49');
      setSecondaryColor(activeOrg.secondary_color || '#C6A15B');
      setUpiId(activeOrg.upi_id || '');
      setUpiName(activeOrg.upi_name || '');
      setBankName(activeOrg.bank_name || '');
      setAccountNumber(activeOrg.account_number || '');
      setIfscCode(activeOrg.ifsc_code || '');
      setAccountHolder(activeOrg.account_holder || '');
      setFeeInstructions(activeOrg.fee_instructions || '');
      const initialFee = activeOrg.standard_fee ?? activeOrg.monthly_fee;
      setStandardFee(typeof initialFee === 'number' && Number.isFinite(initialFee) ? String(initialFee) : '');
      setDonationContent(activeOrg.donation_content || '');
      setWebsite(activeOrg.website || '');
      setWhatsappChannel(activeOrg.whatsapp_channel || '');
      setWhatsappContact(activeOrg.whatsapp_contact || '');
      setInstagram(activeOrg.instagram || '');
      setYoutubeLink(activeOrg.youtube_link || '');
      setTelegramLink(activeOrg.telegram_link || '');
      setAutoApproveVerified(activeOrg.auto_approve_verified_students !== false);
      setRazorpayEnabled(activeOrg.razorpay_enabled !== false);
      setDirectUpiEnabled(activeOrg.direct_upi_enabled !== false);
      setMinAttendancePercent(String(activeOrg.min_attendance_percent ?? 75));
      setPassingScorePercent(String(activeOrg.passing_score_percent ?? 40));
      setFeeDueDay(String(activeOrg.fee_due_day ?? 5));
    }
  }, [activeOrg]);

  const populateFromOrg = (org: any) => {
    setName(org.name || '');
    setNameArabic(org.name_arabic || '');
    setTagline(org.tagline || '');
    setAboutMadrasa(org.about_madrasa || '');
    setLogoUrl(org.logo_url || '');
    setPhone(org.phone || '');
    setEmail(org.email || '');
    setAddress(org.address || '');
    setCity(org.city || '');
    setStateName(org.state || '');
    setCountry(org.country || 'India');
    setTimezone(org.timezone || 'Asia/Kolkata');
    setPrimaryColor(org.primary_color || '#075B49');
    setSecondaryColor(org.secondary_color || '#C6A15B');
    setUpiId(org.upi_id || '');
    setUpiName(org.upi_name || '');
    setBankName(org.bank_name || '');
    setAccountNumber(org.account_number || '');
    setIfscCode(org.ifsc_code || '');
    setAccountHolder(org.account_holder || '');
    setFeeInstructions(org.fee_instructions || '');
    const initialFee = org.standard_fee ?? org.monthly_fee;
    setStandardFee(typeof initialFee === 'number' && Number.isFinite(initialFee) ? String(initialFee) : '');
    setDonationContent(org.donation_content || '');
    setWebsite(org.website || '');
    setWhatsappChannel(org.whatsapp_channel || '');
    setWhatsappContact(org.whatsapp_contact || '');
    setInstagram(org.instagram || '');
    setYoutubeLink(org.youtube_link || '');
    setTelegramLink(org.telegram_link || '');
    setAutoApproveVerified(org.auto_approve_verified_students !== false);
    setRazorpayEnabled(org.razorpay_enabled !== false);
    setDirectUpiEnabled(org.direct_upi_enabled !== false);
    setMinAttendancePercent(String(org.min_attendance_percent ?? 75));
    setPassingScorePercent(String(org.passing_score_percent ?? 40));
    setFeeDueDay(String(org.fee_due_day ?? 5));
  };

  const hasUnsavedChanges = Boolean(
    activeOrg && (
      name !== (activeOrg.name || '') ||
      nameArabic !== (activeOrg.name_arabic || '') ||
      tagline !== (activeOrg.tagline || '') ||
      aboutMadrasa !== (activeOrg.about_madrasa || '') ||
      logoUrl !== (activeOrg.logo_url || '') ||
      phone !== (activeOrg.phone || '') ||
      email !== (activeOrg.email || '') ||
      address !== (activeOrg.address || '') ||
      city !== (activeOrg.city || '') ||
      stateName !== (activeOrg.state || '') ||
      country !== (activeOrg.country || 'India') ||
      timezone !== (activeOrg.timezone || 'Asia/Kolkata') ||
      primaryColor !== (activeOrg.primary_color || '#075B49') ||
      secondaryColor !== (activeOrg.secondary_color || '#C6A15B') ||
      upiId !== (activeOrg.upi_id || '') ||
      upiName !== (activeOrg.upi_name || '') ||
      bankName !== (activeOrg.bank_name || '') ||
      accountNumber !== (activeOrg.account_number || '') ||
      ifscCode !== (activeOrg.ifsc_code || '') ||
      accountHolder !== (activeOrg.account_holder || '') ||
      feeInstructions !== (activeOrg.fee_instructions || '') ||
      standardFee !== (
        typeof (activeOrg.standard_fee ?? activeOrg.monthly_fee) === 'number' &&
        Number.isFinite(activeOrg.standard_fee ?? activeOrg.monthly_fee)
          ? String(activeOrg.standard_fee ?? activeOrg.monthly_fee)
          : ''
      ) ||
      donationContent !== (activeOrg.donation_content || '') ||
      website !== (activeOrg.website || '') ||
      whatsappChannel !== (activeOrg.whatsapp_channel || '') ||
      whatsappContact !== (activeOrg.whatsapp_contact || '') ||
      instagram !== (activeOrg.instagram || '') ||
      youtubeLink !== (activeOrg.youtube_link || '') ||
      telegramLink !== (activeOrg.telegram_link || '') ||
      autoApproveVerified !== (activeOrg.auto_approve_verified_students !== false) ||
      razorpayEnabled !== (activeOrg.razorpay_enabled !== false) ||
      directUpiEnabled !== (activeOrg.direct_upi_enabled !== false) ||
      minAttendancePercent !== String(activeOrg.min_attendance_percent ?? 75) ||
      passingScorePercent !== String(activeOrg.passing_score_percent ?? 40) ||
      feeDueDay !== String(activeOrg.fee_due_day ?? 5)
    )
  );

  const handleUploadLogo = async () => {
    if (uploadingLogo) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Needed', 'Please allow photo library access to upload your madrasa logo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;

      const asset = result.assets[0];
      if (typeof asset.fileSize === 'number' && asset.fileSize > 5 * 1024 * 1024) {
        Alert.alert('Image Too Large', 'Please choose a logo image under 5 MB.');
        return;
      }

      setUploadingLogo(true);
      const targetOrgId = activeOrgId || DEFAULT_ORGANIZATION_ID;
      const extMatch = (asset.mimeType || '').includes('png') ? 'png' : 'jpg';
      const contentType = extMatch === 'png' ? 'image/png' : 'image/jpeg';
      const path = `organizations/${targetOrgId}/logo_${Date.now()}.${extMatch}`;
      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const sRef = storageRef(storage, path);
      await uploadBytes(sRef, blob, { contentType });
      const url = await getDownloadURL(sRef);
      setLogoUrl(url);
      showToast({ type: 'success', message: 'Logo uploaded. Tap Save Settings to publish.' });
    } catch (err: any) {
      Alert.alert('Upload Failed', err?.message || 'Could not upload logo image. You can also paste a public image URL.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRefreshSettings = useCallback(async () => {
    if (hasUnsavedChanges) {
      return new Promise<void>((resolve) => {
        Alert.alert(
          'Unsaved Edits',
          'You have unsaved changes in your settings. Discard and reload latest server settings?',
          [
            { text: 'Keep Edits', style: 'cancel', onPress: () => resolve() },
            {
              text: 'Discard & Reload',
              style: 'destructive',
              onPress: async () => {
                const fresh = await getOrganizationMetadata(activeOrgId || DEFAULT_ORGANIZATION_ID);
                if (fresh) populateFromOrg(fresh);
                resolve();
              },
            },
          ]
        );
      });
    }

    try {
      const fresh = await getOrganizationMetadata(activeOrgId || DEFAULT_ORGANIZATION_ID);
      if (fresh) populateFromOrg(fresh);
    } catch (err) {
      console.warn('[OrgSettings] pull to refresh failed:', err);
      throw err;
    }
  }, [
    activeOrgId, hasUnsavedChanges, activeOrg,
    name, nameArabic, tagline, aboutMadrasa, logoUrl, phone, email, address, city, stateName, country, timezone,
    primaryColor, secondaryColor, upiId, upiName, bankName, accountNumber, ifscCode, accountHolder,
    feeInstructions, standardFee, donationContent, website, whatsappChannel, whatsappContact,
    instagram, youtubeLink, telegramLink,
    autoApproveVerified, razorpayEnabled, directUpiEnabled, minAttendancePercent, passingScorePercent, feeDueDay,
  ]);

  const { refreshing, onRefresh } = usePullToRefresh(handleRefreshSettings);

  const handleSaveSettings = async () => {
    if (!name.trim()) {
      Alert.alert('Required', 'Madrasa name cannot be empty.');
      return;
    }

    const orgData = {
      name: name.trim(),
      name_arabic: nameArabic.trim(),
      tagline: tagline.trim(),
      about_madrasa: aboutMadrasa.trim(),
      logo_url: logoUrl.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      city: city.trim(),
      state: stateName.trim(),
      country: country.trim(),
      timezone: timezone.trim(),
      primary_color: primaryColor.trim(),
      secondary_color: secondaryColor.trim(),
      upi_id: upiId.trim(),
      upi_name: upiName.trim() || name.trim(),
      bank_name: bankName.trim(),
      account_number: accountNumber.trim(),
      ifsc_code: ifscCode.trim().toUpperCase(),
      account_holder: accountHolder.trim(),
      fee_instructions: feeInstructions.trim(),
      ...(standardFee.trim() !== '' && Number.isFinite(Number(standardFee.trim())) && Number(standardFee.trim()) >= 0
        ? {
            standard_fee: Math.round(Number(standardFee.trim())),
            monthly_fee: Math.round(Number(standardFee.trim())),
          }
        : {}),
      donation_content: donationContent.trim(),
      website: website.trim(),
      whatsapp_channel: whatsappChannel.trim(),
      whatsapp_contact: whatsappContact.trim(),
      instagram: instagram.trim(),
      youtube_link: youtubeLink.trim(),
      telegram_link: telegramLink.trim(),
      auto_approve_verified_students: autoApproveVerified,
      razorpay_enabled: razorpayEnabled,
      direct_upi_enabled: directUpiEnabled,
      min_attendance_percent: Math.min(100, Math.max(0, Math.round(Number(minAttendancePercent) || 0))),
      passing_score_percent: Math.min(100, Math.max(0, Math.round(Number(passingScorePercent) || 0))),
      fee_due_day: Math.min(28, Math.max(1, Math.round(Number(feeDueDay) || 5))),
      fee_configured: Boolean(
        upiId.trim() ||
        (standardFee.trim() !== '' && Number.isFinite(Number(standardFee.trim())) && Number(standardFee.trim()) >= 0)
      ),
      updated_at: serverTimestamp(),
    };

    if (standardFee.trim() !== '') {
      const parsedFee = Number(standardFee.trim());
      if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 1000000) {
        Alert.alert('Invalid Fee', 'Standard monthly fee must be a valid number between 0 and 10,00,000.');
        return;
      }
    }

    try {
      setSaving(true);
      const targetOrgId = activeOrgId || DEFAULT_ORGANIZATION_ID;
      try {
        const updateCall = httpsCallable(functions, 'updateOrganizationSettings');
        await updateCall({
          organization_id: targetOrgId,
          ...orgData,
        });
      } catch (fnErr) {
        if (!isSuperAdmin) {
          throw fnErr;
        }
        console.warn('[OrganizationSettings] Cloud Function failed for super_admin, updating Firestore directly:', fnErr);
        await setDoc(doc(db, 'organizations', targetOrgId), { ...orgData, updated_at: serverTimestamp() }, { merge: true });
      }

      showToast({ type: 'success', message: 'Madrasa settings saved.' });
    } catch (err: any) {
      console.error('[OrganizationSettings] Save failed:', err);
      Alert.alert('Save Failed', err?.message || 'Could not update settings. Please check your network.');
    } finally {
      setSaving(false);
    }
  };

  const isSuspended = activeOrg?.status === 'suspended';
  const isTrial = activeOrg?.status === 'trial';
  const paymentStatus = activeOrg?.payment_status || (activeOrgId === DEFAULT_ORGANIZATION_ID ? 'received' : 'pending');

  if (!isAdmin && profile) {
    return (
      <View style={[styles.container, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: SPACING.xl, backgroundColor: colors.background }]}>
        <Ionicons name="lock-closed-outline" size={48} color={COLORS.error} />
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, marginTop: SPACING.md }}>Unauthorized Access</Text>
        <Text style={{ fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: SPACING.xs }}>
          You do not have permission to configure organization settings.
        </Text>
        <TouchableOpacity
          style={{ marginTop: SPACING.lg, paddingVertical: 10, paddingHorizontal: 20, backgroundColor: COLORS.primary, borderRadius: RADIUS.md }}
          onPress={() => router.replace('/(tabs)')}
          accessibilityRole="button"
          accessibilityLabel="Go to home screen"
        >
          <Text style={{ color: '#FFF', fontWeight: '600' }}>Go Home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const themedInputStyle = [
    styles.textInput,
    {
      backgroundColor: isDark ? '#132C23' : '#F7F5EF',
      borderColor: isDark ? '#2E5043' : '#E7E4DA',
      color: colors.text,
    },
  ];
  const themedLabelStyle = [styles.fieldLabel, { color: colors.text }];
  const themedSectionTitleStyle = [styles.sectionTitle, isDark && { color: '#34D399' }];

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8, backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => goBackOrReplace(router, '/(tabs)/about')} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Madrasa Profile & Settings</Text>
        <TouchableOpacity style={styles.supportHeaderBtn} onPress={() => setSupportModalVisible(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Open onboarding support">
          <Ionicons name="headset-outline" size={20} color={isDark ? '#34D399' : COLORS.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="always"
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Status Card */}
        <View style={[styles.statusCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.statusHeader}>
            <View>
              <Text style={[styles.statusOrgName, { color: colors.text }]}>{activeOrg?.name || 'Madrasa Workspace'}</Text>
              <Text style={[styles.statusOrgSlug, { color: colors.textMuted }]}>ID: {activeOrgId || DEFAULT_ORGANIZATION_ID}</Text>
            </View>
            <View style={[
              styles.statusChip,
              isSuspended ? styles.statusSuspended : isTrial ? styles.statusTrial : styles.statusActive
            ]}>
              <Text style={styles.statusChipText}>
                {(activeOrg?.status || 'ACTIVE').toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={[styles.quotasGrid, { backgroundColor: isDark ? '#132C23' : '#F7F5EF' }]}>
            <View style={styles.quotaItem}>
              <Text style={[styles.quotaLabel, { color: colors.textMuted }]}>Plan</Text>
              <Text style={[styles.quotaValue, { color: colors.text }]}>{(activeOrg?.plan_id || 'FULL').toUpperCase()}</Text>
            </View>
            <View style={styles.quotaItem}>
              <Text style={[styles.quotaLabel, { color: colors.textMuted }]}>Student Capacity</Text>
              <Text style={[styles.quotaValue, { color: colors.text }]}>{activeOrg?.student_limit || 10000} Max</Text>
            </View>
            <View style={styles.quotaItem}>
              <Text style={[styles.quotaLabel, { color: colors.textMuted }]}>Payment Status</Text>
              <Text style={[styles.quotaValue, { color: paymentStatus === 'received' ? '#10B981' : '#F59E0B' }]}>
                {paymentStatus.toUpperCase()}
              </Text>
            </View>
          </View>

          {paymentStatus === 'pending' && (
            <View style={[styles.paymentNoticeBox, isDark && { backgroundColor: '#3B2808', borderColor: '#92400E' }]}>
              <Ionicons name="information-circle-outline" size={18} color={isDark ? '#FCD34D' : '#B45309'} />
              <Text style={[styles.paymentNoticeText, isDark && { color: '#FDE68A' }]}>
                Your madrasa is in trial mode. Upon payment confirmation, your account will be activated with full student capacity.
              </Text>
            </View>
          )}
        </View>

        {/* Form Fields */}
        <View style={[styles.formCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={themedSectionTitleStyle}>Institutional Identity</Text>

          <Text style={themedLabelStyle}>Madrasa Name *</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={name}
            onChangeText={setName}
            placeholder="Official Name of Madrasa"
          />

          <Text style={themedLabelStyle}>Arabic Calligraphy Title (For Sanad & Receipts)</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={nameArabic}
            onChangeText={setNameArabic}
            placeholder="e.g. جامعة نور القرآن"
          />

          <Text style={themedLabelStyle}>Motto / Tagline</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={tagline}
            onChangeText={setTagline}
            placeholder="e.g. Nurturing Ilm, Haya & Tarbiyah"
          />

          <Text style={themedLabelStyle}>Madrasa Logo (Upload or URL)</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4, marginBottom: 8 }}>
            {logoUrl.trim() ? (
              <Image
                source={{ uri: logoUrl.trim() }}
                style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: isDark ? '#132C23' : '#F0ECE1', borderWidth: 1, borderColor: colors.border }}
                contentFit="cover"
                accessibilityLabel="Current madrasa logo preview"
              />
            ) : (
              <View style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: isDark ? '#132C23' : '#F0ECE1', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
                <Ionicons name="image-outline" size={22} color={colors.textMuted} />
              </View>
            )}
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: RADIUS.md,
                backgroundColor: isDark ? '#0E241C' : '#ECFDF5',
                borderWidth: 1,
                borderColor: isDark ? '#1E4D3A' : '#A7F3D0',
                opacity: uploadingLogo ? 0.6 : 1,
              }}
              onPress={() => { void handleUploadLogo(); }}
              disabled={uploadingLogo}
              accessibilityRole="button"
              accessibilityLabel="Upload madrasa logo from gallery"
              accessibilityState={{ disabled: uploadingLogo, busy: uploadingLogo }}
            >
              {uploadingLogo ? (
                <ActivityIndicator size="small" color={isDark ? '#34D399' : COLORS.primary} />
              ) : (
                <Ionicons name="cloud-upload-outline" size={16} color={isDark ? '#34D399' : COLORS.primary} />
              )}
              <Text style={{ fontSize: 13, fontWeight: '700', color: isDark ? '#34D399' : COLORS.primary }}>
                {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
              </Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={logoUrl}
            onChangeText={setLogoUrl}
            placeholder="https://... (or tap Upload Logo above)"
            autoCapitalize="none"
          />

          <Text style={themedLabelStyle}>About Our Madrasa (تفصیل و تعارف)</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: colors.textMuted }]}>
            Write the official description, mission, and background of your madrasa. This will be shown to your students and visitors.
          </Text>
          <TextInput
            style={[themedInputStyle, { height: 110, textAlignVertical: 'top' }]}
            placeholderTextColor={colors.textMuted}
            value={aboutMadrasa}
            onChangeText={setAboutMadrasa}
            placeholder="Write the introduction, mission, courses, and background of your madrasa..."
            multiline
          />

          <Text style={themedSectionTitleStyle}>Official Contact & Help Desk</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: colors.textMuted }]}>
            This Phone and Email will be displayed to your students and parents in App Settings -&gt; Support.
          </Text>

          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={themedLabelStyle}>Phone</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={phone}
                onChangeText={setPhone}
                placeholder="+91-..."
                keyboardType="phone-pad"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={themedLabelStyle}>Email</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={email}
                onChangeText={setEmail}
                placeholder="admin@madrasa.edu"
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
          </View>

          <Text style={themedLabelStyle}>Physical Address</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={address}
            onChangeText={setAddress}
            placeholder="Street address / campus location"
          />

          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={themedLabelStyle}>City</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={city}
                onChangeText={setCity}
                placeholder="City"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={themedLabelStyle}>State</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={stateName}
                onChangeText={setStateName}
                placeholder="State"
              />
            </View>
          </View>

          <Text style={themedSectionTitleStyle}>Branding Accents</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: colors.textMuted }]}>
            Tap a color preset below or type a hex code.
          </Text>

          <View style={styles.swatchGroup}>
            <Text style={themedLabelStyle}>Primary Theme Color</Text>
            <View style={styles.swatchRow}>
              {['#075B49', '#075B49', '#0F766E', '#1E3A8A', '#7C2D12', '#4C1D95'].map((hex) => (
                <TouchableOpacity
                  key={hex}
                  style={[
                    styles.swatchCircle,
                    { backgroundColor: hex },
                    primaryColor.toUpperCase() === hex && [styles.swatchCircleSelected, isDark && { borderColor: '#FFFFFF' }],
                  ]}
                  onPress={() => setPrimaryColor(hex)}
                  accessibilityLabel={`Select primary color ${hex}`}
                >
                  {primaryColor.toUpperCase() === hex ? <Ionicons name="checkmark" size={14} color="#FFF" /> : null}
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.swatchGroup}>
            <Text style={themedLabelStyle}>Secondary Accent Color</Text>
            <View style={styles.swatchRow}>
              {['#C6A15B', '#D97706', '#10B981', '#2563EB', '#B45309', '#71817B'].map((hex) => (
                <TouchableOpacity
                  key={hex}
                  style={[
                    styles.swatchCircle,
                    { backgroundColor: hex },
                    secondaryColor.toUpperCase() === hex && [styles.swatchCircleSelected, isDark && { borderColor: '#FFFFFF' }],
                  ]}
                  onPress={() => setSecondaryColor(hex)}
                  accessibilityLabel={`Select secondary color ${hex}`}
                >
                  {secondaryColor.toUpperCase() === hex ? <Ionicons name="checkmark" size={14} color="#FFF" /> : null}
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={themedLabelStyle}>Primary Color</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={primaryColor}
                onChangeText={setPrimaryColor}
                placeholder="#075B49"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={themedLabelStyle}>Secondary Accent</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={secondaryColor}
                onChangeText={setSecondaryColor}
                placeholder="#C6A15B"
              />
            </View>
          </View>

          <Text style={themedSectionTitleStyle}>Institutional Fee Collection (Direct UPI & Bank)</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: colors.textMuted }]}>
            Students enrolled in your madrasa will pay course fees and donations directly to this UPI ID or Official Bank Account.
          </Text>

          <Text style={themedLabelStyle}>Institutional UPI ID (VPA)</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={upiId}
            onChangeText={setUpiId}
            placeholder="e.g. yourmadrasa@icici or 9876543210@upi"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={themedLabelStyle}>UPI Payee Name (as registered in Bank / UPI)</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={upiName}
            onChangeText={setUpiName}
            placeholder={name || 'Madrasa Official Name'}
          />

          <Text style={themedLabelStyle}>Bank Name</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={bankName}
            onChangeText={setBankName}
            placeholder="e.g. State Bank of India, HDFC Bank, ICICI Bank"
          />

          <Text style={themedLabelStyle}>Account Holder / Beneficiary Name</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={accountHolder}
            onChangeText={setAccountHolder}
            placeholder={name || 'Official Account Holder Name'}
          />

          <Text style={themedLabelStyle}>Bank Account Number</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={accountNumber}
            onChangeText={setAccountNumber}
            placeholder="e.g. 50100234567890"
            keyboardType="numeric"
          />

          <Text style={themedLabelStyle}>Bank IFSC Code</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={ifscCode}
            onChangeText={(txt) => setIfscCode(txt.toUpperCase())}
            placeholder="e.g. SBIN0001234 or HDFC0001234"
            autoCapitalize="characters"
            autoCorrect={false}
          />

          <Text style={themedLabelStyle}>Standard Monthly Fee (₹)</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={standardFee}
            onChangeText={(txt) => setStandardFee(txt.replace(/[^0-9]/g, ''))}
            placeholder="e.g. 500 (0 for free)"
            keyboardType="numeric"
          />

          <Text style={themedLabelStyle}>Donation Appeal Note (Optional)</Text>
          <TextInput
            style={[themedInputStyle, { height: 70, textAlignVertical: 'top' }]}
            placeholderTextColor={colors.textMuted}
            value={donationContent}
            onChangeText={setDonationContent}
            placeholder="Message shown to Sadaqah / Zakat contributors..."
            multiline
          />

          <Text style={themedLabelStyle}>Fee Payment Instructions / Notes</Text>
          <TextInput
            style={[themedInputStyle, { height: 70, textAlignVertical: 'top' }]}
            placeholderTextColor={colors.textMuted}
            value={feeInstructions}
            onChangeText={setFeeInstructions}
            placeholder="e.g. Fee Jama karne ke baad screenshot UTR number ke sath upload karein."
            multiline
          />

          {/* Official Social & Support Channels */}
          <Text style={themedSectionTitleStyle}>Official Social & Support Channels</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: colors.textMuted }]}>
            Configure your madrasa&apos;s dedicated WhatsApp channel, direct support chat, YouTube, Instagram, and Telegram for your students and parents.
          </Text>

          <Text style={themedLabelStyle}>WhatsApp Channel Link</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={whatsappChannel}
            onChangeText={setWhatsappChannel}
            placeholder="https://whatsapp.com/channel/..."
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={themedLabelStyle}>Direct WhatsApp Support (Number or wa.me Link)</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={whatsappContact}
            onChangeText={setWhatsappContact}
            placeholder="e.g. +91 9876543210 or https://wa.me/..."
            autoCapitalize="none"
          />

          <Text style={themedLabelStyle}>Madrasa Official Website</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={website}
            onChangeText={setWebsite}
            placeholder="https://yourmadrasa.org"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={themedLabelStyle}>Instagram Profile Link</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={instagram}
            onChangeText={setInstagram}
            placeholder="https://instagram.com/yourmadrasa"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={themedLabelStyle}>YouTube Channel Link</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={youtubeLink}
            onChangeText={setYoutubeLink}
            placeholder="https://youtube.com/@yourmadrasa"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={themedLabelStyle}>Telegram Channel / Group Link</Text>
          <TextInput
            style={themedInputStyle}
            placeholderTextColor={colors.textMuted}
            value={telegramLink}
            onChangeText={setTelegramLink}
            placeholder="https://t.me/yourmadrasa"
            autoCapitalize="none"
            keyboardType="url"
          />

          {/* Campus Policy Toggles */}
          <Text style={themedSectionTitleStyle}>Admission, Payment &amp; Academic Policies</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={themedLabelStyle}>Auto-Approve Verified Students</Text>
              <Text style={{ fontSize: 12, color: colors.textMuted }}>Approve students automatically once email is verified</Text>
            </View>
            <Switch value={autoApproveVerified} onValueChange={setAutoApproveVerified} trackColor={{ true: COLORS.primary }} accessibilityLabel="Auto approve verified students" />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={themedLabelStyle}>Enable Razorpay Online Checkout</Text>
              <Text style={{ fontSize: 12, color: colors.textMuted }}>Allow card / netbanking / gateway payments</Text>
            </View>
            <Switch value={razorpayEnabled} onValueChange={setRazorpayEnabled} trackColor={{ true: COLORS.primary }} accessibilityLabel="Enable Razorpay checkout" />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={themedLabelStyle}>Enable Direct UPI &amp; Bank Transfer</Text>
              <Text style={{ fontSize: 12, color: colors.textMuted }}>Allow manual UPI / bank proof submissions</Text>
            </View>
            <Switch value={directUpiEnabled} onValueChange={setDirectUpiEnabled} trackColor={{ true: COLORS.primary }} accessibilityLabel="Enable direct UPI and bank transfer" />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={themedLabelStyle}>Min Attendance (%)</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={minAttendancePercent}
                onChangeText={(txt) => setMinAttendancePercent(txt.replace(/[^0-9]/g, '').slice(0, 3))}
                keyboardType="numeric"
                placeholder="75"
              />
            </View>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={themedLabelStyle}>Passing Score (%)</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={passingScorePercent}
                onChangeText={(txt) => setPassingScorePercent(txt.replace(/[^0-9]/g, '').slice(0, 3))}
                keyboardType="numeric"
                placeholder="40"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={themedLabelStyle}>Fee Due Day (1-28)</Text>
              <TextInput
                style={themedInputStyle}
                placeholderTextColor={colors.textMuted}
                value={feeDueDay}
                onChangeText={(txt) => setFeeDueDay(txt.replace(/[^0-9]/g, '').slice(0, 2))}
                keyboardType="numeric"
                placeholder="5"
              />
            </View>
          </View>

          {/* Submit */}
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={handleSaveSettings}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Save madrasa profile settings"
            accessibilityState={{ disabled: saving, busy: saving }}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.saveBtnInner}>
                <Ionicons name="save-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.saveBtnText}>Save Settings</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Customer Support CTA */}
        <TouchableOpacity
          style={[styles.supportBanner, isDark && { backgroundColor: '#0E241C', borderColor: '#1E4D3A' }]}
          onPress={() => setSupportModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Contact platform onboarding team on WhatsApp"
        >
          <Ionicons name="help-buoy-outline" size={24} color={isDark ? '#34D399' : COLORS.primary} style={{ marginRight: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.supportBannerTitle, isDark && { color: '#34D399' }]}>Need Assistance?</Text>
            <Text style={[styles.supportBannerSubtitle, isDark && { color: colors.textMuted }]}>Contact Platform Onboarding Team on WhatsApp</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </ScrollView>

      <CustomerSupportModal
        visible={supportModalVisible}
        onClose={() => setSupportModalVisible(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E5E7EB',
  },
  backBtn: {
    padding: 6,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  supportHeaderBtn: {
    padding: 6,
  },
  body: {
    padding: SPACING.lg,
    paddingBottom: 40,
  },
  statusCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.card,
  },
  statusHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  statusOrgName: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  statusOrgSlug: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  statusChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  statusActive: {
    backgroundColor: '#DCFCE7',
  },
  statusTrial: {
    backgroundColor: '#FEF3C7',
  },
  statusSuspended: {
    backgroundColor: '#FEE2E2',
  },
  statusChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  quotasGrid: {
    flexDirection: 'row',
    backgroundColor: '#F7F5EF',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    justifyContent: 'space-around',
  },
  quotaItem: {
    alignItems: 'center',
  },
  quotaLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  quotaValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMain,
  },
  paymentNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginTop: SPACING.md,
    gap: 8,
  },
  paymentNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 16,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    ...SHADOWS.card,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMain,
    marginTop: SPACING.sm,
    marginBottom: 4,
  },
  textInput: {
    backgroundColor: '#F7F5EF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textMain,
  },
  row: {
    flexDirection: 'row',
  },
  swatchGroup: {
    marginBottom: 8,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  swatchCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    ...SHADOWS.card,
  },
  swatchCircleSelected: {
    borderColor: '#17332C',
    transform: [{ scale: 1.08 }],
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: SPACING.xl,
    ...SHADOWS.card,
  },
  saveBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  supportBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
  },
  supportBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  supportBannerSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
  },
});
