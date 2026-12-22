import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '@/constants/theme';

export interface TestimonialDisplayItem {
  id: string;
  user_name: string;
  user_id?: string;
  message: string;
  rating?: number;
  tag?: string;
  verified?: boolean;
  timeAgo?: string;
}

export interface AboutTestimonialsSharedStyles {
  actionLink: StyleProp<TextStyle>;
  bodyText: StyleProp<TextStyle>;
  input: StyleProp<TextStyle>;
  inputFocused: StyleProp<TextStyle>;
  inputLabel: StyleProp<TextStyle>;
  secondaryBtn: StyleProp<ViewStyle>;
  secondaryBtnText: StyleProp<TextStyle>;
  starRowCompact: StyleProp<ViewStyle>;
  subTitle: StyleProp<TextStyle>;
  textArea: StyleProp<TextStyle>;
}

export interface AboutTestimonialsListProps {
  testimonials: TestimonialDisplayItem[];
  testimonialTab: 'all' | 'highest' | 'verified';
  onSelectTab: (tab: 'all' | 'highest' | 'verified') => void;
  isAdmin: boolean;
  orgName?: string;
  currentUserId?: string;
  editingFeedbackId: string | null;
  editingFeedbackRating: number;
  editingFeedbackTag: string;
  editingFeedbackMsg: string;
  savingFeedbackEdit: boolean;
  isEditFocused: boolean;
  onChangeEditingRating: (rating: number) => void;
  onChangeEditingTag: (value: string) => void;
  onChangeEditingMsg: (value: string) => void;
  onFocusEdit: () => void;
  onBlurEdit: () => void;
  onStartEdit: (item: TestimonialDisplayItem) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onDelete: (id: string) => void;
  sharedStyles: AboutTestimonialsSharedStyles;
}

export function AboutTestimonialsList({
  testimonials,
  testimonialTab,
  onSelectTab,
  isAdmin,
  orgName,
  currentUserId,
  editingFeedbackId,
  editingFeedbackRating,
  editingFeedbackTag,
  editingFeedbackMsg,
  savingFeedbackEdit,
  isEditFocused,
  onChangeEditingRating,
  onChangeEditingTag,
  onChangeEditingMsg,
  onFocusEdit,
  onBlurEdit,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  sharedStyles,
}: AboutTestimonialsListProps) {
  return (
    <>
      {/* Testimonial Filter Tabs */}
      <View style={styles.testimonialHeaderRow}>
        <Text style={sharedStyles.subTitle}>Community Testimonials</Text>
        <View style={styles.testimonialFilterChips}>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityLabel={`All testimonials, ${testimonials.length}`}
            accessibilityState={{ selected: testimonialTab === 'all' }}
            style={[styles.filterChip, testimonialTab === 'all' && styles.filterChipActive]}
            onPress={() => onSelectTab('all')}
          >
            <Text style={[styles.filterChipText, testimonialTab === 'all' && styles.filterChipTextActive]}>
              All ({testimonials.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityLabel="5-star testimonials only"
            accessibilityState={{ selected: testimonialTab === 'highest' }}
            style={[styles.filterChip, testimonialTab === 'highest' && styles.filterChipActive]}
            onPress={() => onSelectTab('highest')}
          >
            <Text style={[styles.filterChipText, testimonialTab === 'highest' && styles.filterChipTextActive]}>
              ★ 5-Star
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Testimonials Cards List */}
      {testimonials.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="chatbubbles-outline" size={32} color={COLORS.textMuted} style={{ marginBottom: 6 }} />
          <Text style={[sharedStyles.bodyText, { textAlign: 'center', color: COLORS.textMuted }]}>
            {isAdmin
              ? `No student testimonials yet for ${orgName || 'this madrasa'}. When students submit feedback, it will appear here. You can also write or manage testimonials above.`
              : `No testimonials yet for ${orgName || 'this madrasa'}. Be the first student to share your learning experience above!`}
          </Text>
        </View>
      ) : null}

      {testimonials.map((item) => (
        <View key={item.id} style={styles.luxuryTestimonialCard}>
          <View style={styles.luxuryCardHeader}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarInitial}>
                {(item.user_name || 'T').charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.luxuryName} numberOfLines={1}>{item.user_name}</Text>
                {item.verified && (
                  <Ionicons name="checkmark-circle" size={14} color="#059669" />
                )}
              </View>
              <View style={sharedStyles.starRowCompact}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Ionicons
                    key={s}
                    name={s <= (item.rating || 5) ? 'star' : 'star-outline'}
                    size={12}
                    color="#F59E0B"
                  />
                ))}
                <Text style={styles.testimonialDateText}>• {item.timeAgo || 'Recent'}</Text>
              </View>
            </View>
            {item.tag && (
              <View style={styles.tagBadge}>
                <Text style={styles.tagBadgeText}>{item.tag}</Text>
              </View>
            )}
          </View>

          {editingFeedbackId === item.id ? (
            <View style={{ marginTop: 8 }}>
              <Text style={[sharedStyles.inputLabel, { marginTop: 4 }]}>Edit Rating:</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => onChangeEditingRating(s)}
                    accessibilityRole="button"
                    accessibilityLabel={`${s} Stars`}
                    accessibilityState={{ selected: s <= editingFeedbackRating }}
                  >
                    <Ionicons
                      name={s <= editingFeedbackRating ? 'star' : 'star-outline'}
                      size={22}
                      color="#F59E0B"
                    />
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={sharedStyles.inputLabel}>Aspect / Category:</Text>
              <TextInput
                style={[sharedStyles.input, { marginBottom: 8 }]}
                value={editingFeedbackTag}
                onChangeText={onChangeEditingTag}
                placeholder="e.g. Live Classes, Tajweed, Quran"
                placeholderTextColor={COLORS.textMuted}
                accessibilityLabel="Feedback aspect or category"
              />

              <Text style={sharedStyles.inputLabel}>Feedback Message:</Text>
              <TextInput
                style={[sharedStyles.input, sharedStyles.textArea, isEditFocused && sharedStyles.inputFocused]}
                value={editingFeedbackMsg}
                onChangeText={onChangeEditingMsg}
                multiline
                onFocus={onFocusEdit}
                onBlur={onBlurEdit}
                accessibilityLabel="Feedback message"
              />
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <TouchableOpacity
                  style={[sharedStyles.secondaryBtn, { flex: 1 }]}
                  onPress={onSaveEdit}
                  disabled={savingFeedbackEdit}
                  accessibilityRole="button"
                  accessibilityLabel="Save Feedback Edit"
                  accessibilityState={{ disabled: savingFeedbackEdit, busy: savingFeedbackEdit }}
                >
                  <Text style={sharedStyles.secondaryBtnText}>{savingFeedbackEdit ? 'Saving...' : 'Save'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[sharedStyles.secondaryBtn, { flex: 1, backgroundColor: '#F0ECE1' }]}
                  onPress={onCancelEdit}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel Editing Feedback"
                >
                  <Text style={[sharedStyles.secondaryBtnText, { color: '#71817B' }]}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <Text style={styles.luxuryMessageText}>&quot;{item.message}&quot;</Text>
          )}

          {(isAdmin || (currentUserId && item.user_id === currentUserId)) && editingFeedbackId !== item.id && (
            <View style={styles.feedbackActions}>
              <TouchableOpacity
                onPress={() => onStartEdit(item)}
                accessibilityRole="button"
                accessibilityLabel="Edit Feedback"
              >
                <Text style={sharedStyles.actionLink}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onDelete(item.id)}
                accessibilityRole="button"
                accessibilityLabel="Delete Feedback"
              >
                <Text style={[sharedStyles.actionLink, { color: COLORS.error }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  emptyCard: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
    backgroundColor: '#F7F5EF',
    borderRadius: RADIUS.md,
    marginVertical: SPACING.sm,
  },
  testimonialHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 8,
  },
  testimonialFilterChips: {
    flexDirection: 'row',
    gap: 6,
  },
  filterChip: {
    backgroundColor: '#F0ECE1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  filterChipActive: {
    backgroundColor: '#032F28',
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#71817B',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  luxuryTestimonialCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E7E4DA',
    marginTop: 8,
    gap: 8,
    ...SHADOWS.card,
  },
  luxuryCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  avatarInitial: {
    fontSize: 14,
    fontWeight: '800',
    color: '#075B49',
  },
  luxuryName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#17332C',
    flexShrink: 1,
  },
  testimonialDateText: {
    fontSize: 12,
    color: '#94A3B8',
    marginLeft: 4,
  },
  tagBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.full,
  },
  tagBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  luxuryMessageText: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    fontStyle: 'italic',
  },
  feedbackActions: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 2,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F0ECE1',
  },
});
