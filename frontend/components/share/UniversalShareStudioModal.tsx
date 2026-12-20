import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OffscreenPngRasterizer, type PngRasterJob } from '@/components/OffscreenPngRasterizer';
import { MADRASA_WEBSITE_DISPLAY } from '@/lib/links';
import { useActiveOrganization, getOrgDisplayBranding } from '@/lib/tenantContext';
import {
  buildShareStudioSvg,
  containsRtlText,
  DEFAULT_SHARE_CUSTOMIZATION,
  SHARE_BG_SWATCHES,
  SHARE_TEMPLATES,
  SHARE_TEXT_SWATCHES,
  shareStudioPngDataUrl,
  shareStudioTextToDestination,
  type ShareCustomization,
  type ShareDestination,
  type ShareFontFamily,
  type ShareFontSize,
  type ShareLayoutStyle,
  type ShareLogoPosition,
  type SharePatternStyle,
  type ShareStudioPayload,
  type ShareTemplateId,
  type ShareTextAlignment,
} from '@/lib/shareStudioRenderer';

interface UniversalShareStudioModalProps {
  visible: boolean;
  payload: ShareStudioPayload | null;
  onClose: () => void;
}

const DESTINATIONS: { id: ShareDestination; label: string; icon: keyof typeof Ionicons.glyphMap; color: string }[] = [
  { id: 'system', label: 'Share Sheet', icon: 'share-social-outline', color: '#005F46' },
  { id: 'whatsapp', label: 'WhatsApp', icon: 'logo-whatsapp', color: '#16A34A' },
  { id: 'telegram', label: 'Telegram', icon: 'paper-plane-outline', color: '#0284C7' },
  { id: 'instagram', label: 'Instagram', icon: 'logo-instagram', color: '#C026D3' },
  { id: 'facebook', label: 'Facebook', icon: 'logo-facebook', color: '#2563EB' },
];

export function UniversalShareStudioModal({
  visible,
  payload,
  onClose,
}: UniversalShareStudioModalProps) {
  const insets = useSafeAreaInsets();
  const { activeOrg, isDefaultOrg } = useActiveOrganization();
  const orgBranding = getOrgDisplayBranding(activeOrg);
  const orgName = orgBranding.name;
  const orgArabic = orgBranding.nameArabic || orgBranding.name;

  const [config, setConfig] = useState<ShareCustomization>(DEFAULT_SHARE_CUSTOMIZATION);
  const [studioTab, setStudioTab] = useState<'theme' | 'type' | 'layout'>('theme');
  const [destination, setDestination] = useState<ShareDestination>('system');
  const [exportingImage, setExportingImage] = useState(false);
  const [sharingText, setSharingText] = useState(false);
  const [pngJob, setPngJob] = useState<PngRasterJob | null>(null);

  useEffect(() => {
    if (visible) {
      setExportingImage(false);
      setSharingText(false);
      setPngJob(null);
    }
  }, [visible, payload?.title]);

  const activePreset = useMemo(
    () => SHARE_TEMPLATES[config.templateId] || SHARE_TEMPLATES.warm_ivory,
    [config.templateId]
  );

  if (!payload) return null;

  const isLightFg =
    config.textColor === '#FFFFFF' ||
    config.textColor === '#F8FAFC' ||
    config.textColor === '#F8DF9C';
  const mutedFg = isLightFg ? 'rgba(255,255,255,0.78)' : activePreset.mutedColor;
  const fontScale = config.fontSize === 'sm' ? 0.88 : config.fontSize === 'lg' ? 1.14 : 1;
  const previewFontFamily =
    config.fontFamily === 'sans'
      ? Platform.OS === 'ios'
        ? 'System'
        : 'sans-serif'
      : Platform.OS === 'ios'
        ? 'Georgia'
        : 'serif';

  const handleSelectTemplate = (templateId: ShareTemplateId) => {
    const t = SHARE_TEMPLATES[templateId];
    setConfig((prev) => ({
      ...prev,
      templateId,
      backgroundColor: t.paperColor,
      textColor: t.textColor,
    }));
  };

  const handleReset = () => {
    setConfig(DEFAULT_SHARE_CUSTOMIZATION);
  };

  const handleSharePng = () => {
    if (exportingImage) return;
    setExportingImage(true);
    const svg = buildShareStudioSvg(payload, config, orgName, orgArabic, {
      isDefaultOrg,
      logoUrl: activeOrg?.logo_url,
    });
    setPngJob({
      id: `studio_${Date.now()}`,
      svg,
      width: 1080,
      height: 1350,
    });
  };

  const handleShareText = async () => {
    if (sharingText) return;
    setSharingText(true);
    try {
      await shareStudioTextToDestination(payload, config, destination, orgName);
    } catch (err: any) {
      if (!String(err?.message || '').toLowerCase().includes('cancel')) {
        Alert.alert('Share Notice', 'Could not complete text share on this device.');
      }
    } finally {
      setSharingText(false);
    }
  };

  const renderLogoBlock = () => {
    if (isDefaultOrg) {
      return (
        <Image
          source={require('@/assets/images/mslb_logo.png')}
          style={styles.previewLogo}
          contentFit="contain"
          accessibilityLabel="SUFFAH Madrasa emblem"
        />
      );
    }
    if (activeOrg?.logo_url && /^https?:\/\//i.test(activeOrg.logo_url.trim())) {
      return (
        <Image
          source={{ uri: activeOrg.logo_url.trim() }}
          style={[styles.previewLogo, { borderRadius: 24 }]}
          contentFit="cover"
          cachePolicy="memory-disk"
          accessibilityLabel={`${orgName || 'Madrasa'} logo`}
        />
      );
    }
    return (
      <View
        style={[
          styles.previewLogo,
          {
            borderRadius: 24,
            backgroundColor: activePreset.accentColor + '22',
            borderWidth: 1.5,
            borderColor: activePreset.accentColor,
            alignItems: 'center',
            justifyContent: 'center',
          },
        ]}
      >
        <Text style={{ fontSize: 18, fontWeight: '800', color: activePreset.accentColor }}>
          {(orgName || 'S').trim().charAt(0).toUpperCase() || 'S'}
        </Text>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={onClose}
            accessibilityLabel="Close Share Studio"
          >
            <Ionicons name="close" size={22} color="#1E293B" />
          </TouchableOpacity>
          <View style={{ alignItems: 'center' }}>
            <Text style={styles.headerTitle}>SUFFAH Share Studio</Text>
            <Text style={styles.headerSub}>Text & High-Res PNG Export</Text>
          </View>
          <TouchableOpacity
            style={styles.resetBtn}
            accessibilityRole="button"
            accessibilityLabel="Reset share card customizations"
            onPress={handleReset}
          >
            <Ionicons name="refresh" size={14} color="#005F46" />
            <Text style={styles.resetBtnText}>Reset</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
        >
          {/* Live Studio Preview Card */}
          <View
            style={[
              styles.previewCard,
              {
                backgroundColor: config.backgroundColor,
                borderColor: config.showBorderAndOrnaments ? activePreset.borderColor : 'transparent',
                borderWidth: config.showBorderAndOrnaments ? 2.5 : 0,
              },
            ]}
          >
            {config.backgroundImageTint && config.patternStyle !== 'minimal' && (
              <View style={[styles.patternTag, { borderColor: activePreset.accentColor }]}>
                <Text style={[styles.patternTagText, { color: activePreset.accentColor }]}>
                  ✦ {config.patternStyle.replace('_', ' ').toUpperCase()}
                </Text>
              </View>
            )}

            {config.layoutStyle === 'banner_header' && (
              <View style={[styles.previewBanner, { backgroundColor: activePreset.headerBg }]}>
                <Text style={[styles.previewBannerText, { color: activePreset.headerText }]}>
                  {orgName} • {orgArabic}
                </Text>
              </View>
            )}

            {/* Top Logo Placement */}
            {config.logoPosition !== 'bottom_center' && (
              <View
                style={[
                  styles.logoRow,
                  config.logoPosition === 'top_left'
                    ? { justifyContent: 'flex-start' }
                    : config.logoPosition === 'top_right'
                      ? { justifyContent: 'flex-end' }
                      : { justifyContent: 'center' },
                ]}
              >
                {renderLogoBlock()}
              </View>
            )}

            {payload.badgeText ? (
              <Text style={[styles.previewBadge, { color: activePreset.accentColor }]}>
                {payload.badgeText.toUpperCase()}
              </Text>
            ) : null}

            <Text
              style={[
                styles.previewTitle,
                {
                  color: config.textColor,
                  fontFamily: previewFontFamily,
                  fontSize: Math.round(17 * fontScale),
                  writingDirection: containsRtlText(payload.title) ? 'rtl' : 'ltr',
                },
              ]}
            >
              {payload.title}
            </Text>

            {payload.subtitle ? (
              <Text style={[styles.previewSubtitle, { color: mutedFg }]}>{payload.subtitle}</Text>
            ) : null}

            {config.showBorderAndOrnaments && (
              <View style={[styles.ornamentDivider, { backgroundColor: activePreset.accentColor }]} />
            )}

            {payload.arabicText ? (
              <Text
                style={[
                  styles.previewArabic,
                  {
                    color: config.textColor,
                    fontSize: Math.round(20 * fontScale),
                    textAlign: config.textAlignment,
                    writingDirection: 'rtl',
                  },
                ]}
              >
                {payload.arabicText}
              </Text>
            ) : null}

            {payload.urduText ? (
              <Text
                style={[
                  styles.previewUrdu,
                  {
                    color: config.textColor,
                    fontFamily: previewFontFamily,
                    fontSize: Math.round(14.5 * fontScale),
                    textAlign: config.textAlignment,
                    writingDirection: containsRtlText(payload.urduText) ? 'rtl' : 'ltr',
                  },
                ]}
              >
                {payload.urduText}
              </Text>
            ) : null}

            {payload.englishText ? (
              <Text
                style={[
                  styles.previewEnglish,
                  {
                    color: mutedFg,
                    fontFamily: previewFontFamily,
                    fontSize: Math.round(13 * fontScale),
                    textAlign: config.textAlignment,
                  },
                ]}
              >
                {payload.englishText}
              </Text>
            ) : null}

            {config.logoPosition === 'bottom_center' && (
              <View style={[styles.logoRow, { justifyContent: 'center', marginTop: 10 }]}>
                {renderLogoBlock()}
              </View>
            )}

            {config.showAttribution && (
              <View style={[styles.previewFooter, { borderTopColor: activePreset.accentColor + '44' }]}>
                {payload.attribution ? (
                  <Text style={[styles.previewAttr, { color: activePreset.accentColor }]}>
                    — {payload.attribution}
                  </Text>
                ) : null}
                <Text style={[styles.previewOrgFooter, { color: mutedFg }]}>
                  {orgName} • Suffah ({MADRASA_WEBSITE_DISPLAY})
                </Text>
              </View>
            )}
          </View>

          {/* Destinations */}
          <Text style={styles.sectionLabel}>DESTINATION / PLATFORM</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.destRow}>
            {DESTINATIONS.map((dest) => {
              const selected = destination === dest.id;
              return (
                <TouchableOpacity
                  key={dest.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`Share destination ${dest.label}`}
                  accessibilityState={{ selected }}
                  style={[styles.destPill, selected && { borderColor: dest.color, backgroundColor: '#F0FDF4' }]}
                  onPress={() => setDestination(dest.id)}
                >
                  <Ionicons name={dest.icon} size={16} color={dest.color} />
                  <Text style={[styles.destText, selected && { color: dest.color, fontWeight: '800' }]}>
                    {dest.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Studio Customizer Tabs */}
          <View style={styles.tabsRow}>
            {(
              [
                { id: 'theme', label: 'Templates & Bg', icon: 'color-palette-outline' as const },
                { id: 'type', label: 'Typography', icon: 'text-outline' as const },
                { id: 'layout', label: 'Layout & Logo', icon: 'grid-outline' as const },
              ]
            ).map((tab) => {
              const active = studioTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityLabel={tab.label}
                  accessibilityState={{ selected: active }}
                  style={[styles.tabPill, active && styles.tabPillActive]}
                  onPress={() => setStudioTab(tab.id as any)}
                >
                  <Ionicons name={tab.icon} size={15} color={active ? '#FFFFFF' : '#475569'} />
                  <Text style={[styles.tabText, active && { color: '#FFFFFF' }]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {studioTab === 'theme' && (
            <View style={styles.controlCard}>
              <Text style={styles.controlHeading}>Premium Templates</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {Object.values(SHARE_TEMPLATES).map((tpl) => {
                  const selected = config.templateId === tpl.id;
                  return (
                    <TouchableOpacity
                      key={tpl.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Template ${tpl.label}`}
                      accessibilityState={{ selected }}
                      style={[
                        styles.tplChip,
                        { backgroundColor: tpl.paperColor, borderColor: selected ? '#D4AF37' : '#CBD5E1' },
                        selected && { borderWidth: 2.5 },
                      ]}
                      onPress={() => handleSelectTemplate(tpl.id)}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '800', color: tpl.textColor }}>{tpl.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={styles.controlHeading}>Background Color</Text>
              <View style={styles.swatchRow}>
                {SHARE_BG_SWATCHES.map((swatch) => (
                  <TouchableOpacity
                    key={swatch}
                    accessibilityRole="radio"
                    accessibilityLabel={`Background color ${swatch}`}
                    accessibilityState={{ selected: config.backgroundColor === swatch }}
                    style={[
                      styles.swatch,
                      { backgroundColor: swatch },
                      config.backgroundColor === swatch && styles.swatchActive,
                    ]}
                    onPress={() => setConfig((p) => ({ ...p, backgroundColor: swatch }))}
                  />
                ))}
              </View>

              <Text style={styles.controlHeading}>Islamic Pattern Style</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { id: 'arabesque', label: 'Arabesque' },
                    { id: 'geometric_star', label: 'Star Motif' },
                    { id: 'arch', label: 'Mihrab Arch' },
                    { id: 'minimal', label: 'Minimal' },
                  ] as { id: SharePatternStyle; label: string }[]
                ).map((pat) => {
                  const active = config.patternStyle === pat.id;
                  return (
                    <TouchableOpacity
                      key={pat.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Pattern style ${pat.label}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                      onPress={() => setConfig((p) => ({ ...p, patternStyle: pat.id }))}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>{pat.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Background Artwork Pattern</Text>
                <Switch
                  accessibilityLabel="Background artwork pattern"
                  value={config.backgroundImageTint}
                  onValueChange={(v) => setConfig((p) => ({ ...p, backgroundImageTint: v }))}
                  trackColor={{ true: '#005F46' }}
                />
              </View>
            </View>
          )}

          {studioTab === 'type' && (
            <View style={styles.controlCard}>
              <Text style={styles.controlHeading}>Font Family</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { id: 'arabic_naskh', label: 'Naskh' },
                    { id: 'serif', label: 'Classic Serif' },
                    { id: 'sans', label: 'Modern Sans' },
                  ] as { id: ShareFontFamily; label: string }[]
                ).map((f) => {
                  const active = config.fontFamily === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Font family ${f.label}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                      onPress={() => setConfig((p) => ({ ...p, fontFamily: f.id }))}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>{f.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.controlHeading}>Font Size</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { id: 'sm', label: 'Small' },
                    { id: 'md', label: 'Medium' },
                    { id: 'lg', label: 'Large' },
                  ] as { id: ShareFontSize; label: string }[]
                ).map((s) => {
                  const active = config.fontSize === s.id;
                  return (
                    <TouchableOpacity
                      key={s.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Font size ${s.label}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                      onPress={() => setConfig((p) => ({ ...p, fontSize: s.id }))}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>{s.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.controlHeading}>Text Alignment</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { id: 'center', label: 'Center' },
                    { id: 'right', label: 'Right (RTL)' },
                    { id: 'left', label: 'Left (LTR)' },
                  ] as { id: ShareTextAlignment; label: string }[]
                ).map((a) => {
                  const active = config.textAlignment === a.id;
                  return (
                    <TouchableOpacity
                      key={a.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Text alignment ${a.label}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                      onPress={() => setConfig((p) => ({ ...p, textAlignment: a.id }))}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>{a.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.controlHeading}>Text Color</Text>
              <View style={styles.swatchRow}>
                {SHARE_TEXT_SWATCHES.map((swatch) => (
                  <TouchableOpacity
                    key={swatch}
                    accessibilityRole="radio"
                    accessibilityLabel={`Text color ${swatch}`}
                    accessibilityState={{ selected: config.textColor === swatch }}
                    style={[
                      styles.swatch,
                      { backgroundColor: swatch },
                      config.textColor === swatch && styles.swatchActive,
                    ]}
                    onPress={() => setConfig((p) => ({ ...p, textColor: swatch }))}
                  />
                ))}
              </View>
            </View>
          )}

          {studioTab === 'layout' && (
            <View style={styles.controlCard}>
              <Text style={styles.controlHeading}>Card Layout Style</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { id: 'framed_classic', label: 'Classic Framed' },
                    { id: 'minimal_card', label: 'Minimal Card' },
                    { id: 'banner_header', label: 'Banner Header' },
                  ] as { id: ShareLayoutStyle; label: string }[]
                ).map((l) => {
                  const active = config.layoutStyle === l.id;
                  return (
                    <TouchableOpacity
                      key={l.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Card layout ${l.label}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                      onPress={() => setConfig((p) => ({ ...p, layoutStyle: l.id }))}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>{l.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.controlHeading}>SUFFAH Logo Position</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { id: 'top_center', label: 'Top Center' },
                    { id: 'top_left', label: 'Top Left' },
                    { id: 'top_right', label: 'Top Right' },
                    { id: 'bottom_center', label: 'Bottom Center' },
                  ] as { id: ShareLogoPosition; label: string }[]
                ).map((lp) => {
                  const active = config.logoPosition === lp.id;
                  return (
                    <TouchableOpacity
                      key={lp.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`Logo position ${lp.label}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.optionChip, active && styles.optionChipActive]}
                      onPress={() => setConfig((p) => ({ ...p, logoPosition: lp.id }))}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>{lp.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Borders & Islamic Ornaments</Text>
                <Switch
                  accessibilityLabel="Borders and Islamic ornaments"
                  value={config.showBorderAndOrnaments}
                  onValueChange={(v) => setConfig((p) => ({ ...p, showBorderAndOrnaments: v }))}
                  trackColor={{ true: '#005F46' }}
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Show Attribution & Madrasa Seal</Text>
                <Switch
                  accessibilityLabel="Show attribution and madrasa seal"
                  value={config.showAttribution}
                  onValueChange={(v) => setConfig((p) => ({ ...p, showAttribution: v }))}
                  trackColor={{ true: '#005F46' }}
                />
              </View>
            </View>
          )}
        </ScrollView>

        {/* Sticky Export Bar */}
        <View style={styles.actionFooter}>
          <TouchableOpacity
            style={styles.textShareBtn}
            accessibilityRole="button"
            accessibilityLabel="Share as formatted text"
            accessibilityState={{ disabled: sharingText, busy: sharingText }}
            onPress={() => void handleShareText()}
            disabled={sharingText}
          >
            <Ionicons name="document-text-outline" size={18} color="#005F46" />
            <Text style={styles.textShareLabel}>{sharingText ? 'Sharing...' : 'Share Text'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.pngShareBtn}
            accessibilityRole="button"
            accessibilityLabel="Share as high-resolution PNG image"
            accessibilityState={{ disabled: exportingImage, busy: exportingImage }}
            onPress={handleSharePng}
            disabled={exportingImage}
          >
            {exportingImage ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="image-outline" size={18} color="#FFFFFF" />
            )}
            <Text style={styles.pngShareLabel}>
              {exportingImage ? 'Generating PNG...' : 'Share High-Res PNG'}
            </Text>
          </TouchableOpacity>
        </View>

        <OffscreenPngRasterizer
          job={pngJob}
          onSuccess={async (dataUrl) => {
            setPngJob(null);
            try {
              await shareStudioPngDataUrl(dataUrl, payload, config, orgName);
            } catch (err: any) {
              if (!String(err?.message || '').toLowerCase().includes('cancel')) {
                Alert.alert('Export Notice', 'Could not share PNG file on this device.');
              }
            } finally {
              setExportingImage(false);
            }
          }}
          onError={(errMsg) => {
            setPngJob(null);
            setExportingImage(false);
            Alert.alert('PNG Render Failed', errMsg || 'Unable to generate PNG image.');
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAF6EE' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  headerSub: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
  },
  resetBtnText: { fontSize: 12, fontWeight: '700', color: '#005F46' },
  scrollBody: { padding: 14, paddingBottom: 28, gap: 12 },
  previewCard: {
    borderRadius: 20,
    padding: 18,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
    gap: 8,
  },
  patternTag: {
    alignSelf: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
  },
  patternTagText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  previewBanner: {
    width: '100%',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  previewBannerText: { fontSize: 11.5, fontWeight: '800' },
  logoRow: { width: '100%', flexDirection: 'row', alignItems: 'center' },
  previewLogo: { width: 46, height: 46 },
  previewBadge: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1.5 },
  previewTitle: { fontWeight: '800', textAlign: 'center' },
  previewSubtitle: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  ornamentDivider: { width: 110, height: 2, borderRadius: 1, marginVertical: 4, opacity: 0.6 },
  previewArabic: { width: '100%', fontWeight: '700', lineHeight: 34 },
  previewUrdu: { width: '100%', fontWeight: '600', lineHeight: 24 },
  previewEnglish: { width: '100%', lineHeight: 20 },
  previewFooter: {
    width: '100%',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    alignItems: 'center',
    gap: 2,
  },
  previewAttr: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  previewOrgFooter: { fontSize: 10.5, fontWeight: '600', textAlign: 'center' },
  sectionLabel: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 0.7 },
  destRow: { gap: 8, paddingVertical: 2 },
  destPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1.2,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  destText: { fontSize: 12.5, fontWeight: '600', color: '#334155' },
  tabsRow: { flexDirection: 'row', gap: 8 },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  tabPillActive: { backgroundColor: '#005F46' },
  tabText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  controlCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  controlHeading: { fontSize: 12, fontWeight: '800', color: '#334155', marginTop: 2 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tplChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  swatchActive: { borderColor: '#C6A15B', borderWidth: 3 },
  optionChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  optionChipActive: { backgroundColor: '#005F46' },
  optionText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  optionTextActive: { color: '#FFFFFF' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  switchLabel: { fontSize: 13.5, fontWeight: '600', color: '#1E293B' },
  actionFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  textShareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#005F46',
    backgroundColor: '#ECFDF5',
  },
  textShareLabel: { fontSize: 14, fontWeight: '800', color: '#005F46' },
  pngShareBtn: {
    flex: 1.35,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#005F46',
  },
  pngShareLabel: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
});
