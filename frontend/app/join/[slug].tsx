import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { COLORS, RADIUS, SPACING } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { DEFAULT_ORGANIZATION_ID, DEFAULT_ORGANIZATION_NAME, setActiveOrganizationId } from '@/lib/tenantContext';
import { FLAGSHIP_ORGANIZATION } from '@/lib/organizationDirectory';
import { goBackOrReplace } from '@/lib/navigation';

interface ResolvedCampus {
  id: string;
  name: string;
  slug: string;
  city?: string;
  country?: string;
  tagline?: string;
}

export default function JoinCampusScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { slug } = useLocalSearchParams<{ slug?: string }>();

  const [loading, setLoading] = useState(true);
  const [campus, setCampus] = useState<ResolvedCampus | null>(null);
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    let active = true;
    const rawSlug = decodeURIComponent(String(slug || '')).trim();
    const clean = rawSlug.toLowerCase();

    async function resolveCampus() {
      if (!clean) {
        if (active) {
          setErrorText('Campus invite code missing.');
          setLoading(false);
        }
        return;
      }

      if (clean === 'mslb' || clean === DEFAULT_ORGANIZATION_ID) {
        await setActiveOrganizationId(DEFAULT_ORGANIZATION_ID);
        if (active) {
          setCampus({
            id: DEFAULT_ORGANIZATION_ID,
            name: DEFAULT_ORGANIZATION_NAME,
            slug: 'mslb',
            city: FLAGSHIP_ORGANIZATION.city,
            country: FLAGSHIP_ORGANIZATION.country,
            tagline: FLAGSHIP_ORGANIZATION.tagline,
          });
          setLoading(false);
        }
        return;
      }

      try {
        // 1. Lookup by slug
        const slugSnap = await getDocs(
          query(collection(db, 'organizations'), where('slug', '==', clean), limit(1))
        );
        let foundDoc = slugSnap.docs[0];

        // 2. Fallback lookup directly by org document ID
        if (!foundDoc) {
          const directSnap = await getDoc(doc(db, 'organizations', rawSlug));
          if (directSnap.exists()) {
            foundDoc = directSnap as any;
          }
        }

        if (!foundDoc) {
          if (active) {
            setErrorText(`We could not find an active madrasa matching "${rawSlug}".`);
            setLoading(false);
          }
          return;
        }

        const data = foundDoc.data() as any;
        if (data?.is_demo === true || !['active', 'trial'].includes(String(data?.status || ''))) {
          if (active) {
            setErrorText('This madrasa invite link is currently inactive.');
            setLoading(false);
          }
          return;
        }

        await setActiveOrganizationId(foundDoc.id);
        if (active) {
          setCampus({
            id: foundDoc.id,
            name: data.name || 'Madrasa',
            slug: data.slug || foundDoc.id,
            city: data.city || '',
            country: data.country || '',
            tagline: data.tagline || '',
          });
          setLoading(false);
        }
      } catch {
        if (active) {
          setErrorText('Could not load madrasa invite details. Please select from the directory.');
          setLoading(false);
        }
      }
    }

    void resolveCampus();
    return () => {
      active = false;
    };
  }, [slug]);

  return (
    <View style={[styles.container, { paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 20) }]}>
      <TouchableOpacity style={styles.backBtn} onPress={() => goBackOrReplace(router, '/select-madrasa')} accessibilityRole="button" accessibilityLabel="Back to all madrasas">
        <Ionicons name="arrow-back" size={22} color={COLORS.textMain} />
        <Text style={styles.backText}>All Madrasas</Text>
      </TouchableOpacity>

      <View style={styles.center}>
        {loading ? (
          <View style={styles.card}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Connecting to madrasa workspace...</Text>
          </View>
        ) : campus ? (
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Ionicons name="school" size={32} color={COLORS.primary} />
            </View>
            <Text style={styles.badge}>CAMPUS INVITE LINK</Text>
            <Text style={styles.title}>{campus.name}</Text>
            {(campus.city || campus.country) ? (
              <Text style={styles.location}>{[campus.city, campus.country].filter(Boolean).join(', ')}</Text>
            ) : null}
            {campus.tagline ? <Text style={styles.tagline}>{campus.tagline}</Text> : null}

            {user ? (
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => router.replace('/(tabs)')}
                accessibilityRole="button"
                accessibilityLabel="Open campus dashboard"
              >
                <Ionicons name="enter-outline" size={18} color="#FFFFFF" />
                <Text style={styles.primaryText}>Open Campus Dashboard</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() =>
                    router.push({ pathname: '/auth/signup', params: { orgId: campus.id, orgName: campus.name } })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Create student account for ${campus.name}`}
                >
                  <Ionicons name="person-add" size={18} color="#FFFFFF" />
                  <Text style={styles.primaryText}>Create Student Account</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.teacherBtn}
                  onPress={() =>
                    router.push({
                      pathname: '/auth/signup',
                      params: { orgId: campus.id, orgName: campus.name, mode: 'teacher' },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Join ${campus.name} as teacher`}
                >
                  <Ionicons name="key" size={18} color="#92400E" />
                  <Text style={styles.teacherText}>Join as Teacher (Teacher Code)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.outlineBtn}
                  onPress={() =>
                    router.push({ pathname: '/auth/login', params: { orgId: campus.id, orgName: campus.name } })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Sign in to ${campus.name}`}
                >
                  <Ionicons name="log-in-outline" size={18} color={COLORS.primary} />
                  <Text style={styles.outlineText}>Sign In</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : (
          <View style={styles.card}>
            <Ionicons name="alert-circle-outline" size={44} color="#D97706" style={{ marginBottom: 10 }} />
            <Text style={styles.title}>Invite Link Not Found</Text>
            <Text style={styles.tagline}>{errorText}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => router.replace('/select-madrasa')} accessibilityRole="button" accessibilityLabel="Browse madrasa directory">
              <Ionicons name="search" size={18} color="#FFFFFF" />
              <Text style={styles.primaryText}>Browse Madrasa Directory</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAF9F5', paddingHorizontal: SPACING.lg },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
  backText: { fontSize: 14, fontWeight: '700', color: COLORS.textMain },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.lg,
    padding: 24,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    alignItems: 'center',
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  badge: { fontSize: 11, fontWeight: '800', color: COLORS.primary, letterSpacing: 0.8, marginBottom: 4 },
  title: { fontSize: 20, fontWeight: '800', color: '#17332C', textAlign: 'center', marginBottom: 6 },
  location: { fontSize: 13, fontWeight: '600', color: '#B45309', marginBottom: 6 },
  tagline: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', marginBottom: 18 },
  loadingText: { marginTop: 12, fontSize: 14, fontWeight: '600', color: COLORS.textMuted },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    marginBottom: 10,
  },
  primaryText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  teacherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    marginBottom: 10,
  },
  teacherText: { color: '#92400E', fontWeight: '700', fontSize: 14 },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    backgroundColor: '#F7F5EF',
    borderWidth: 1,
    borderColor: '#E7E4DA',
    paddingVertical: 12,
    borderRadius: RADIUS.md,
  },
  outlineText: { color: COLORS.primary, fontWeight: '700', fontSize: 14 },
});
