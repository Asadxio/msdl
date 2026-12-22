import { Tabs } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SPACING } from '@/constants/theme';
import { useDesignTokens } from '@/theme/designSystem';
import { SUFFAH_FONT_FAMILIES } from '@/theme/fonts';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID } from '@/lib/tenantContext';
import { buildScopedNotificationQueries } from '@/lib/notificationQueries';
import { useEffect, useState } from 'react';
import { collection, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { stableQueryKey, subscribeDeduped, getListenerMetrics } from '@/lib/queryPerformance';
import { trackPerformanceMetric } from '@/lib/performanceEngine';
import { logFirestoreFailure } from '@/lib/firestoreDebug';

type TabIconName =
  | 'home'
  | 'home-outline'
  | 'book'
  | 'book-outline'
  | 'people'
  | 'people-outline'
  | 'library'
  | 'library-outline'
  | 'information-circle'
  | 'information-circle-outline'
  | 'person'
  | 'person-outline'
  | 'notifications'
  | 'notifications-outline'
  | 'chatbubbles'
  | 'chatbubbles-outline'
  | 'help-circle'
  | 'help-circle-outline'
  | 'calendar'
  | 'calendar-outline'
  | 'stats-chart'
  | 'stats-chart-outline'
  | 'ribbon'
  | 'ribbon-outline'
  | 'radio'
  | 'radio-outline'
  | 'compass'
  | 'compass-outline';

function TabIcon({ name, color, focused, goldColor }: { name: TabIconName; color: string; focused: boolean; goldColor: string }) {
  return (
    <View style={styles.tabIconContainer}>
      <Ionicons name={name} size={21} color={color} />
      {focused ? <View style={[styles.activeIndicator, { backgroundColor: goldColor }]} /> : null}
    </View>
  );
}

export default function TabLayout() {
  const { user, profile } = useAuth();
  const { activeOrgId } = useActiveOrganization();
  const effectiveOrgId = (activeOrgId || profile?.organization_id || DEFAULT_ORGANIZATION_ID).trim();
  const { t } = useLanguage();
  const { colors, isDark } = useDesignTokens();
  const insets = useSafeAreaInsets();
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadChats, setUnreadChats] = useState(0);

  const bottomBarPadding = Platform.OS === 'ios' ? SPACING.lg : (insets.bottom > 0 ? insets.bottom + 4 : 8);
  const bottomBarHeight = Platform.OS === 'ios' ? 86 : (60 + (insets.bottom > 0 ? insets.bottom : 8));

  useEffect(() => {
    if (!user?.uid) {
      setUnreadNotifications(0);
      setUnreadChats(0);
      return;
    }

    const notificationCounts = new Map<string, boolean>();
    const recomputeNotifications = () => {
      setUnreadNotifications(Array.from(notificationCounts.values()).filter(Boolean).length);
    };
    const notifQueries = buildScopedNotificationQueries({
      uid: user.uid,
      role: profile?.role,
      organizationId: effectiveOrgId,
      limitCount: 80,
    });
    const unsubNotifs = notifQueries.map((entry) => {
      const notifKey = stableQueryKey(['tabs_notif', entry.key, user.uid, profile?.role || '', effectiveOrgId]);
      return subscribeDeduped(notifKey, entry.ref as any, (snap) => {
        snap.docChanges().forEach((change) => {
          if (change.type === 'removed') notificationCounts.delete(change.doc.id);
          else {
            const data = change.doc.data() as any;
            const notifOrg = data.organization_id || DEFAULT_ORGANIZATION_ID;
            if (notifOrg === effectiveOrgId) {
              notificationCounts.set(change.doc.id, !data.read?.[user.uid]);
            } else {
              notificationCounts.delete(change.doc.id);
            }
          }
        });
        recomputeNotifications();
      }, (err: unknown) => {
        logFirestoreFailure({ collection: 'notifications', operation: 'listen', query: entry.description }, err);
        setUnreadNotifications(0);
      });
    });

    const chatsQ = effectiveOrgId !== DEFAULT_ORGANIZATION_ID
      ? query(collection(db, 'chats'), where('participants', 'array-contains', user.uid), where('organization_id', '==', effectiveOrgId), limit(200))
      : query(collection(db, 'chats'), where('participants', 'array-contains', user.uid), limit(200));
    const chatsKey = stableQueryKey(['tabs_chats_unread', user.uid, effectiveOrgId]);
    const unsubChats = subscribeDeduped(chatsKey, chatsQ as any, (snap) => {
      let count = 0;
      snap.forEach((d) => {
        const data = d.data() as any;
        const chatOrg = data.organization_id || DEFAULT_ORGANIZATION_ID;
        if (chatOrg !== effectiveOrgId) return;
        count += Number(data.unread_counts?.[user.uid] || 0);
      });
      setUnreadChats(count);
    }, (err: unknown) => {
      logFirestoreFailure({ collection: 'chats', operation: 'listen', query: `where participants array-contains ${user.uid} limit 200` }, err);
      setUnreadChats(0);
    });

    return () => {
      unsubNotifs.forEach((unsubNotif) => unsubNotif());
      unsubChats();
    };
  }, [profile?.role, user?.uid, effectiveOrgId]);

  useEffect(() => {
    if (!__DEV__) return;
    const t = setInterval(() => {
      const m = getListenerMetrics();
      trackPerformanceMetric('listener_metrics', m.active_subscriptions, { keys: m.active_keys, surface: 'tabs_layout' });
    }, 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const total = unreadChats + unreadNotifications;
    Notifications.setBadgeCountAsync(total).catch(() => {});
  }, [unreadChats, unreadNotifications]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: isDark ? colors.goldBright : colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: [
          styles.tabBar,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingBottom: bottomBarPadding,
            height: bottomBarHeight,
          },
        ],
        tabBarLabelStyle: styles.tabLabel,
        tabBarHideOnKeyboard: true,
        lazy: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home', 'Home'),
          tabBarAccessibilityLabel: t('tabs.home', 'Home'),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'home' : 'home-outline'} color={color} focused={focused} goldColor={colors.secondary} />,
        }}
      />
      <Tabs.Screen
        name="courses"
        options={{
          title: t('tabs.learn', 'Learn'),
          tabBarAccessibilityLabel: t('tabs.learn', 'Learn'),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'book' : 'book-outline'} color={color} focused={focused} goldColor={colors.secondary} />,
        }}
      />
      <Tabs.Screen
        name="deen-hub"
        options={{
          title: t('tabs.deenHub', 'Deen Hub'),
          tabBarAccessibilityLabel: t('tabs.deenHub', 'Deen Hub'),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'compass' : 'compass-outline'} color={color} focused={focused} goldColor={colors.secondary} />,
        }}
      />
      <Tabs.Screen
        name="chats"
        options={{
          title: t('tabs.connect', 'Connect'),
          tabBarAccessibilityLabel: t('tabs.connect', 'Connect'),
          tabBarBadge: unreadChats > 0 ? (unreadChats > 99 ? '99+' : unreadChats) : undefined,
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'chatbubbles' : 'chatbubbles-outline'} color={color} focused={focused} goldColor={colors.secondary} />,
        }}
      />
      <Tabs.Screen
        name="about"
        options={{
          title: t('tabs.account', 'Account'),
          tabBarAccessibilityLabel: t('tabs.account', 'Account'),
          tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? 'person' : 'person-outline'} color={color} focused={focused} goldColor={colors.secondary} />,
        }}
      />
      <Tabs.Screen name="live-class" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="teachers" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="library" options={{ href: null }} />
      <Tabs.Screen name="quiz" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="attendance" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="progress" options={{ href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="certificate" options={{ href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E7E4DA',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? SPACING.lg : 8,
    height: Platform.OS === 'ios' ? 86 : 68,
    shadowColor: '#07362E',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 4,
  },
  tabLabel: {
    fontSize: 11,
    fontFamily: SUFFAH_FONT_FAMILIES.sansSemiBold,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginTop: 2,
  },
  tabIconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 48,
  },
  activeIndicator: {
    width: 14,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#C6A15B', // Small gold accent
    marginTop: 3,
  },
});
