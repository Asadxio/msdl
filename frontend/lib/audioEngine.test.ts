const mockPlayerRemove = jest.fn();
const mockPlayerPlay = jest.fn();
const mockPlayerPause = jest.fn();
const mockPlayerSeekTo = jest.fn(async () => {});
const mockPlayerSetRate = jest.fn();
const mockPlayerSetLockScreen = jest.fn();
const mockPlayerClearLockScreen = jest.fn();
const mockListenerRemove = jest.fn();
let capturedStatusCb: ((status: any) => void) | null = null;

const mockPlayer = {
  play: mockPlayerPlay,
  pause: mockPlayerPause,
  seekTo: mockPlayerSeekTo,
  setPlaybackRate: mockPlayerSetRate,
  setActiveForLockScreen: mockPlayerSetLockScreen,
  clearLockScreenControls: mockPlayerClearLockScreen,
  remove: mockPlayerRemove,
  volume: 1,
  muted: false,
  loop: false,
  shouldCorrectPitch: true,
  currentStatus: {
    isLoaded: true,
    currentTime: 2.5,
    duration: 120,
    playing: true,
    isBuffering: false,
    loop: false,
    didJustFinish: false,
    playbackRate: 1.0,
    shouldCorrectPitch: true,
  },
  addListener: jest.fn((event: string, cb: (status: any) => void) => {
    if (event === 'playbackStatusUpdate') capturedStatusCb = cb;
    return { remove: mockListenerRemove };
  }),
};

const mockRecorderPrepare = jest.fn(async () => {});
const mockRecorderRecord = jest.fn();
const mockRecorderPause = jest.fn();
const mockRecorderStop = jest.fn(async () => {});
const mockRecorder = {
  prepareToRecordAsync: mockRecorderPrepare,
  record: mockRecorderRecord,
  pause: mockRecorderPause,
  stop: mockRecorderStop,
  uri: 'file:///cache/test.m4a',
  getStatus: jest.fn(() => ({
    canRecord: true,
    isRecording: true,
    durationMillis: 1500,
    mediaServicesDidReset: false,
    metering: -18,
  })),
};

const mockSetAudioModeAsync = jest.fn(async () => {});
const mockRequestPermissions = jest.fn(async () => ({ status: 'granted', granted: true }));

jest.mock('expo-audio', () => ({
  AudioModule: { AudioRecorder: jest.fn(() => mockRecorder) },
  AudioQuality: { HIGH: 96, MIN: 0, LOW: 32, MEDIUM: 64, MAX: 127 },
  IOSOutputFormat: { MPEG4AAC: 'aac ' },
  RecordingPresets: { HIGH_QUALITY: { extension: '.m4a', android: {}, ios: {}, web: {} } },
  createAudioPlayer: jest.fn(() => mockPlayer),
  setAudioModeAsync: jest.fn((arg: any) => (mockSetAudioModeAsync as any)(arg)),
  requestRecordingPermissionsAsync: jest.fn(() => mockRequestPermissions()),
}));

import { Audio } from './audioEngine';

describe('audioEngine (expo-audio SDK 54 adapter)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedStatusCb = null;
    mockPlayer.loop = false;
    mockPlayer.volume = 1;
    mockPlayer.shouldCorrectPitch = true;
  });

  it('maps legacy audio mode flags to expo-audio AudioMode options', async () => {
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      shouldDuckAndroid: true,
      allowsRecordingIOS: true,
      playThroughEarpieceAndroid: false,
    });

    expect(mockSetAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'duckOthers',
      allowsRecording: true,
      shouldRouteThroughEarpiece: false,
      allowsBackgroundRecording: true,
    });
  });

  it('converts seconds to milliseconds, controls playback, and cleans up native player', async () => {
    const updates: any[] = [];
    const { sound, status } = await Audio.Sound.createAsync(
      { uri: 'https://example.com/quran.mp3' },
      { shouldPlay: true, positionMillis: 3000, rate: 1.25, isLooping: true, volume: 0.8 },
      (s) => updates.push(s),
    );

    expect(status.isLoaded).toBe(true);
    expect(mockPlayer.volume).toBe(0.8);
    expect(mockPlayer.loop).toBe(true);
    expect(mockPlayerSetRate).toHaveBeenCalledWith(1.25, 'high');
    expect(mockPlayerSeekTo).toHaveBeenCalledWith(3);
    expect(mockPlayerPlay).toHaveBeenCalledTimes(1);

    capturedStatusCb?.({
      isLoaded: true,
      currentTime: 4.25,
      duration: 60,
      playing: true,
      isBuffering: false,
      loop: true,
      didJustFinish: false,
      playbackRate: 1.25,
      shouldCorrectPitch: true,
    });

    expect(updates).toHaveLength(1);
    expect(updates[0].positionMillis).toBe(4250);
    expect(updates[0].durationMillis).toBe(60000);

    await sound.setPositionAsync(12500);
    expect(mockPlayerSeekTo).toHaveBeenLastCalledWith(12.5);

    await sound.pauseAsync();
    expect(mockPlayerPause).toHaveBeenCalled();

    await sound.unloadAsync();
    expect(mockListenerRemove).toHaveBeenCalledTimes(1);
    expect(mockPlayerClearLockScreen).toHaveBeenCalledTimes(1);
    expect(mockPlayerRemove).toHaveBeenCalledTimes(1);

    // Second unload is a no-op
    await sound.unloadAsync();
    expect(mockPlayerRemove).toHaveBeenCalledTimes(1);
  });

  it('creates, pauses, resumes, polls metering, and stops AudioRecorder safely', async () => {
    const perm = await Audio.requestPermissionsAsync();
    expect(perm.status).toBe('granted');

    const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
    expect(mockRecorderPrepare).toHaveBeenCalledTimes(1);
    expect(mockRecorderRecord).toHaveBeenCalledTimes(1);
    expect(recording.getURI()).toBe('file:///cache/test.m4a');

    await recording.pauseAsync();
    expect(mockRecorderPause).toHaveBeenCalledTimes(1);

    await recording.startAsync();
    expect(mockRecorderRecord).toHaveBeenCalledTimes(2);

    await recording.stopAndUnloadAsync();
    expect(mockRecorderStop).toHaveBeenCalledTimes(1);
  });
});
