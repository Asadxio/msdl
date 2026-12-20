import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface EditProfileNameModalProps {
  visible: boolean;
  subtitle: string;
  isCooldownActive: boolean;
  nextAllowedDateStr: string;
  daysRemaining: number;
  nameDraft: string;
  currentName?: string;
  savingName: boolean;
  nameError: string;
  isNameInputFocused: boolean;
  primaryColor: string;
  mutedColor: string;
  onClose: () => void;
  onChangeName: (value: string) => void;
  onFocusName: () => void;
  onBlurName: () => void;
  onSave: () => void;
  styles: any;
}

export const EditProfileNameModal = React.memo(function EditProfileNameModal({
  visible,
  subtitle,
  isCooldownActive,
  nextAllowedDateStr,
  daysRemaining,
  nameDraft,
  currentName,
  savingName,
  nameError,
  isNameInputFocused,
  primaryColor,
  mutedColor,
  onClose,
  onChangeName,
  onFocusName,
  onBlurName,
  onSave,
  styles,
}: EditProfileNameModalProps) {
  const isDisabled =
    isCooldownActive || savingName || !nameDraft.trim() || nameDraft.trim() === currentName;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeaderRow}>
            <View style={styles.modalTitleBox}>
              <View style={styles.modalIconCircle}>
                <Ionicons name="person-outline" size={20} color={primaryColor} />
              </View>
              <View>
                <Text style={styles.modalTitle}>Edit Profile Name</Text>
                <Text style={styles.modalSubtitle}>{subtitle}</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close Edit Profile Name Modal"
            >
              <Ionicons name="close" size={22} color={mutedColor} />
            </TouchableOpacity>
          </View>

          {isCooldownActive ? (
            <View style={styles.cooldownAlertBox}>
              <Ionicons name="time-outline" size={20} color="#D97706" />
              <Text style={styles.cooldownAlertText}>
                Name change is on a 30-day security lock. You can change your name again on{' '}
                <Text style={{ fontWeight: '800' }}>{nextAllowedDateStr}</Text> ({daysRemaining} day
                {daysRemaining > 1 ? 's' : ''} remaining).
              </Text>
            </View>
          ) : (
            <View style={styles.activeNoticeBox}>
              <Ionicons name="shield-checkmark-outline" size={18} color="#16A34A" />
              <Text style={styles.activeNoticeText}>
                You can change your profile name now. After saving, your name will be locked for 30 days.
              </Text>
            </View>
          )}

          <Text style={styles.modalNameInputLabel}>Full Name / پورا نام</Text>
          <View
            style={[
              styles.modalNameInputContainer,
              isNameInputFocused && styles.modalNameInputFocused,
              isCooldownActive && styles.modalNameInputDisabled,
            ]}
          >
            <TextInput
              style={styles.textInputField}
              value={nameDraft}
              onChangeText={onChangeName}
              placeholder="Enter your real full name"
              placeholderTextColor={mutedColor}
              editable={!isCooldownActive && !savingName}
              maxLength={40}
              onFocus={onFocusName}
              onBlur={onBlurName}
            />
          </View>

          <View style={styles.modalNameInputFooterRow}>
            <Text style={styles.modalNameInputHelpText}>
              Official titles like &quot;Admin&quot; or &quot;Ustaadha&quot; are prohibited.
            </Text>
            <Text style={styles.charCountText}>{nameDraft.length}/40</Text>
          </View>

          {!!nameError && <Text style={styles.errorText}>{nameError}</Text>}

          <View style={styles.modalButtonRow}>
            <TouchableOpacity
              style={styles.cancelModalBtn}
              onPress={onClose}
              disabled={savingName}
              accessibilityRole="button"
              accessibilityLabel="Cancel name edit"
              accessibilityState={{ disabled: savingName }}
            >
              <Text style={styles.cancelModalBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveModalBtn, isDisabled && styles.saveModalBtnDisabled]}
              onPress={onSave}
              disabled={isDisabled}
              accessibilityRole="button"
              accessibilityLabel="Save updated display name"
              accessibilityState={{ disabled: isDisabled, busy: savingName }}
            >
              {savingName ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.saveModalBtnText}>Save Name</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
});
