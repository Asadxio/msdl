import React from 'react';
import {
  Alert,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { type Language } from '@/context/LanguageContext';
import { WHATSAPP_HELP_URL, normalizeWhatsAppUrl } from '@/lib/links';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

interface SupportOrgInfo {
  name?: string;
  email?: string;
  phone?: string;
  whatsapp_contact?: string;
}

export interface SettingsSupportSharedStyles {
  linkRow: StyleProp<ViewStyle>;
  linkRowLeft: StyleProp<ViewStyle>;
  linkText: StyleProp<TextStyle>;
  linkSubtext: StyleProp<TextStyle>;
}

export interface SettingsSupportSectionProps {
  language: Language;
  activeOrg: SupportOrgInfo | null | undefined;
  activeOrgId: string | null | undefined;
  onOpenBugModal: () => void;
  onOpenFeatureModal: () => void;
  onOpenFeatureRequests: () => void;
  onOpenFaqModal: () => void;
  sharedStyles: SettingsSupportSharedStyles;
}

function getSupportCopy(language: Language, activeOrg: SupportOrgInfo | null | undefined) {
  const supportLabels = {
    ur: {
      sectionTitle: 'مدد و رہنمائی (Support)',
      headerSub: 'مدرسہ ہیلپ ڈیسک و ایڈمن سپورٹ',
      whatsapp: 'واٹس ایپ سپورٹ',
      whatsappSub: activeOrg?.whatsapp_contact ? activeOrg.whatsapp_contact : (activeOrg?.phone ? activeOrg.phone : 'مدرسہ ایڈمن سے رابطہ'),
      email: 'ای میل سپورٹ',
      emailSub: activeOrg?.email || 'support@suffahportal.com',
      bug: 'تکنیکی مسئلہ رپورٹ کریں',
      bugSub: 'ایپ میں کسی خرابی کی اطلاع دیں',
      feature: 'نئی تجویز پیش کریں',
      featureSub: 'تعلیمی فیچرز اور بہتری کے مشورے',
      faq: 'عام سوالات و جوابات (FAQ)',
      faqSub: 'ایپ کے استعمال سے متعلق رہنمائی',
    },
    ar: {
      sectionTitle: 'الدعم والمساعدة (Support)',
      headerSub: 'مكتب مساعدة إدارة المدرسة',
      whatsapp: 'الدعم عبر واتساب',
      whatsappSub: activeOrg?.whatsapp_contact ? activeOrg.whatsapp_contact : (activeOrg?.phone ? activeOrg.phone : 'تواصل مع إدارة مدرستك'),
      email: 'الدعم عبر البريد الإلكتروني',
      emailSub: activeOrg?.email || 'support@suffahportal.com',
      bug: 'الإبلاغ عن مشكلة فنية',
      bugSub: 'أرسل تفاصيل أي خطأ فني',
      feature: 'اقتراح ميزة جديدة',
      featureSub: 'شاركنا أفكارك لتطوير المنصة',
      faq: 'الأسئلة الشائعة (FAQ)',
      faqSub: 'إجابات على الأسئلة الشائعة',
    },
    roman_ur: {
      sectionTitle: 'Support & Help Desk',
      headerSub: 'Madrasa Help Desk & Admin Support',
      whatsapp: 'WhatsApp Support',
      whatsappSub: activeOrg?.whatsapp_contact ? activeOrg.whatsapp_contact : (activeOrg?.phone ? activeOrg.phone : 'Madrasa Admin se direct rabta karein'),
      email: 'Email Support',
      emailSub: activeOrg?.email || 'support@suffahportal.com',
      bug: 'Report a Bug',
      bugSub: 'Kharabi ya technical issue report karein',
      feature: 'Suggest a Feature',
      featureSub: 'Nayi tajweez ya feature idea share karein',
      faq: 'FAQ & Help Guide',
      faqSub: 'Aam sawalat aur aasan jawabaat',
    },
    hi: {
      sectionTitle: 'सहायता और हेल्प डेस्क',
      headerSub: 'मदरसा हेल्प डेस्क और एडमिन सहायता',
      whatsapp: 'व्हाट्सएप सहायता',
      whatsappSub: activeOrg?.whatsapp_contact ? activeOrg.whatsapp_contact : (activeOrg?.phone ? activeOrg.phone : 'अपने मदरसा एडमिन से संपर्क करें'),
      email: 'ईमेल सहायता',
      emailSub: activeOrg?.email || 'support@suffahportal.com',
      bug: 'तकनीकी समस्या रिपोर्ट करें',
      bugSub: 'किसी खराबी या बग की जानकारी दें',
      feature: 'नए फ़ीचर का सुझाव दें',
      featureSub: 'शिक्षा प्लेटफ़ॉर्म बेहतर बनाने के सुझाव साझा करें',
      faq: 'अक्सर पूछे जाने वाले सवाल (FAQ)',
      faqSub: 'सामान्य सवालों के आसान जवाब',
    },
    kn: {
      sectionTitle: 'ಬೆಂಬಲ ಮತ್ತು ಸಹಾಯ ಕೇಂದ್ರ',
      headerSub: 'ಮದ್ರಸಾ ಸಹಾಯ ಕೇಂದ್ರ ಮತ್ತು ಆಡಳಿತ ಬೆಂಬಲ',
      whatsapp: 'ವಾಟ್ಸಾಪ್ ಬೆಂಬಲ',
      whatsappSub: activeOrg?.whatsapp_contact ? activeOrg.whatsapp_contact : (activeOrg?.phone ? activeOrg.phone : 'ನಿಮ್ಮ ಮದ್ರಸಾ ಆಡಳಿತದೊಂದಿಗೆ ಸಂಪರ್ಕಿಸಿ'),
      email: 'ಇಮೇಲ್ ಬೆಂಬಲ',
      emailSub: activeOrg?.email || 'support@suffahportal.com',
      bug: 'ತಾಂತ್ರಿಕ ಸಮಸ್ಯೆಯನ್ನು ವರದಿ ಮಾಡಿ',
      bugSub: 'ದೋಷ ಅಥವಾ ಬಗ್ ಕಂಡುಬಂದಲ್ಲಿ ತಿಳಿಸಿ',
      feature: 'ಹೊಸ ವೈಶಿಷ್ಟ್ಯವನ್ನು ಸೂಚಿಸಿ',
      featureSub: 'ಕಲಿಕಾ ವೇದಿಕೆಯನ್ನು ಉತ್ತಮಗೊಳಿಸಲು ಸಲಹೆ ನೀಡಿ',
      faq: 'ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳು (FAQ)',
      faqSub: 'ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳು ಮತ್ತು ಸೆಟಪ್ ಸಹಾಯ',
    },
    en: {
      sectionTitle: 'Support & Help Desk',
      headerSub: 'Official Help Desk & Admin Support',
      whatsapp: 'WhatsApp Support',
      whatsappSub: activeOrg?.whatsapp_contact ? activeOrg.whatsapp_contact : (activeOrg?.phone ? activeOrg.phone : 'Chat with your madrasa administration'),
      email: 'Email Support',
      emailSub: activeOrg?.email || 'support@suffahportal.com',
      bug: 'Report a Technical Issue',
      bugSub: 'Found an error or bug? Let our team know',
      feature: 'Suggest a Feature',
      featureSub: 'Share ideas to improve your learning portal',
      faq: 'Frequently Asked Questions (FAQ)',
      faqSub: 'Quick answers to common questions & setup',
    },
  };
  return supportLabels[language as keyof typeof supportLabels] || supportLabels.en;
}

export function getSupportSectionTitle(language: Language): string {
  return getSupportCopy(language, null).sectionTitle;
}

export function SettingsSupportSection({
  language,
  activeOrg,
  activeOrgId,
  onOpenBugModal,
  onOpenFeatureModal,
  onOpenFeatureRequests,
  onOpenFaqModal,
  sharedStyles,
}: SettingsSupportSectionProps) {
  const curSupport = getSupportCopy(language, activeOrg);
  const { colors, isDark } = useTheme();

  return (
    <>
      <View
        style={[
          styles.madrasaSupportCard,
          isDark && { backgroundColor: '#0E241C', borderColor: '#1E4D3A' },
        ]}
      >
        <View
          style={[
            styles.madrasaSupportIconCircle,
            isDark && { backgroundColor: '#133829' },
          ]}
        >
          <Ionicons name="school" size={20} color={isDark ? '#34D399' : COLORS.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.madrasaSupportTitle, isDark && { color: '#D1FAE5' }]}>{activeOrg?.name || 'Suffah Digital Madrasa'}</Text>
          <Text style={[styles.madrasaSupportSub, isDark && { color: '#6EE7B7' }]}>{curSupport.headerSub}</Text>
        </View>
      </View>

      <TouchableOpacity
        style={sharedStyles.linkRow}
        accessibilityRole="link"
        accessibilityLabel={curSupport.whatsapp}
        onPress={() => {
          const targetUrl =
            (activeOrg?.whatsapp_contact ? normalizeWhatsAppUrl(activeOrg.whatsapp_contact) : null) ||
            (activeOrg?.phone ? normalizeWhatsAppUrl(activeOrg.phone) : null) ||
            (activeOrgId === DEFAULT_ORGANIZATION_ID ? WHATSAPP_HELP_URL : null);
          if (!targetUrl) {
            Alert.alert(
              'WhatsApp Support Not Set',
              activeOrg?.email
                ? `Your madrasa has not added a WhatsApp number yet. Please email ${activeOrg.email}.`
                : 'Your madrasa has not added a WhatsApp support number yet.'
            );
            return;
          }
          void Linking.openURL(targetUrl);
        }}
      >
        <View style={sharedStyles.linkRowLeft}>
          <Ionicons name="logo-whatsapp" size={20} color="#16A34A" />
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={sharedStyles.linkText}>{curSupport.whatsapp}</Text>
            <Text style={sharedStyles.linkSubtext} numberOfLines={1}>{curSupport.whatsappSub}</Text>
          </View>
        </View>
        <Ionicons name="open-outline" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={sharedStyles.linkRow}
        accessibilityRole="link"
        accessibilityLabel={curSupport.email}
        onPress={() => {
          const supportEmail = activeOrg?.email || 'support@suffahportal.com';
          void Linking.openURL(`mailto:${supportEmail}?subject=${encodeURIComponent(`Support Inquiry - ${activeOrg?.name || 'Suffah'}`)}`);
        }}
      >
        <View style={sharedStyles.linkRowLeft}>
          <Ionicons name="mail-outline" size={20} color="#0369A1" />
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={sharedStyles.linkText}>{curSupport.email}</Text>
            <Text style={sharedStyles.linkSubtext} numberOfLines={1}>{curSupport.emailSub}</Text>
          </View>
        </View>
        <Ionicons name="open-outline" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={sharedStyles.linkRow}
        accessibilityRole="button"
        accessibilityLabel={curSupport.bug}
        onPress={onOpenBugModal}
      >
        <View style={sharedStyles.linkRowLeft}>
          <Ionicons name="bug-outline" size={20} color="#EF4444" />
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={sharedStyles.linkText}>{curSupport.bug}</Text>
            <Text style={sharedStyles.linkSubtext} numberOfLines={1}>{curSupport.bugSub}</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={sharedStyles.linkRow}
        accessibilityRole="button"
        accessibilityLabel={curSupport.feature}
        onPress={onOpenFeatureModal}
      >
        <View style={sharedStyles.linkRowLeft}>
          <Ionicons name="bulb-outline" size={20} color="#F59E0B" />
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={sharedStyles.linkText}>{curSupport.feature}</Text>
            <Text style={sharedStyles.linkSubtext} numberOfLines={1}>{curSupport.featureSub}</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={sharedStyles.linkRow}
        accessibilityRole="button"
        accessibilityLabel="My feature requests"
        onPress={onOpenFeatureRequests}
      >
        <View style={sharedStyles.linkRowLeft}>
          <Ionicons name="list-outline" size={20} color={isDark ? '#34D399' : '#005F46'} />
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[sharedStyles.linkText, { color: colors.text }]}>My Feature Requests / میری تجاویز</Text>
            <Text style={[sharedStyles.linkSubtext, { color: colors.textMuted }]} numberOfLines={1}>Track submitted ideas, statuses & admin replies</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>

      <TouchableOpacity
        style={sharedStyles.linkRow}
        accessibilityRole="button"
        accessibilityLabel={curSupport.faq}
        onPress={onOpenFaqModal}
      >
        <View style={sharedStyles.linkRowLeft}>
          <Ionicons name="chatbubbles-outline" size={20} color={COLORS.primary} />
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={sharedStyles.linkText}>{curSupport.faq}</Text>
            <Text style={sharedStyles.linkSubtext} numberOfLines={1}>{curSupport.faqSub}</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </TouchableOpacity>
    </>
  );
}

const styles = StyleSheet.create({
  madrasaSupportCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#DCFCE7',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    gap: 12,
  },
  madrasaSupportIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  madrasaSupportTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#065F46',
  },
  madrasaSupportSub: {
    fontSize: 12,
    color: '#047857',
    marginTop: 2,
  },
});
