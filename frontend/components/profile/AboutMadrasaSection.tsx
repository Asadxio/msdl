import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { COLORS, SPACING } from '@/constants/theme';
import { useToast } from '@/components/ui/ToastProvider';
import { db, functions } from '@/lib/firebase';
import { MADRASA_WEBSITE_URL } from '@/lib/links';
import { DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';

const THEME = COLORS;

export type AboutMadrasaSectionProps = {
  aboutMadrasa: string;
  madrasaName: string;
  madrasaWebsite?: string;
  activeOrgId?: string;
  isAdmin: boolean;
  onSaved: (aboutMadrasa: string) => void;
  SectionCardComponent: React.ComponentType<{
    title: string;
    icon: string;
    children: React.ReactNode;
  }>;
  styles: Record<string, any>;
};

export const AboutMadrasaSection = React.memo(function AboutMadrasaSection({
  aboutMadrasa,
  madrasaName,
  madrasaWebsite,
  activeOrgId,
  isAdmin,
  onSaved,
  SectionCardComponent,
  styles,
}: AboutMadrasaSectionProps) {
  const { showToast } = useToast();
  const [aboutDraft, setAboutDraft] = useState(aboutMadrasa);
  const [aboutError, setAboutError] = useState('');
  const [savingAbout, setSavingAbout] = useState(false);
  const [focused, setFocused] = useState(false);
  const [serverChangedWhileEditing, setServerChangedWhileEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const editingRef = useRef(false);
  const latestServerAboutRef = useRef(aboutMadrasa);

  useEffect(() => {
    const serverValueChanged = aboutMadrasa !== latestServerAboutRef.current;
    if (serverValueChanged) {
      latestServerAboutRef.current = aboutMadrasa;
    }

    if (editingRef.current) {
      if (serverValueChanged) {
        setServerChangedWhileEditing(true);
      }
      return;
    }

    setAboutDraft(aboutMadrasa);
    setServerChangedWhileEditing(false);
  }, [aboutMadrasa]);

  const saveAboutMadrasa = async () => {
    if (!isAdmin || savingAbout) return;
    const cleanedAbout = aboutDraft.trim();
    if (serverChangedWhileEditing && cleanedAbout !== latestServerAboutRef.current.trim()) {
      const message = 'About content changed on the server while you were editing. Review the latest displayed value before saving again.';
      setAboutError(message);
      Alert.alert('Refresh Required', message);
      return;
    }
    setAboutError('');
    setSavingAbout(true);
    const targetOrgId = activeOrgId || DEFAULT_ORGANIZATION_ID;
    try {
      try {
        const updateCall = httpsCallable(functions, 'updateOrganizationSettings');
        await updateCall({
          organization_id: targetOrgId,
          about_madrasa: cleanedAbout,
        });
      } catch (fnErr) {
        console.warn('[About] updateOrganizationSettings failed, direct write fallback:', fnErr);
        await setDoc(doc(db, 'organizations', targetOrgId), {
          about_madrasa: cleanedAbout,
          updated_at: serverTimestamp(),
        }, { merge: true });
      }

      if (targetOrgId === DEFAULT_ORGANIZATION_ID) {
        const settingsRef = doc(db, 'app_settings', 'platform');
        await setDoc(settingsRef, {
          profile: { about_madrasa: cleanedAbout },
          updated_at: serverTimestamp(),
        }, { merge: true });
      }

      latestServerAboutRef.current = cleanedAbout;
      setServerChangedWhileEditing(false);
      onSaved(cleanedAbout);
      setAboutDraft(cleanedAbout);
      showToast({ type: 'success', message: 'About Our Madrasa updated.' });
    } catch (error: any) {
      console.error('[About] saveAboutMadrasa ERROR', error);
      const message = error?.message || 'Could not save About Our Madrasa content. Please check your connection and try again.';
      setAboutError(message);
      Alert.alert('Save failed', message);
    } finally {
      setSavingAbout(false);
    }
  };

  const hasContent = Boolean(aboutMadrasa && aboutMadrasa.trim().length > 0);
  const websiteUrl = madrasaWebsite?.trim() || (activeOrgId === DEFAULT_ORGANIZATION_ID ? MADRASA_WEBSITE_URL : '');

  return (
    <SectionCardComponent title="About Our Madrasa" icon="leaf-outline">
      <View style={{ marginBottom: 8 }}>
        {hasContent ? (
          <>
            <Text style={[styles.bodyText, { lineHeight: 22 }]} numberOfLines={expanded ? undefined : 4}>
              {aboutMadrasa}
            </Text>
            <TouchableOpacity
              onPress={() => setExpanded(!expanded)}
              style={styles.readMoreBtn}
              accessibilityRole="button"
              accessibilityLabel={expanded ? 'Read Less' : 'Read More'}
            >
              <Text style={styles.readMoreText}>{expanded ? 'Read Less ▲' : 'Read More ▼'}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <View style={{ paddingVertical: SPACING.sm }}>
            <Text style={[styles.bodyText, { lineHeight: 20, color: THEME.textMuted, fontStyle: 'italic' }]}>
              {isAdmin
                ? "No madrasa introduction added yet. As an administrator, you can write and publish your madrasa's details and mission below."
                : `Welcome to ${madrasaName || 'our madrasa'}. Official overview and introduction will be shared here soon by the madrasa administration.`}
            </Text>
          </View>
        )}

        {websiteUrl ? (
          <TouchableOpacity
            style={styles.websiteLinkButton}
            onPress={() => Linking.openURL(websiteUrl)}
            accessibilityRole="button"
            accessibilityLabel="Visit Official Madrasa Website"
          >
            <Ionicons name="globe-outline" size={16} color={THEME.primary} />
            <Text style={styles.websiteLinkButtonText}>Visit Official Website</Text>
            <Ionicons name="open-outline" size={14} color={THEME.primary} />
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.premiumDivider} />
      {isAdmin ? (
        <>
          <Text style={[styles.inputLabel, { marginTop: SPACING.md }]}>Editable About Content</Text>
          <TextInput
            style={[styles.input, styles.aboutTextArea, focused && styles.inputFocused]}
            value={aboutDraft}
            onChangeText={setAboutDraft}
            multiline
            placeholder="Write the complete About Our Madrasa content..."
            placeholderTextColor={THEME.textMuted}
            onFocus={() => {
              editingRef.current = true;
              setFocused(true);
            }}
            onBlur={() => {
              editingRef.current = false;
              setFocused(false);
            }}
          />
          {serverChangedWhileEditing ? (
            <Text style={styles.inputWarning}>
              Latest server content changed while you are editing. Review before saving.
            </Text>
          ) : null}
          {aboutError ? <Text style={styles.inputError}>{aboutError}</Text> : null}
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={saveAboutMadrasa}
            disabled={savingAbout}
            accessibilityRole="button"
            accessibilityLabel="Save About Content"
          >
            <Text style={styles.secondaryBtnText}>{savingAbout ? 'Saving About...' : 'Save About'}</Text>
          </TouchableOpacity>
        </>
      ) : null}
    </SectionCardComponent>
  );
});
