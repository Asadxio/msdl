import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Audio, type AudioSound, type AVPlaybackStatus } from '@/lib/audioEngine';
import { claimAudioFocus, releaseAudioFocus } from '@/lib/audioCoordinator';
import { COLORS, RADIUS, SHADOWS } from '@/constants/theme';
import { functions } from '@/lib/firebase';
import { resolveProtectedMediaUrl } from '@/lib/protectedMediaCache';

export interface VoiceNotePlayerProps {
  mediaUrl?: string;
  mediaPath?: string;
  chatId?: string;
  viewerUid?: string;
  durationSec?: number;
  mine: boolean;
  isUploading?: boolean;
  playThroughEarpiece?: boolean;
}

export function VoiceNotePlayer({
  mediaUrl,
  mediaPath,
  chatId,
  viewerUid,
  durationSec,
  mine,
  isUploading,
  playThroughEarpiece,
}: VoiceNotePlayerProps) {
  const [sound, setSound] = useState<AudioSound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState((durationSec || 0) * 1000);
  const mountedRef = useRef(true);
  const soundRef = useRef<AudioSound | null>(null);
  const activeKeyRef = useRef(`${mediaPath || ''}::${mediaUrl || ''}`);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseAudioFocus('voice_note');
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    };
  }, []);

  // Unload and reset player state if source media changes (e.g., recycled FlatList row)
  useEffect(() => {
    const nextKey = `${mediaPath || ''}::${mediaUrl || ''}`;
    if (activeKeyRef.current !== nextKey) {
      activeKeyRef.current = nextKey;
      const oldSound = soundRef.current;
      soundRef.current = null;
      setSound(null);
      setIsPlaying(false);
      setPositionMs(0);
      setDurationMs((durationSec || 0) * 1000);
      if (oldSound) {
        oldSound.stopAsync().catch(() => {});
        oldSound.unloadAsync().catch(() => {});
      }
    }
  }, [mediaPath, mediaUrl, durationSec]);

  const togglePlayback = async () => {
    if ((!mediaUrl && !mediaPath) || isUploading) return;

    if (sound) {
      if (isPlaying) {
        await sound.pauseAsync().catch(() => {});
        releaseAudioFocus('voice_note');
        if (mountedRef.current) setIsPlaying(false);
      } else {
        await claimAudioFocus('voice_note', async () => {
          await soundRef.current?.pauseAsync().catch(() => {});
          if (mountedRef.current) setIsPlaying(false);
        });
        await sound.playAsync().catch(() => {});
        if (mountedRef.current) setIsPlaying(true);
      }
      return;
    }

    try {
      if (mountedRef.current) setIsLoading(true);
      await claimAudioFocus('voice_note', async () => {
        await soundRef.current?.pauseAsync().catch(() => {});
        if (mountedRef.current) setIsPlaying(false);
      });
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        playThroughEarpieceAndroid: !!playThroughEarpiece,
      });

      const onPlaybackStatus = (status: AVPlaybackStatus) => {
        if (!mountedRef.current) return;
        if (!status.isLoaded) {
          if (status.error) {
            setIsPlaying(false);
            setIsLoading(false);
          }
          return;
        }
        setPositionMs(status.positionMillis || 0);
        if (status.durationMillis) {
          setDurationMs(status.durationMillis);
        }
        setIsPlaying(status.isPlaying);
        if (status.didJustFinish) {
          releaseAudioFocus('voice_note');
          setIsPlaying(false);
          setPositionMs(0);
        }
      };

      const createSoundFromUrl = async (targetUri: string) =>
        Audio.Sound.createAsync(
          { uri: targetUri },
          { shouldPlay: true },
          onPlaybackStatus
        );

      let targetUri = mediaUrl || '';
      let usedCache = false;
      if (chatId && mediaPath) {
        const resolved = await resolveProtectedMediaUrl({
          mediaType: 'chat_media',
          resourceId: chatId,
          storagePath: mediaPath,
          viewerUid,
          functionsInstance: functions,
          fallbackUrl: mediaUrl,
        });
        if (!mountedRef.current) return;
        if (resolved.source === 'denied') {
          Alert.alert('Access Denied', 'You are no longer authorized to play this voice note.');
          return;
        }
        targetUri = resolved.url;
        usedCache = resolved.source === 'cache';
      }

      if (!targetUri) {
        Alert.alert('Playback Error', 'Voice note is currently unavailable.');
        return;
      }

      let created: { sound: AudioSound };
      try {
        created = await createSoundFromUrl(targetUri);
      } catch (playErr) {
        if (chatId && mediaPath && usedCache) {
          const refreshed = await resolveProtectedMediaUrl({
            mediaType: 'chat_media',
            resourceId: chatId,
            storagePath: mediaPath,
            viewerUid,
            functionsInstance: functions,
            fallbackUrl: mediaUrl,
            forceRefresh: true,
          });
          if (!mountedRef.current) return;
          if (refreshed.source === 'denied') {
            Alert.alert('Access Denied', 'You are no longer authorized to play this voice note.');
            return;
          }
          if (!refreshed.url) throw playErr;
          created = await createSoundFromUrl(refreshed.url);
        } else {
          throw playErr;
        }
      }

      if (!mountedRef.current) {
        await created.sound.unloadAsync().catch(() => {});
        return;
      }

      soundRef.current = created.sound;
      setSound(created.sound);
      setIsPlaying(true);
    } catch {
      if (mountedRef.current) {
        Alert.alert('Playback Error', 'Could not play voice note.');
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  };

  const handleSeek = async (ratio: number) => {
    if (!sound || !durationMs) return;
    const seekTo = Math.max(0, Math.min(durationMs, durationMs * ratio));
    await sound.setPositionAsync(seekTo).catch(() => {});
    if (mountedRef.current) setPositionMs(seekTo);
  };

  const formatSec = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;
  const elapsedLabel =
    isPlaying || positionMs > 0
      ? formatSec(positionMs)
      : durationMs > 0
        ? formatSec(durationMs)
        : '0:00';

  return (
    <View style={[styles.voiceNoteWrap, mine && styles.voiceNoteWrapMine]}>
      <TouchableOpacity
        style={[styles.voicePlayBtn, mine && styles.voicePlayBtnMine]}
        onPress={togglePlayback}
        activeOpacity={0.7}
        disabled={isUploading || isLoading}
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? 'Pause voice note' : 'Play voice note'}
        accessibilityState={{ disabled: Boolean(isUploading || isLoading), busy: isLoading }}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={mine ? '#fff' : COLORS.primary} />
        ) : (
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={20}
            color={mine ? '#fff' : COLORS.primary}
          />
        )}
      </TouchableOpacity>

      <View style={styles.voiceProgressWrap}>
        <TouchableOpacity
          activeOpacity={1}
          style={styles.voiceBarTrack}
          onPress={(e) => {
            const width = 140;
            const x = Math.max(0, Math.min(width, e.nativeEvent.locationX));
            void handleSeek(x / width);
          }}
          accessibilityRole="adjustable"
          accessibilityLabel={`Voice note progress ${elapsedLabel}`}
        >
          <View
            style={[
              styles.voiceBarFill,
              mine && styles.voiceBarFillMine,
              { width: `${progressPercent}%` },
            ]}
          />
        </TouchableOpacity>

        <View style={styles.voiceTimeRow}>
          <Text style={[styles.voiceTimeText, mine && { color: 'rgba(255,255,255,0.85)' }]}>
            {elapsedLabel}
          </Text>
          <Ionicons
            name="mic"
            size={12}
            color={mine ? 'rgba(255,255,255,0.7)' : COLORS.textMuted}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  voiceNoteWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    marginTop: 4,
    minWidth: 200,
  },
  voiceNoteWrapMine: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  voicePlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.card,
  },
  voicePlayBtnMine: {
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  voiceProgressWrap: {
    flex: 1,
    gap: 4,
  },
  voiceBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.1)',
    overflow: 'hidden',
    width: '100%',
  },
  voiceBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: COLORS.primary,
  },
  voiceBarFillMine: {
    backgroundColor: '#fff',
  },
  voiceTimeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  voiceTimeText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
});
