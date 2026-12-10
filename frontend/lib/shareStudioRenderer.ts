import { Linking, Platform, Share } from 'react-native';
import { MSLB_LOGO_BASE64 } from './mslbLogoBase64';
import { sharePngBase64File } from './canvasPngExport';
import { MADRASA_WEBSITE_DISPLAY, MADRASA_WEBSITE_URL, PLAY_STORE_WEB_URL } from './links';
import { DEFAULT_ORGANIZATION_NAME } from './tenantContext';

export type ShareContentType =
  | 'quran'
  | 'hadith'
  | 'dua'
  | 'educational'
  | 'course'
  | 'achievement'
  | 'quiz_result'
  | 'certificate'
  | 'general';

export interface ShareStudioPayload {
  contentType: ShareContentType;
  title: string;
  subtitle?: string;
  arabicText?: string;
  urduText?: string;
  englishText?: string;
  attribution?: string;
  badgeText?: string;
  shareTitle?: string;
  plainTextFallback?: string;
}

export type ShareTemplateId =
  | 'emerald_sanad'
  | 'warm_ivory'
  | 'midnight_noor'
  | 'royal_gold'
  | 'modern_card';

export type SharePatternStyle = 'arabesque' | 'geometric_star' | 'arch' | 'minimal';
export type ShareFontFamily = 'arabic_naskh' | 'serif' | 'sans';
export type ShareFontSize = 'sm' | 'md' | 'lg';
export type ShareTextAlignment = 'center' | 'right' | 'left';
export type ShareLayoutStyle = 'framed_classic' | 'minimal_card' | 'banner_header';
export type ShareLogoPosition = 'top_center' | 'top_left' | 'top_right' | 'bottom_center';
export type ShareDestination = 'system' | 'whatsapp' | 'instagram' | 'facebook' | 'telegram';

export interface ShareCustomization {
  templateId: ShareTemplateId;
  backgroundColor: string;
  backgroundImageTint: boolean;
  patternStyle: SharePatternStyle;
  fontFamily: ShareFontFamily;
  fontSize: ShareFontSize;
  textColor: string;
  textAlignment: ShareTextAlignment;
  layoutStyle: ShareLayoutStyle;
  logoPosition: ShareLogoPosition;
  showBorderAndOrnaments: boolean;
  showAttribution: boolean;
}

export interface ShareTemplatePreset {
  id: ShareTemplateId;
  label: string;
  paperColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  borderColor: string;
  headerBg: string;
  headerText: string;
}

export const SHARE_TEMPLATES: Record<ShareTemplateId, ShareTemplatePreset> = {
  emerald_sanad: {
    id: 'emerald_sanad',
    label: 'Emerald',
    paperColor: '#043C32',
    accentColor: '#D4AF37',
    textColor: '#FFFFFF',
    mutedColor: '#D1FAE5',
    borderColor: '#C6A15B',
    headerBg: '#022A23',
    headerText: '#F8DF9C',
  },
  warm_ivory: {
    id: 'warm_ivory',
    label: 'Ivory Parchment',
    paperColor: '#FBF7EE',
    accentColor: '#B8860B',
    textColor: '#132A22',
    mutedColor: '#4B5E57',
    borderColor: '#C6A15B',
    headerBg: '#005F46',
    headerText: '#FFFFFF',
  },
  midnight_noor: {
    id: 'midnight_noor',
    label: 'Midnight Noor',
    paperColor: '#0F1B33',
    accentColor: '#E0B96B',
    textColor: '#F8FAFC',
    mutedColor: '#CBD5E1',
    borderColor: '#E0B96B',
    headerBg: '#091122',
    headerText: '#FDE68A',
  },
  royal_gold: {
    id: 'royal_gold',
    label: 'Royal Gold',
    paperColor: '#FFFDF7',
    accentColor: '#8B6508',
    textColor: '#292524',
    mutedColor: '#57534E',
    borderColor: '#D4AF37',
    headerBg: '#8B6508',
    headerText: '#FFFDF7',
  },
  modern_card: {
    id: 'modern_card',
    label: 'Clean White',
    paperColor: '#FFFFFF',
    accentColor: '#005F46',
    textColor: '#0F172A',
    mutedColor: '#475569',
    borderColor: '#005F46',
    headerBg: '#ECFDF5',
    headerText: '#065F46',
  },
};

export const SHARE_BG_SWATCHES = [
  '#043C32',
  '#FBF7EE',
  '#0F1B33',
  '#1F2E23',
  '#FFFFFF',
  '#F5EFE6',
  '#2D1B2E',
];

export const SHARE_TEXT_SWATCHES = [
  '#FFFFFF',
  '#132A22',
  '#0F172A',
  '#F8DF9C',
  '#065F46',
  '#334155',
];

export const DEFAULT_SHARE_CUSTOMIZATION: ShareCustomization = {
  templateId: 'warm_ivory',
  backgroundColor: SHARE_TEMPLATES.warm_ivory.paperColor,
  backgroundImageTint: true,
  patternStyle: 'arabesque',
  fontFamily: 'arabic_naskh',
  fontSize: 'md',
  textColor: SHARE_TEMPLATES.warm_ivory.textColor,
  textAlignment: 'center',
  layoutStyle: 'framed_classic',
  logoPosition: 'top_center',
  showBorderAndOrnaments: true,
  showAttribution: true,
};

const RTL_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function containsRtlText(text: string): boolean {
  return RTL_REGEX.test(text);
}

export function escapeSvgXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function wrapTextLines(text: string, maxChars: number, maxLines: number): string[] {
  const cleanParagraphs = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const para of cleanParagraphs) {
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if ((current + ' ' + word).length <= maxChars) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
        if (lines.length >= maxLines) break;
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (cleanParagraphs.join(' ').length > lines.join(' ').length && last.length > 3) {
      lines[maxLines - 1] = last.slice(0, Math.max(3, maxChars - 3)) + '...';
    }
  }
  return lines;
}

export function formatSharePlainText(
  payload: ShareStudioPayload,
  includeAttribution = true,
  orgName = DEFAULT_ORGANIZATION_NAME
): string {
  if (payload.plainTextFallback && includeAttribution) {
    return payload.plainTextFallback;
  }

  const parts: string[] = [];
  if (payload.badgeText) parts.push(`✦ ${payload.badgeText} ✦`);
  if (payload.title) parts.push(payload.title);
  if (payload.subtitle) parts.push(payload.subtitle);
  if (payload.arabicText) parts.push(`\n${payload.arabicText}`);
  if (payload.urduText) parts.push(`\n${payload.urduText}`);
  if (payload.englishText) parts.push(`\n${payload.englishText}`);

  if (includeAttribution) {
    const sourceLine = payload.attribution
      ? `— ${payload.attribution}\n🕌 Shared via ${orgName} (SUFFAH)\n🌐 ${MADRASA_WEBSITE_URL}\n📲 App: ${PLAY_STORE_WEB_URL}`
      : `🕌 Shared via ${orgName} (SUFFAH)\n🌐 ${MADRASA_WEBSITE_URL}\n📲 App: ${PLAY_STORE_WEB_URL}`;
    parts.push(`\n${sourceLine}`);
  }

  return parts.join('\n').trim();
}

function getSvgFontStack(fontFamily: ShareFontFamily): string {
  if (fontFamily === 'sans') {
    return "'Segoe UI', 'Noto Sans Arabic', 'Helvetica Neue', Arial, sans-serif";
  }
  if (fontFamily === 'arabic_naskh') {
    return "'Amiri', 'Noto Naskh Arabic', 'Scheherazade New', Georgia, serif";
  }
  return "Georgia, 'Noto Naskh Arabic', 'Times New Roman', serif";
}

function getTextXAndAnchor(
  alignment: ShareTextAlignment,
  canvasWidth = 1080,
  padX = 104
): { x: number; anchor: 'start' | 'middle' | 'end' } {
  if (alignment === 'left') return { x: padX, anchor: 'start' };
  if (alignment === 'right') return { x: canvasWidth - padX, anchor: 'end' };
  return { x: canvasWidth / 2, anchor: 'middle' };
}

function buildPatternDefsAndLayer(
  pattern: SharePatternStyle,
  accentColor: string,
  enabled: boolean
): string {
  if (!enabled || pattern === 'minimal') return '';
  if (pattern === 'geometric_star') {
    return `
      <defs>
        <pattern id="suffah-geo" width="120" height="120" patternUnits="userSpaceOnUse">
          <polygon points="60,12 74,46 108,60 74,74 60,108 46,74 12,60 46,46"
            fill="none" stroke="${accentColor}" stroke-width="1.4" opacity="0.16" />
          <rect x="30" y="30" width="60" height="60"
            fill="none" stroke="${accentColor}" stroke-width="1" opacity="0.11" transform="rotate(45 60 60)" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="1080" height="1350" fill="url(#suffah-geo)" />
    `;
  }
  if (pattern === 'arch') {
    return `
      <path d="M90 1260 L90 290 C90 150 320 90 540 90 C760 90 990 150 990 290 L990 1260 Z"
        fill="none" stroke="${accentColor}" stroke-width="2.5" opacity="0.18" />
      <path d="M120 1230 L120 310 C120 190 340 130 540 130 C740 130 960 190 960 310 L960 1230 Z"
        fill="none" stroke="${accentColor}" stroke-width="1.2" stroke-dasharray="10 8" opacity="0.22" />
    `;
  }
  // arabesque default
  return `
    <defs>
      <pattern id="suffah-arabesque" width="96" height="96" patternUnits="userSpaceOnUse">
        <circle cx="48" cy="48" r="34" fill="none" stroke="${accentColor}" stroke-width="1.2" opacity="0.12" />
        <circle cx="0" cy="0" r="24" fill="none" stroke="${accentColor}" stroke-width="1" opacity="0.1" />
        <circle cx="96" cy="96" r="24" fill="none" stroke="${accentColor}" stroke-width="1" opacity="0.1" />
      </pattern>
    </defs>
    <rect x="0" y="0" width="1080" height="1350" fill="url(#suffah-arabesque)" />
  `;
}

/**
 * Generates a high-resolution 1080x1350 pure SVG card with official SUFFAH branding,
 * customizable Islamic geometry, typography, RTL/LTR scripts, and layout styles.
 */
export function buildShareStudioSvg(
  payload: ShareStudioPayload,
  config: ShareCustomization,
  orgName = DEFAULT_ORGANIZATION_NAME,
  orgArabic = 'صفّہ اسلامک ایپ',
  options?: { isDefaultOrg?: boolean; logoUrl?: string }
): string {
  const preset = SHARE_TEMPLATES[config.templateId] || SHARE_TEMPLATES.warm_ivory;
  const bg = config.backgroundColor || preset.paperColor;
  const fg = config.textColor || preset.textColor;
  const accent = preset.accentColor;
  const muted = fg === '#FFFFFF' || fg === '#F8FAFC' || fg === '#F8DF9C'
    ? 'rgba(255,255,255,0.78)'
    : preset.mutedColor;
  const fontStack = getSvgFontStack(config.fontFamily);
  const scaleFactor = config.fontSize === 'sm' ? 0.88 : config.fontSize === 'lg' ? 1.14 : 1;

  const width = 1080;
  const height = 1350;
  const { x: alignX, anchor } = getTextXAndAnchor(config.textAlignment, width, 116);

  const logoSize = 94;
  let logoX = (width - logoSize) / 2;
  let logoY = 88;
  if (config.logoPosition === 'top_left') {
    logoX = 104;
    logoY = 84;
  } else if (config.logoPosition === 'top_right') {
    logoX = width - 104 - logoSize;
    logoY = 84;
  } else if (config.logoPosition === 'bottom_center') {
    logoX = (width - logoSize) / 2;
    logoY = height - 210;
  }

  const borderLayer = config.showBorderAndOrnaments
    ? `
      <rect x="34" y="34" width="${width - 68}" height="${height - 68}" rx="28" fill="none" stroke="${preset.borderColor}" stroke-width="5" opacity="0.85" />
      <rect x="52" y="52" width="${width - 104}" height="${height - 104}" rx="20" fill="none" stroke="${accent}" stroke-width="1.8" opacity="0.55" />
      <path d="M52 110 L52 52 L110 52" fill="none" stroke="${accent}" stroke-width="5" />
      <path d="M${width - 110} 52 L${width - 52} 52 L${width - 52} 110" fill="none" stroke="${accent}" stroke-width="5" />
      <path d="M52 ${height - 110} L52 ${height - 52} L110 ${height - 52}" fill="none" stroke="${accent}" stroke-width="5" />
      <path d="M${width - 110} ${height - 52} L${width - 52} ${height - 52} L${width - 52} ${height - 110}" fill="none" stroke="${accent}" stroke-width="5" />
    `
    : '';

  const bannerHeader =
    config.layoutStyle === 'banner_header'
      ? `<rect x="54" y="54" width="${width - 108}" height="210" rx="18" fill="${preset.headerBg}" />`
      : '';

  const titleColor = config.layoutStyle === 'banner_header' ? preset.headerText : accent;
  let cursorY = config.logoPosition === 'bottom_center' ? 140 : 226;

  if (config.layoutStyle === 'banner_header' && config.logoPosition === 'bottom_center') {
    cursorY = 128;
  }

  const elements: string[] = [];

  if (payload.badgeText) {
    elements.push(
      `<text x="${width / 2}" y="${cursorY}" text-anchor="middle" font-family="${fontStack}" font-size="${Math.round(
        22 * scaleFactor
      )}" font-weight="700" letter-spacing="3" fill="${titleColor}">${escapeSvgXml(
        payload.badgeText.toUpperCase()
      )}</text>`
    );
    cursorY += 48;
  }

  const titleLines = wrapTextLines(payload.title, 34, 2);
  titleLines.forEach((line) => {
    const isRtl = containsRtlText(line);
    elements.push(
      `<text x="${width / 2}" y="${cursorY}" text-anchor="middle" ${
        isRtl ? 'direction="rtl" unicode-bidi="embed"' : ''
      } font-family="${fontStack}" font-size="${Math.round(
        38 * scaleFactor
      )}" font-weight="800" fill="${
        config.layoutStyle === 'banner_header' && cursorY < 264 ? preset.headerText : fg
      }">${escapeSvgXml(line)}</text>`
    );
    cursorY += Math.round(48 * scaleFactor);
  });

  if (payload.subtitle) {
    elements.push(
      `<text x="${width / 2}" y="${cursorY}" text-anchor="middle" font-family="${fontStack}" font-size="${Math.round(
        24 * scaleFactor
      )}" font-weight="600" fill="${muted}">${escapeSvgXml(payload.subtitle)}</text>`
    );
    cursorY += 38;
  }

  cursorY = Math.max(cursorY + 20, config.layoutStyle === 'banner_header' ? 316 : cursorY + 18);

  if (config.showBorderAndOrnaments) {
    elements.push(
      `<line x1="220" y1="${cursorY}" x2="${width - 220}" y2="${cursorY}" stroke="${accent}" stroke-width="2" opacity="0.45" />`
    );
    cursorY += 48;
  }

  if (payload.arabicText) {
    const arabicLines = wrapTextLines(payload.arabicText, 30, 5);
    const arX = config.textAlignment === 'left' ? 116 : config.textAlignment === 'right' ? width - 116 : width / 2;
    const arAnchor = config.textAlignment === 'left' ? 'start' : config.textAlignment === 'right' ? 'end' : 'middle';
    arabicLines.forEach((line) => {
      elements.push(
        `<text x="${arX}" y="${cursorY}" text-anchor="${arAnchor}" direction="rtl" unicode-bidi="embed" font-family="'Amiri', 'Noto Naskh Arabic', Georgia, serif" font-size="${Math.round(
          42 * scaleFactor
        )}" font-weight="700" fill="${fg}">${escapeSvgXml(line)}</text>`
      );
      cursorY += Math.round(62 * scaleFactor);
    });
    cursorY += 18;
  }

  if (payload.urduText) {
    const urduLines = wrapTextLines(payload.urduText, 40, 5);
    urduLines.forEach((line) => {
      const isRtl = containsRtlText(line);
      elements.push(
        `<text x="${alignX}" y="${cursorY}" text-anchor="${anchor}" ${
          isRtl ? 'direction="rtl" unicode-bidi="embed"' : ''
        } font-family="${fontStack}" font-size="${Math.round(
          30 * scaleFactor
        )}" font-weight="600" fill="${fg}">${escapeSvgXml(line)}</text>`
      );
      cursorY += Math.round(46 * scaleFactor);
    });
    cursorY += 16;
  }

  if (payload.englishText) {
    const enLines = wrapTextLines(payload.englishText, 46, 5);
    enLines.forEach((line) => {
      elements.push(
        `<text x="${alignX}" y="${cursorY}" text-anchor="${anchor}" font-family="${fontStack}" font-size="${Math.round(
          27 * scaleFactor
        )}" font-weight="500" fill="${muted}">${escapeSvgXml(line)}</text>`
      );
      cursorY += Math.round(38 * scaleFactor);
    });
  }

  const isDefaultOrg = options?.isDefaultOrg ?? orgName === DEFAULT_ORGANIZATION_NAME;
  const monogram = escapeSvgXml((orgName || 'S').trim().charAt(0).toUpperCase() || 'S');
  const logoElement = isDefaultOrg
    ? `<image href="${MSLB_LOGO_BASE64}" x="${logoX}" y="${logoY}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid meet" />`
    : options?.logoUrl && /^https?:\/\//i.test(options.logoUrl.trim())
      ? `<image href="${escapeSvgXml(options.logoUrl.trim())}" x="${logoX}" y="${logoY}" width="${logoSize}" height="${logoSize}" preserveAspectRatio="xMidYMid slice" />`
      : `<g>
          <circle cx="${logoX + logoSize / 2}" cy="${logoY + logoSize / 2}" r="${logoSize / 2 - 2}" fill="${accent}" opacity="0.16" stroke="${accent}" stroke-width="3" />
          <text x="${logoX + logoSize / 2}" y="${logoY + logoSize / 2 + 14}" text-anchor="middle" font-family="${fontStack}" font-size="42" font-weight="800" fill="${accent}">${monogram}</text>
        </g>`;

  const footerY = config.logoPosition === 'bottom_center' ? height - 255 : height - 135;
  const attributionLayer = config.showAttribution
    ? `
      <line x1="160" y1="${footerY - 38}" x2="${width - 160}" y2="${footerY - 38}" stroke="${accent}" stroke-width="1.5" opacity="0.35" />
      ${
        payload.attribution
          ? `<text x="${width / 2}" y="${footerY}" text-anchor="middle" font-family="${fontStack}" font-size="22" font-weight="700" fill="${accent}">— ${escapeSvgXml(
              payload.attribution
            )}</text>`
          : ''
      }
      <text x="${width / 2}" y="${footerY + 34}" text-anchor="middle" font-family="${fontStack}" font-size="20" font-weight="600" fill="${muted}">${escapeSvgXml(
        orgName
      )} • ${escapeSvgXml(orgArabic)} • ${MADRASA_WEBSITE_DISPLAY}</text>
    `
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect x="0" y="0" width="${width}" height="${height}" fill="${bg}" />
    ${buildPatternDefsAndLayer(config.patternStyle, accent, config.backgroundImageTint)}
    ${bannerHeader}
    ${borderLayer}
    ${logoElement}
    ${elements.join('\n')}
    ${attributionLayer}
  </svg>`;
}

export async function shareStudioTextToDestination(
  payload: ShareStudioPayload,
  config: ShareCustomization,
  destination: ShareDestination,
  orgName = DEFAULT_ORGANIZATION_NAME
): Promise<void> {
  const message = formatSharePlainText(payload, config.showAttribution, orgName);
  const title = payload.shareTitle || payload.title || orgName;
  const encoded = encodeURIComponent(message);

  if (destination === 'whatsapp') {
    const waScheme = `whatsapp://send?text=${encoded}`;
    try {
      const supported = await Linking.canOpenURL(waScheme);
      if (supported) {
        await Linking.openURL(waScheme);
        return;
      }
    } catch {}
    await Linking.openURL(`https://wa.me/?text=${encoded}`).catch(async () => {
      await Share.share({ message, title });
    });
    return;
  }

  if (destination === 'telegram') {
    const tgScheme = `tg://msg?text=${encoded}`;
    try {
      const supported = await Linking.canOpenURL(tgScheme);
      if (supported) {
        await Linking.openURL(tgScheme);
        return;
      }
    } catch {}
    await Linking.openURL(`https://t.me/share/url?text=${encoded}`).catch(async () => {
      await Share.share({ message, title });
    });
    return;
  }

  // Instagram, Facebook, and OS native sheet handle share intents cleanly via Share.share
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.share) {
    await navigator.share({ title, text: message });
    return;
  }
  await Share.share({ message, title });
}

export async function shareStudioPngDataUrl(
  pngDataUrl: string,
  payload: ShareStudioPayload,
  config: ShareCustomization,
  orgName = DEFAULT_ORGANIZATION_NAME
): Promise<boolean> {
  const safeSlug = (payload.contentType || 'suffah').replace(/[^a-z0-9_-]/gi, '_');
  const fileName = `Suffah_${safeSlug}_${Date.now()}.png`;
  const fallbackMessage = formatSharePlainText(payload, config.showAttribution, orgName);
  return sharePngBase64File(
    pngDataUrl,
    fileName,
    payload.shareTitle || payload.title || `Share from ${orgName}`,
    fallbackMessage
  );
}
