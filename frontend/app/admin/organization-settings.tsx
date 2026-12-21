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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { functions, db } from '@/lib/firebase';
import { COLORS, SPACING, RADIUS, SHADOWS } from '@/constants/theme';
import { ScreenRefreshControl } from '@/components/ui';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { useAuth } from '@/context/AuthContext';
import { hasSuperAdminAuthority } from '@/lib/founderPolicy';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID, getOrganizationMetadata } from '@/lib/tenantContext';
import { CustomerSupportModal } from '@/components/CustomerSupportModal';
import { goBackOrReplace } from '@/lib/navigation';
import { useToast } from '@/components/ui/ToastProvider';

export default function OrganizationSettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast } = useToast();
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
  const [primaryColor, setPrimaryColor] = useState('#005F46');
  const [secondaryColor, setSecondaryColor] = useState('#C8A84E');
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

  const [saving, setSaving] = useState(false);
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
      setPrimaryColor(activeOrg.primary_color || '#005F46');
      setSecondaryColor(activeOrg.secondary_color || '#C8A84E');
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
    setPrimaryColor(org.primary_color || '#005F46');
    setSecondaryColor(org.secondary_color || '#C8A84E');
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
  };

  const hasUnsavedChanges = Boolean(
    activeOrg && (
      name !== (activeOrg.name || '') ||
      nameArabic !== (activeOrg.name_arabic || '') ||
      phone !== (activeOrg.phone || '') ||
      email !== (activeOrg.email || '') ||
      upiId !== (activeOrg.upi_id || '') ||
      bankName !== (activeOrg.bank_name || '') ||
      accountNumber !== (activeOrg.account_number || '')
    )
  );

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
  }, [activeOrgId, hasUnsavedChanges, activeOrg, name, nameArabic, phone, email, upiId, bankName, accountNumber]);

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
      <View style={[styles.container, { paddingTop: insets.top, justifyContent: 'center', alignItems: 'center', paddingHorizontal: SPACING.xl }]}>
        <Ionicons name="lock-closed-outline" size={48} color={COLORS.error} />
        <Text style={{ fontSize: 18, fontWeight: '700', color: COLORS.text, marginTop: SPACING.md }}>Unauthorized Access</Text>
        <Text style={{ fontSize: 14, color: COLORS.textSecondary, textAlign: 'center', marginTop: SPACING.xs }}>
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

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => goBackOrReplace(router, '/(tabs)/about')} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Madrasa Profile & Settings</Text>
        <TouchableOpacity style={styles.supportHeaderBtn} onPress={() => setSupportModalVisible(true)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Open onboarding support">
          <Ionicons name="headset-outline" size={20} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="always"
        refreshControl={<ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Status Card */}
        <View style={styles.statusCard}>
          <View style={styles.statusHeader}>
            <View>
              <Text style={styles.statusOrgName}>{activeOrg?.name || 'Madrasa Workspace'}</Text>
              <Text style={styles.statusOrgSlug}>ID: {activeOrgId || DEFAULT_ORGANIZATION_ID}</Text>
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

          <View style={styles.quotasGrid}>
            <View style={styles.quotaItem}>
              <Text style={styles.quotaLabel}>Plan</Text>
              <Text style={styles.quotaValue}>{(activeOrg?.plan_id || 'FULL').toUpperCase()}</Text>
            </View>
            <View style={styles.quotaItem}>
              <Text style={styles.quotaLabel}>Student Capacity</Text>
              <Text style={styles.quotaValue}>{activeOrg?.student_limit || 10000} Max</Text>
            </View>
            <View style={styles.quotaItem}>
              <Text style={styles.quotaLabel}>Payment Status</Text>
              <Text style={[styles.quotaValue, { color: paymentStatus === 'received' ? '#059669' : '#D97706' }]}>
                {paymentStatus.toUpperCase()}
              </Text>
            </View>
          </View>

          {paymentStatus === 'pending' && (
            <View style={styles.paymentNoticeBox}>
              <Ionicons name="information-circle-outline" size={18} color="#B45309" />
              <Text style={styles.paymentNoticeText}>
                Your madrasa is in trial mode. Upon payment confirmation, your account will be activated with full student capacity.
              </Text>
            </View>
          )}
        </View>

        {/* Form Fields */}
        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Institutional Identity</Text>

          <Text style={styles.fieldLabel}>Madrasa Name *</Text>
          <TextInput
            style={styles.textInput}
            value={name}
            onChangeText={setName}
            placeholder="Official Name of Madrasa"
          />

          <Text style={styles.fieldLabel}>Arabic Calligraphy Title (For Sanad & Receipts)</Text>
          <TextInput
            style={styles.textInput}
            value={nameArabic}
            onChangeText={setNameArabic}
            placeholder="e.g. جامعة نور القرآن"
          />

          <Text style={styles.fieldLabel}>Motto / Tagline</Text>
          <TextInput
            style={styles.textInput}
            value={tagline}
            onChangeText={setTagline}
            placeholder="e.g. Nurturing Ilm, Haya & Tarbiyah"
          />

          <Text style={styles.fieldLabel}>Logo URL (Optional)</Text>
          <TextInput
            style={styles.textInput}
            value={logoUrl}
            onChangeText={setLogoUrl}
            placeholder="https://..."
            autoCapitalize="none"
          />

          <Text style={styles.fieldLabel}>About Our Madrasa (تفصیل و تعارف)</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: COLORS.textMuted }]}>
            Write the official description, mission, and background of your madrasa. This will be shown to your students and visitors.
          </Text>
          <TextInput
            style={[styles.textInput, { height: 110, textAlignVertical: 'top' }]}
            value={aboutMadrasa}
            onChangeText={setAboutMadrasa}
            placeholder="Write the introduction, mission, courses, and background of your madrasa..."
            multiline
          />

          <Text style={styles.sectionTitle}>Official Contact & Help Desk</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: COLORS.textMuted }]}>
            This Phone and Email will be displayed to your students and parents in App Settings -&gt; Support.
          </Text>

          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.fieldLabel}>Phone</Text>
              <TextInput
                style={styles.textInput}
                value={phone}
                onChangeText={setPhone}
                placeholder="+91-..."
                keyboardType="phone-pad"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.textInput}
                value={email}
                onChangeText={setEmail}
                placeholder="admin@madrasa.edu"
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Physical Address</Text>
          <TextInput
            style={styles.textInput}
            value={address}
            onChangeText={setAddress}
            placeholder="Street address / campus location"
          />

          <View style={styles.row}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.fieldLabel}>City</Text>
              <TextInput
                style={styles.textInput}
                value={city}
                onChangeText={setCity}
                placeholder="City"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>State</Text>
              <TextInput
                style={styles.textInput}
                value={stateName}
                onChangeText={setStateName}
                placeholder="State"
              />
            </View>
          </View>

          <Text style={styles.sectionTitle}>Branding Accents</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: COLORS.textMuted }]}>
            Tap a color preset below or type a hex code.
          </Text>

          <View style={styles.swatchGroup}>
            <Text style={styles.fieldLabel}>Primary Theme Color</Text>
            <View style={styles.swatchRow}>
              {['#005F46', '#047857', '#0F766E', '#1E3A8A', '#7C2D12', '#4C1D95'].map((hex) => (
                <TouchableOpacity
                  key={hex}
                  style={[
                    styles.swatchCircle,
                    { backgroundColor: hex },
                    primaryColor.toUpperCase() === hex && styles.swatchCircleSelected,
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
            <Text style={styles.fieldLabel}>Secondary Accent Color</Text>
            <View style={styles.swatchRow}>
              {['#C8A84E', '#D97706', '#10B981', '#2563EB', '#B45309', '#64748B'].map((hex) => (
                <TouchableOpacity
                  key={hex}
                  style={[
                    styles.swatchCircle,
                    { backgroundColor: hex },
                    secondaryColor.toUpperCase() === hex && styles.swatchCircleSelected,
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
              <Text style={styles.fieldLabel}>Primary Color</Text>
              <TextInput
                style={styles.textInput}
                value={primaryColor}
                onChangeText={setPrimaryColor}
                placeholder="#005F46"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Secondary Accent</Text>
              <TextInput
                style={styles.textInput}
                value={secondaryColor}
                onChangeText={setSecondaryColor}
                placeholder="#C8A84E"
              />
            </View>
          </View>

          <Text style={styles.sectionTitle}>Institutional Fee Collection (Direct UPI & Bank)</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: COLORS.textMuted }]}>
            Students enrolled in your madrasa will pay course fees and donations directly to this UPI ID or Official Bank Account.
          </Text>

          <Text style={styles.fieldLabel}>Institutional UPI ID (VPA)</Text>
          <TextInput
            style={styles.textInput}
            value={upiId}
            onChangeText={setUpiId}
            placeholder="e.g. yourmadrasa@icici or 9876543210@upi"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>UPI Payee Name (as registered in Bank / UPI)</Text>
          <TextInput
            style={styles.textInput}
            value={upiName}
            onChangeText={setUpiName}
            placeholder={name || 'Madrasa Official Name'}
          />

          <Text style={styles.fieldLabel}>Bank Name</Text>
          <TextInput
            style={styles.textInput}
            value={bankName}
            onChangeText={setBankName}
            placeholder="e.g. State Bank of India, HDFC Bank, ICICI Bank"
          />

          <Text style={styles.fieldLabel}>Account Holder / Beneficiary Name</Text>
          <TextInput
            style={styles.textInput}
            value={accountHolder}
            onChangeText={setAccountHolder}
            placeholder={name || 'Official Account Holder Name'}
          />

          <Text style={styles.fieldLabel}>Bank Account Number</Text>
          <TextInput
            style={styles.textInput}
            value={accountNumber}
            onChangeText={setAccountNumber}
            placeholder="e.g. 50100234567890"
            keyboardType="numeric"
          />

          <Text style={styles.fieldLabel}>Bank IFSC Code</Text>
          <TextInput
            style={styles.textInput}
            value={ifscCode}
            onChangeText={(txt) => setIfscCode(txt.toUpperCase())}
            placeholder="e.g. SBIN0001234 or HDFC0001234"
            autoCapitalize="characters"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>Standard Monthly Fee (₹)</Text>
          <TextInput
            style={styles.textInput}
            value={standardFee}
            onChangeText={(txt) => setStandardFee(txt.replace(/[^0-9]/g, ''))}
            placeholder="e.g. 500 (0 for free)"
            keyboardType="numeric"
          />

          <Text style={styles.fieldLabel}>Donation Appeal Note (Optional)</Text>
          <TextInput
            style={[styles.textInput, { height: 70, textAlignVertical: 'top' }]}
            value={donationContent}
            onChangeText={setDonationContent}
            placeholder="Message shown to Sadaqah / Zakat contributors..."
            multiline
          />

          <Text style={styles.fieldLabel}>Fee Payment Instructions / Notes</Text>
          <TextInput
            style={[styles.textInput, { height: 70, textAlignVertical: 'top' }]}
            value={feeInstructions}
            onChangeText={setFeeInstructions}
            placeholder="e.g. Fee Jama karne ke baad screenshot UTR number ke sath upload karein."
            multiline
          />

          {/* Official Social & Support Channels */}
          <Text style={styles.sectionTitle}>Official Social & Support Channels</Text>
          <Text style={[styles.fieldLabel, { marginBottom: 6, fontSize: 12, color: COLORS.textMuted }]}>
            Configure your madrasa&apos;s dedicated WhatsApp channel, direct support chat, YouTube, Instagram, and Telegram for your students and parents.
          </Text>

          <Text style={styles.fieldLabel}>WhatsApp Channel Link</Text>
          <TextInput
            style={styles.textInput}
            value={whatsappChannel}
            onChangeText={setWhatsappChannel}
            placeholder="https://whatsapp.com/channel/..."
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={styles.fieldLabel}>Direct WhatsApp Support (Number or wa.me Link)</Text>
          <TextInput
            style={styles.textInput}
            value={whatsappContact}
            onChangeText={setWhatsappContact}
            placeholder="e.g. +91 9876543210 or https://wa.me/..."
            autoCapitalize="none"
          />

          <Text style={styles.fieldLabel}>Madrasa Official Website</Text>
          <TextInput
            style={styles.textInput}
            value={website}
            onChangeText={setWebsite}
            placeholder="https://yourmadrasa.org"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={styles.fieldLabel}>Instagram Profile Link</Text>
          <TextInput
            style={styles.textInput}
            value={instagram}
            onChangeText={setInstagram}
            placeholder="https://instagram.com/yourmadrasa"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={styles.fieldLabel}>YouTube Channel Link</Text>
          <TextInput
            style={styles.textInput}
            value={youtubeLink}
            onChangeText={setYoutubeLink}
            placeholder="https://youtube.com/@yourmadrasa"
            autoCapitalize="none"
            keyboardType="url"
          />

          <Text style={styles.fieldLabel}>Telegram Channel / Group Link</Text>
          <TextInput
            style={styles.textInput}
            value={telegramLink}
            onChangeText={setTelegramLink}
            placeholder="https://t.me/yourmadrasa"
            autoCapitalize="none"
            keyboardType="url"
          />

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
          style={styles.supportBanner}
          onPress={() => setSupportModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Contact platform onboarding team on WhatsApp"
        >
          <Ionicons name="help-buoy-outline" size={24} color={COLORS.primary} style={{ marginRight: 12 }} />
          <View style={{ flex: 1 }}>
            <Text style={styles.supportBannerTitle}>Need Assistance?</Text>
            <Text style={styles.supportBannerSubtitle}>Contact Platform Onboarding Team on WhatsApp</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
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
    borderColor: '#E2E8F0',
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
    backgroundColor: '#F8FAFC',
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
    borderColor: '#E2E8F0',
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
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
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
    borderColor: '#0F172A',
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
