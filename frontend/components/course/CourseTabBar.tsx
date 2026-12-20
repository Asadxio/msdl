import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '@/theme/designSystem';

export type CourseDetailTab = 'overview' | 'live' | 'audio' | 'curriculum';

const COURSE_TABS: { key: CourseDetailTab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'overview', label: 'Overview', icon: 'book-outline' },
  { key: 'live', label: 'Live & Rec', icon: 'radio-outline' },
  { key: 'audio', label: 'Audio Dars', icon: 'headset-outline' },
  { key: 'curriculum', label: 'Curriculum', icon: 'layers-outline' },
];

export interface CourseTabBarProps {
  activeTab: CourseDetailTab;
  onSelectTab: (tab: CourseDetailTab) => void;
}

export const CourseTabBar = React.memo(function CourseTabBar({
  activeTab,
  onSelectTab,
}: CourseTabBarProps) {
  const { colors, radius } = useDesignTokens();

  return (
    <View
      style={[
        styles.tabBarContainer,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.lg,
        },
      ]}
      accessibilityRole="tablist"
    >
      {COURSE_TABS.map((tab) => {
        const active = activeTab === tab.key;
        return (
          <TouchableOpacity
            key={tab.key}
            style={[
              styles.tabItem,
              {
                borderRadius: radius.md,
                backgroundColor: active ? colors.primary : 'transparent',
              },
            ]}
            onPress={() => onSelectTab(tab.key)}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${tab.label} tab`}
          >
            <Ionicons
              name={tab.icon}
              size={15}
              color={active ? colors.onPrimary : colors.goldText}
            />
            <Text
              style={[
                styles.tabItemText,
                { color: active ? colors.onPrimary : colors.textMain },
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  tabBarContainer: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 4,
    padding: 4,
    borderWidth: 1,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 4,
    minHeight: 44,
  },
  tabItemText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
