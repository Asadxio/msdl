import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Audio, type AudioSound } from '@/lib/audioEngine';
import { Platform } from 'react-native';
import { claimAudioFocus, releaseAudioFocus } from '@/lib/audioCoordinator';

export interface AudioTrack {
  id: string;
  titleEn: string;
  title?: string; // backwards compatibility alias
  subtitle?: string;
  arabicTitle?: string;
  titleAr?: string;
  titleUr?: string;
  artistOrSource?: string;
  category: 'quran' | 'hadith' | 'dua' | 'salah' | 'azaan' | 'dars' | 'asma';
  audioUrl: string;
  durationSeconds?: number;
}

interface GlobalAudioContextType {
  currentTrack: AudioTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  positionMs: number;
  durationMs: number;
  playbackSpeed: number;
  isLooping: boolean;
  isMiniPlayerVisible: boolean;
  isExpandedModalVisible: boolean;
  playTrack: (track: AudioTrack, playlist?: AudioTrack[], initialPositionMs?: number) => Promise<void>;
  pauseTrack: () => Promise<void>;
  resumeTrack: () => Promise<void>;
  stopTrack: () => Promise<void>;
  seekTrack: (posMillis: number) => Promise<void>;
  nextTrack: () => Promise<void>;
  prevTrack: () => Promise<void>;
  setPlaybackSpeed: (speed: number) => Promise<void>;
  toggleLooping: () => Promise<void>;
  setMiniPlayerVisible: (visible: boolean) => void;
  setExpandedModalVisible: (visible: boolean) => void;
}

const GlobalAudioContext = createContext<GlobalAudioContextType>({
  currentTrack: null,
  isPlaying: false,
  isBuffering: false,
  positionMs: 0,
  durationMs: 0,
  playbackSpeed: 1.0,
  isLooping: false,
  isMiniPlayerVisible: false,
  isExpandedModalVisible: false,
  playTrack: async () => {},
  pauseTrack: async () => {},
  resumeTrack: async () => {},
  stopTrack: async () => {},
  seekTrack: async () => {},
  nextTrack: async () => {},
  prevTrack: async () => {},
  setPlaybackSpeed: async () => {},
  toggleLooping: async () => {},
  setMiniPlayerVisible: () => {},
  setExpandedModalVisible: () => {},
});

export const GlobalAudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentTrack, setCurrentTrack] = useState<AudioTrack | null>(null);
  const [playlist, setPlaylist] = useState<AudioTrack[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [playbackSpeed, setSpeedState] = useState(1.0);
  const [isLooping, setIsLoopingState] = useState(false);
  const [isMiniPlayerVisible, setMiniPlayerVisible] = useState(false);
  const [isExpandedModalVisible, setExpandedModalVisible] = useState(false);

  const soundRef = useRef<AudioSound | null>(null);

  useEffect(() => {
    // Configure system audio session for devotional playback
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});

    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
      }
    };
  }, []);

  const playRequestIdRef = useRef(0);
  const currentTrackRef = useRef<AudioTrack | null>(currentTrack);
  const playlistRef = useRef<AudioTrack[]>(playlist);
  currentTrackRef.current = currentTrack;
  playlistRef.current = playlist;

  const onPlaybackStatusUpdate = (status: any) => {
    if (!status.isLoaded) {
      if (status.error) {
        console.warn('[GlobalAudio] Playback error:', status.error);
        setIsPlaying(false);
        setIsBuffering(false);
      }
      return;
    }

    const activeTrack = currentTrackRef.current;
    setIsPlaying(status.isPlaying);
    setIsBuffering(status.isBuffering);
    setPositionMs(status.positionMillis || 0);
    setDurationMs(status.durationMillis || (activeTrack?.durationSeconds ? activeTrack.durationSeconds * 1000 : 0));

    if (status.didJustFinish && !status.isLooping) {
      void handleAutoAdvance();
    }
  };

  const handleAutoAdvance = async () => {
    const activeList = playlistRef.current;
    const activeTrack = currentTrackRef.current;
    if (activeList.length > 1 && activeTrack) {
      const idx = activeList.findIndex((t) => t.id === activeTrack.id);
      if (idx >= 0 && idx < activeList.length - 1) {
        await playTrack(activeList[idx + 1], activeList);
        return;
      }
    }
    setIsPlaying(false);
  };

  const unloadCurrentSound = async () => {
    const prev = soundRef.current;
    soundRef.current = null;
    if (prev) {
      try {
        prev.setActiveForLockScreen?.(false);
      } catch {}
      try {
        prev.setOnPlaybackStatusUpdate?.(null);
      } catch {}
      await prev.stopAsync().catch(() => {});
      await prev.unloadAsync().catch(() => {});
    }
  };

  const playTrack = async (track: AudioTrack, newPlaylist?: AudioTrack[], initialPositionMs = 0) => {
    const reqId = ++playRequestIdRef.current;
    try {
      await claimAudioFocus('global', async () => {
        playRequestIdRef.current += 1;
        await unloadCurrentSound();
        setIsPlaying(false);
        setMiniPlayerVisible(false);
        setExpandedModalVisible(false);
      });
      if (reqId !== playRequestIdRef.current) return;

      const resolvedList = newPlaylist
        ? newPlaylist
        : !playlistRef.current.some((t) => t.id === track.id)
        ? [track]
        : playlistRef.current;
      playlistRef.current = resolvedList;
      currentTrackRef.current = track;
      setPlaylist(resolvedList);

      // Stop & unload previous sound cleanly
      await unloadCurrentSound();

      setCurrentTrack(track);
      setMiniPlayerVisible(true);
      setIsBuffering(true);
      setPositionMs(initialPositionMs > 0 ? initialPositionMs : 0);

      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      }).catch(() => {});
      if (reqId !== playRequestIdRef.current) return;

      const { sound } = await Audio.Sound.createAsync(
        { uri: track.audioUrl },
        {
          shouldPlay: true,
          positionMillis: initialPositionMs > 0 ? initialPositionMs : 0,
          rate: playbackSpeed,
          shouldCorrectPitch: true,
          isLooping,
        },
        onPlaybackStatusUpdate
      );

      if (reqId !== playRequestIdRef.current) {
        try {
          sound.setOnPlaybackStatusUpdate?.(null);
        } catch {}
        await sound.stopAsync().catch(() => {});
        await sound.unloadAsync().catch(() => {});
        return;
      }

      soundRef.current = sound;
      setIsBuffering(false);
      try {
        sound.setActiveForLockScreen?.(
          true,
          {
            title: track.titleEn || track.title || 'SUFFAH Audio',
            artist: track.artistOrSource || track.subtitle || 'SUFFAH',
          }
        );
      } catch {}
    } catch (err) {
      if (reqId === playRequestIdRef.current) {
        console.warn('[GlobalAudio] Failed to load track:', track.id, err);
        setIsBuffering(false);
        setIsPlaying(false);
      }
    }
  };

  const pauseTrack = async () => {
    if (soundRef.current) {
      try {
        await soundRef.current.pauseAsync();
        soundRef.current.setActiveForLockScreen?.(false);
        setIsPlaying(false);
      } catch {}
    }
  };

  const resumeTrack = async () => {
    if (soundRef.current) {
      try {
        await soundRef.current.playAsync();
        if (currentTrackRef.current) {
          soundRef.current.setActiveForLockScreen?.(
            true,
            {
              title: currentTrackRef.current.titleEn || currentTrackRef.current.title || 'SUFFAH Audio',
              artist: currentTrackRef.current.artistOrSource || currentTrackRef.current.subtitle || 'SUFFAH',
            }
          );
        }
        setIsPlaying(true);
      } catch {}
    } else if (currentTrack) {
      await playTrack(currentTrack);
    }
  };

  const stopTrack = async () => {
    playRequestIdRef.current += 1;
    releaseAudioFocus('global');
    await unloadCurrentSound();
    setIsPlaying(false);
    setIsBuffering(false);
    setPositionMs(0);
    setMiniPlayerVisible(false);
    setExpandedModalVisible(false);
  };

  const seekTrack = async (posMillis: number) => {
    if (soundRef.current) {
      try {
        await soundRef.current.setPositionAsync(posMillis);
        setPositionMs(posMillis);
      } catch {}
    }
  };

  const nextTrack = async () => {
    if (!currentTrack || playlist.length <= 1) return;
    const idx = playlist.findIndex((t) => t.id === currentTrack.id);
    if (idx >= 0 && idx < playlist.length - 1) {
      await playTrack(playlist[idx + 1], playlist);
    }
  };

  const prevTrack = async () => {
    if (!currentTrack || playlist.length <= 1) return;
    const idx = playlist.findIndex((t) => t.id === currentTrack.id);
    if (idx > 0) {
      await playTrack(playlist[idx - 1], playlist);
    }
  };

  const setPlaybackSpeed = async (speed: number) => {
    setSpeedState(speed);
    if (soundRef.current) {
      try {
        await soundRef.current.setRateAsync(speed, true);
      } catch {}
    }
  };

  const toggleLooping = async () => {
    const next = !isLooping;
    setIsLoopingState(next);
    if (soundRef.current) {
      try {
        await soundRef.current.setIsLoopingAsync(next);
      } catch {}
    }
  };

  return (
    <GlobalAudioContext.Provider
      value={{
        currentTrack,
        isPlaying,
        isBuffering,
        positionMs,
        durationMs,
        playbackSpeed,
        isLooping,
        isMiniPlayerVisible,
        isExpandedModalVisible,
        playTrack,
        pauseTrack,
        resumeTrack,
        stopTrack,
        seekTrack,
        nextTrack,
        prevTrack,
        setPlaybackSpeed,
        toggleLooping,
        setMiniPlayerVisible,
        setExpandedModalVisible,
      }}
    >
      {children}
    </GlobalAudioContext.Provider>
  );
};

export const useGlobalAudio = () => useContext(GlobalAudioContext);
