import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useDesignTokens } from '@/theme/designSystem';
import { SegmentedControl } from '@/components/ui';

export type RecordingDateFilter = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'older';

export const RECORDING_DATE_FILTERS: { key: RecordingDateFilter; label: string; icon: string }[] = [
  { key: 'all', label: 'All Dates', icon: 'calendar-outline' },
  { key: 'today', label: 'Today', icon: 'today-outline' },
  { key: 'yesterday', label: 'Yesterday', icon: 'time-outline' },
  { key: 'week', label: 'This Week', icon: 'calendar' },
  { key: 'month', label: 'This Month', icon: 'albums-outline' },
  { key: 'older', label: 'Older', icon: 'archive-outline' },
];

export interface RecordingsFilterBarProps {
  search: string;
  onChangeSearch: (value: string) => void;
  courseOptions: { id: string; name: string }[];
  selectedCourseId: string;
  onSelectCourseId: (courseId: string) => void;
  selectedDateFilter: RecordingDateFilter;
  onSelectDateFilter: (filter: RecordingDateFilter) => void;
  sortOrder: 'desc' | 'asc';
  onToggleSortOrder: () => void;
}

export const RecordingsFilterBar = React.memo(function RecordingsFilterBar({
  search,
  onChangeSearch,
  courseOptions,
  selectedCourseId,
  onSelectCourseId,
  selectedDateFilter,
  onSelectDateFilter,
  sortOrder,
  onToggleSortOrder,
}: RecordingsFilterBarProps) {
  const { colors, radius } = useDesignTokens();

  return (
    <View style={[styles.filterArea, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <TextInput
        style={[
          styles.searchInput,
          {
            backgroundColor: colors.surfaceAlt,
            borderColor: colors.border,
            borderRadius: radius.md,
            color: colors.textMain,
          },
        ]}
        placeholder="Search recordings by title, teacher, or course…"
        placeholderTextColor={colors.textMuted}
        value={search}
        onChangeText={onChangeSearch}
        accessibilityLabel="Search recordings"
      />
      {courseOptions.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.courseFilterRow}
        >
          <TouchableOpacity
            style={[
              styles.courseChip,
              {
                backgroundColor: !selectedCourseId ? colors.primary : colors.surfaceAlt,
                borderColor: !selectedCourseId ? colors.primary : colors.border,
                borderRadius: radius.full,
              },
            ]}
            onPress={() => onSelectCourseId('')}
            accessibilityRole="button"
            accessibilityLabel="Filter recordings for all courses"
            accessibilityState={{ selected: !selectedCourseId }}
          >
            <Text style={[styles.courseChipText, { color: !selectedCourseId ? '#FFFFFF' : colors.textMain }]}>
              All
            </Text>
          </TouchableOpacity>
          {courseOptions.map((c) => {
            const active = selectedCourseId === c.id;
            return (
              <TouchableOpacity
                key={c.id}
                style={[
                  styles.courseChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: radius.full,
                  },
                ]}
                onPress={() => onSelectCourseId(c.id)}
                accessibilityRole="button"
                accessibilityLabel={`Filter recordings by course ${c.name || c.id}`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.courseChipText, { color: active ? '#FFFFFF' : colors.textMain }]}>
                  {c.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <View style={styles.subFilterBar}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <SegmentedControl
            testID="recordings-date-segmented"
            accessibilityLabel="Filter recordings by date"
            scrollable
            compact
            value={selectedDateFilter}
            onChange={(val) => onSelectDateFilter(val)}
            options={RECORDING_DATE_FILTERS.map((df) => ({
              value: df.key,
              label: df.label,
              icon: df.icon as keyof typeof Ionicons.glyphMap,
              accessibilityLabel: `Filter recordings by ${df.label || df.key}`,
            }))}
          />
        </View>

        <TouchableOpacity
          style={[
            styles.sortToggleBtn,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderRadius: radius.md },
          ]}
          onPress={onToggleSortOrder}
          accessibilityRole="button"
          accessibilityLabel={`Sort by date: ${sortOrder === 'desc' ? 'newest first' : 'oldest first'}`}
        >
          <Ionicons
            name={sortOrder === 'desc' ? 'arrow-down' : 'arrow-up'}
            size={13}
            color={colors.primary}
          />
          <Text style={[styles.sortToggleText, { color: colors.primary }]}>
            {sortOrder === 'desc' ? 'Newest' : 'Oldest'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  filterArea: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  searchInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  courseFilterRow: { gap: 8, paddingVertical: 2 },
  courseChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  courseChipText: { fontSize: 12, fontWeight: '700' },
  subFilterBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateFilterRow: { gap: 6, alignItems: 'center' },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
  },
  dateChipText: { fontSize: 11.5, fontWeight: '700' },
  sortToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 44,
    paddingVertical: 5,
    borderWidth: 1,
  },
  sortToggleText: { fontSize: 11.5, fontWeight: '800' },
});
