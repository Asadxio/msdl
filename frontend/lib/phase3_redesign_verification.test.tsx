import React from 'react';

const mockSignUp = jest.fn(async () => null);
const mockRouterPush = jest.fn();
const mockRouterReplace = jest.fn();
const mockGetDocs = jest.fn();
const mockOnSnapshot = jest.fn();
const mockSubscribeScopedLiveClasses = jest.fn();
const mockSubscribeToStudentSabaqDiary = jest.fn();

let mockAuthValue: any = {
  user: { uid: 'student_uid_1', email: 'student@suffah.edu', emailVerified: true },
  profile: {
    uid: 'student_uid_1',
    name: 'Zainab Fatima',
    role: 'student',
    status: 'approved',
    organization_id: 'org_default_1',
  },
  signUp: mockSignUp,
  showSignupVerificationPrompt: false,
  acknowledgeSignupVerificationPrompt: jest.fn(),
};

let mockDataValue: any = {
  courses: [{ id: 'course_1', title: 'Tajweed Foundations', total_lessons: 8 }],
  loading: false,
  lessons: [{ id: 'lesson_1', course_id: 'course_1', title: 'Makharij Al-Huroof' }],
  lessonProgress: {
    lesson_1: {
      course_id: 'course_1',
      lesson_id: 'lesson_1',
      completed: true,
      quizCompleted: true,
    },
  },
  isEnrolledInCourse: jest.fn(() => true),
  getCourseProgress: jest.fn(() => ({ totalLessons: 8, lessonsDone: 8, completionPercent: 100 })),
  getResumeLearning: jest.fn(() => ({
    courseId: 'course_1',
    courseName: 'Tajweed Foundations',
    lessonId: 'lesson_2',
    lessonTitle: 'Idgham Rules',
  })),
  enrollments: [{ course_id: 'course_1' }],
  refetch: jest.fn(async () => {}),
  refetchLearning: jest.fn(async () => {}),
};

jest.mock('react-native', () => {
  const AnimatedValue = jest.fn().mockImplementation((v: number) => ({
    setValue: jest.fn(),
    interpolate: jest.fn(() => v),
    _value: v,
  }));
  return {
    View: 'View',
    Text: 'Text',
    TextInput: 'TextInput',
    TouchableOpacity: 'TouchableOpacity',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    Image: 'Image',
    Modal: 'Modal',
    ActivityIndicator: 'ActivityIndicator',
    RefreshControl: 'RefreshControl',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    StatusBar: 'StatusBar',
    StyleSheet: {
      create: (s: any) => s,
      flatten: (s: any) => (Array.isArray(s) ? Object.assign({}, ...s.filter(Boolean)) : s || {}),
      absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
      absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
    },
    Platform: { OS: 'android', select: (o: any) => o.android ?? o.default },
    Keyboard: { dismiss: jest.fn() },
    Linking: { openURL: jest.fn(async () => {}), canOpenURL: jest.fn(async () => true) },
    Alert: { alert: jest.fn() },
    useColorScheme: () => 'light',
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    Animated: {
      Value: AnimatedValue,
      View: 'AnimatedView',
      Text: 'AnimatedText',
      timing: jest.fn(() => ({ start: jest.fn((cb?: () => void) => cb?.()) })),
      loop: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
      sequence: jest.fn(() => ({})),
    },
  };
});

jest.mock('../assets/images/emblem_pure.png', () => 1);
jest.mock('../assets/images/islamic_header_bg.jpg', () => 1);
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => {}),
  selectionAsync: jest.fn(async () => {}),
  ImpactFeedbackStyle: { Medium: 'medium' },
}));
jest.mock('expo-notifications', () => ({
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  getBadgeCountAsync: jest.fn(async () => 0),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4, Low: 2 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 19.2403, longitude: 73.1305, altitude: 0 },
  })),
  geocodeAsync: jest.fn(async () => []),
  reverseGeocodeAsync: jest.fn(async () => []),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockRouterPush, replace: mockRouterReplace }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));
jest.mock('@/components/ui', () => ({
  FadeInView: ({ children }: any) => children,
  ScalePressable: 'ScalePressable',
  ScreenRefreshControl: 'ScreenRefreshControl',
}));
jest.mock('@/hooks/usePullToRefresh', () => ({
  usePullToRefresh: () => ({ refreshing: false, onRefresh: jest.fn() }),
}));
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockAuthValue,
}));
jest.mock('@/context/DataContext', () => ({
  useData: () => mockDataValue,
}));
jest.mock('@/context/LanguageContext', () => ({
  useLanguage: () => ({ languageName: 'English', t: (k: string) => k }),
}));
jest.mock('@/lib/tenantContext', () => ({
  DEFAULT_ORGANIZATION_ID: 'org_default_1',
  DEFAULT_ORGANIZATION_NAME: 'Madrasatu-s-Salikat Lil Banat',
  getOrgDisplayBranding: (org: any, orgId?: string) => ({
    organizationId: org?.id || orgId || 'org_default_1',
    isDefaultOrg: true,
    name: org?.name || 'Madrasatu-s-Salikat Lil Banat',
    nameArabic: '',
    seal: 'MSLB',
  }),
  resolveOrgHelpline: jest.fn(() => ({ webUrl: '', directUrl: '', email: '', orgName: 'Madrasa' })),
  useActiveOrganization: () => ({
    activeOrgId: 'org_default_1',
    activeOrg: { id: 'org_default_1', name: 'Madrasatu-s-Salikat Lil Banat' },
    isDefaultOrg: true,
    switchOrganization: jest.fn(),
  }),
}));
jest.mock('@/lib/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn(() => ({})),
  query: jest.fn(() => ({})),
  where: jest.fn(() => ({})),
  orderBy: jest.fn(() => ({})),
  limit: jest.fn(() => ({})),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  onSnapshot: (...args: any[]) => mockOnSnapshot(...args),
}));
jest.mock('@/lib/liveClasses', () => ({
  subscribeScopedLiveClasses: (...args: any[]) => mockSubscribeScopedLiveClasses(...args),
}));
jest.mock('@/lib/sabaqDiary', () => ({
  subscribeToStudentSabaqDiary: (...args: any[]) => mockSubscribeToStudentSabaqDiary(...args),
}));
jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}));
jest.mock('@/components/share/UniversalShareStudioModal', () => ({
  UniversalShareStudioModal: () => null,
}));
jest.mock('@/lib/navigation', () => ({
  safeReplace: jest.fn(),
}));
jest.mock('@/lib/emailVerificationAnalytics', () => ({
  markSignupStarted: jest.fn(),
  markVerificationModalContinue: jest.fn(async () => {}),
  markVerificationModalShown: jest.fn(async () => {}),
  trackEmailVerificationError: jest.fn(),
}));
jest.mock('@/lib/prayerTimes', () => ({
  calculatePrayerTimes: jest.fn(() => []),
  getPrayerCalculationSettings: jest.fn(() => ({})),
  resolvePrayerCalculationSettings: jest.fn(() => ({})),
  resolveCityTimeZone: jest.fn(() => undefined),
  formatClock: jest.fn(() => ''),
  getPrayerWindow: jest.fn(() => ({ current: null, next: null, progressRatio: 0 })),
}));
jest.mock('@/lib/prayerStorage', () => ({
  loadPrayerSettings: jest.fn(async () => null),
  subscribeToPrayerSettings: jest.fn(() => () => {}),
}));
jest.mock('@/lib/prayerAlarmService', () => ({
  scheduleOfflinePrayerAlarms: jest.fn(async () => {}),
}));
jest.mock('@/lib/studentProgressService', () => ({
  calculateStudyStreak: jest.fn(() => ({ currentStreak: 3, longestStreak: 5, isActiveToday: true })),
  loadWeeklyGoal: jest.fn(async () => 5),
  saveWeeklyGoal: jest.fn(async () => {}),
  getQuizzesThisWeek: jest.fn(() => 2),
  exportStudentProgressCsv: jest.fn(async () => {}),
}));
jest.mock('@/components/teacher/TeacherDashboard', () => ({
  TeacherDashboard: (props: any) => require('react').createElement('TeacherDashboard', { ...props, testID: 'teacher-dashboard' }),
}));
jest.mock('@/components/admin/AdminDashboard', () => ({
  AdminDashboard: (props: any) => require('react').createElement('AdminDashboard', { ...props, testID: 'admin-dashboard' }),
}));
jest.mock('@/components/LanguageSwitcherSheet', () => ({
  LanguageSwitcherSheet: 'LanguageSwitcherSheet',
}));

type HookSlot = {
  kind: 'state' | 'memo' | 'ref' | 'effect';
  value: any;
  deps?: any[];
  cleanup?: any;
};

function createTestHarness(elementFactory: () => React.ReactElement) {
  const internals = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  const instances = new Map<string, HookSlot[]>();
  const pendingEffects: Array<{ path: string; slotIdx: number; fn: () => any }> = [];
  let rootTree: any = null;
  let rerenderScheduled = false;

  const sameDeps = (a?: any[], b?: any[]) => {
    if (!a || !b || a.length !== b.length) return false;
    return a.every((v, i) => Object.is(v, b[i]));
  };

  function expand(node: any, path: string): any {
    if (node == null || typeof node === 'boolean') return node;
    if (typeof node === 'string' || typeof node === 'number') return node;
    if (Array.isArray(node)) {
      return node.map((child, idx) => expand(child, `${path}[${idx}]`));
    }
    if (!React.isValidElement(node)) return node;

    const type: any = node.type;
    const props: any = node.props || {};
    const keyPart = node.key != null ? `:${String(node.key)}` : '';
    const instKey = `${path}${keyPart}`;

    const invokeComponent = (renderFn: (p: any, r?: any) => any, refArg?: any) => {
      if (!instances.has(instKey)) instances.set(instKey, []);
      const slots = instances.get(instKey)!;
      let cursor = 0;
      const prevH = internals.H;

      const scheduleUpdate = () => {
        rerenderScheduled = true;
      };

      internals.H = {
        useState: (initial: any) => {
          const i = cursor++;
          if (!slots[i]) {
            slots[i] = {
              kind: 'state',
              value: typeof initial === 'function' ? initial() : initial,
            };
          }
          const slot = slots[i];
          const setState = (next: any) => {
            const nextVal = typeof next === 'function' ? next(slot.value) : next;
            if (!Object.is(nextVal, slot.value)) {
              slot.value = nextVal;
              scheduleUpdate();
            }
          };
          return [slot.value, setState];
        },
        useReducer: (reducer: any, initialArg: any, init?: any) => {
          const i = cursor++;
          if (!slots[i]) {
            slots[i] = { kind: 'state', value: init ? init(initialArg) : initialArg };
          }
          const slot = slots[i];
          const dispatch = (action: any) => {
            slot.value = reducer(slot.value, action);
            scheduleUpdate();
          };
          return [slot.value, dispatch];
        },
        useRef: (initial: any) => {
          const i = cursor++;
          if (!slots[i]) slots[i] = { kind: 'ref', value: { current: initial } };
          return slots[i].value;
        },
        useMemo: (factory: () => any, deps?: any[]) => {
          const i = cursor++;
          if (!slots[i] || !sameDeps(slots[i].deps, deps)) {
            slots[i] = { kind: 'memo', value: factory(), deps };
          }
          return slots[i].value;
        },
        useCallback: (fn: any, deps?: any[]) => {
          const i = cursor++;
          if (!slots[i] || !sameDeps(slots[i].deps, deps)) {
            slots[i] = { kind: 'memo', value: fn, deps };
          }
          return slots[i].value;
        },
        useEffect: (fn: () => any, deps?: any[]) => {
          const i = cursor++;
          if (!slots[i] || !sameDeps(slots[i].deps, deps)) {
            slots[i] = { kind: 'effect', value: fn, deps, cleanup: slots[i]?.cleanup };
            pendingEffects.push({ path: instKey, slotIdx: i, fn });
          }
        },
        useLayoutEffect: (fn: () => any, deps?: any[]) => {
          const i = cursor++;
          if (!slots[i] || !sameDeps(slots[i].deps, deps)) {
            slots[i] = { kind: 'effect', value: fn, deps, cleanup: slots[i]?.cleanup };
            pendingEffects.push({ path: instKey, slotIdx: i, fn });
          }
        },
        useContext: (ctx: any) => ctx._currentValue,
        useId: () => `id_${instKey}_${cursor++}`,
        useDebugValue: () => {},
        useDeferredValue: (v: any) => v,
        useTransition: () => [false, (cb: () => void) => cb()],
        useImperativeHandle: () => {},
        useSyncExternalStore: (_sub: any, getSnap: () => any) => getSnap(),
      };

      try {
        const rendered = refArg !== undefined ? renderFn(props, refArg) : renderFn(props);
        return expand(rendered, `${instKey}>`);
      } finally {
        internals.H = prevH;
      }
    };

    if (typeof type === 'function') {
      return invokeComponent(type);
    }
    if (type && typeof type === 'object' && type.$$typeof === Symbol.for('react.forward_ref')) {
      return invokeComponent(type.render, null);
    }
    if (type && typeof type === 'object' && type.$$typeof === Symbol.for('react.memo')) {
      return invokeComponent(type.type);
    }

    const nextChildren = props.children !== undefined ? expand(props.children, `${instKey}/c`) : undefined;
    return {
      ...node,
      props: nextChildren !== undefined ? { ...props, children: nextChildren } : props,
    };
  }

  function flushEffects() {
    while (pendingEffects.length > 0) {
      const eff = pendingEffects.shift()!;
      const slots = instances.get(eff.path);
      const slot = slots?.[eff.slotIdx];
      if (slot?.cleanup && typeof slot.cleanup === 'function') {
        slot.cleanup();
      }
      const res = eff.fn();
      if (slot && typeof res === 'function') {
        slot.cleanup = res;
      }
    }
  }

  function renderOnce() {
    rerenderScheduled = false;
    rootTree = expand(elementFactory(), 'root');
    flushEffects();
  }

  async function settle() {
    for (let pass = 0; pass < 6; pass++) {
      renderOnce();
      await new Promise((r) => setImmediate(r));
      if (!rerenderScheduled && pendingEffects.length === 0) break;
    }
    renderOnce();
  }

  function findAll(
    pred: (n: any) => boolean,
    node: any = rootTree,
    out: any[] = [],
    seen = new WeakSet()
  ): any[] {
    if (!node || typeof node !== 'object') return out;
    if (seen.has(node)) return out;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((n) => findAll(pred, n, out, seen));
      return out;
    }
    if (pred(node)) out.push(node);
    if (node.props?.children !== undefined) findAll(pred, node.props.children, out, seen);
    return out;
  }

  function unmount() {
    instances.forEach((slots) => {
      slots.forEach((slot) => {
        if (slot?.cleanup && typeof slot.cleanup === 'function') {
          try {
            slot.cleanup();
          } catch {}
          slot.cleanup = undefined;
        }
      });
    });
  }

  function collectText(node: any = rootTree, seen = new WeakSet()): string {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (typeof node !== 'object') return '';
    if (seen.has(node)) return '';
    seen.add(node);
    if (Array.isArray(node)) return node.map((item) => collectText(item, seen)).join(' ');
    if (node.props?.children !== undefined) return collectText(node.props.children, seen);
    return '';
  }

  const handle = {
    renderOnce,
    settle,
    unmount,
    findByTestId: (id: string) => findAll((n) => n.props?.testID === id)[0],
    findAllByTestId: (id: string) => findAll((n) => n.props?.testID === id),
    findAll,
    getText: () => collectText().replace(/\s+/g, ' ').trim(),
  };
  activeHarnesses.push(handle);
  return handle;
}

const activeHarnesses: Array<{ unmount: () => void }> = [];

describe('Phase 3 Pre-Checks: Signup Payload Equivalence & Dashboard State Renders', () => {
  afterEach(() => {
    while (activeHarnesses.length > 0) {
      activeHarnesses.pop()?.unmount();
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthValue = {
      user: { uid: 'student_uid_1', email: 'student@suffah.edu', emailVerified: true },
      profile: {
        uid: 'student_uid_1',
        name: 'Zainab Fatima',
        role: 'student',
        status: 'approved',
        organization_id: 'org_default_1',
      },
      signUp: mockSignUp,
      showSignupVerificationPrompt: false,
      acknowledgeSignupVerificationPrompt: jest.fn(),
    };
  });

  describe('4a. Signup handleSignup payload identity across 2-step flow', () => {
    it('submits the exact expected adult signUp & complianceData payload and preserves fields on Back', async () => {
      const SignupScreen = require('../app/auth/signup').default;
      const harness = createTestHarness(() => React.createElement(SignupScreen));
      await harness.settle();

      // Step 1 inputs
      harness.findByTestId('signup-name-input').props.onChangeText('  Amina Khan  ');
      harness.findByTestId('signup-gender-female-btn').props.onPress();
      harness.findByTestId('signup-mobile-input').props.onChangeText('98765 43210');
      harness.findByTestId('signup-email-input').props.onChangeText('  Amina.Test@Example.COM ');
      harness.findByTestId('signup-password-input').props.onChangeText('StrongPass@123');
      harness.findByTestId('signup-confirm-password-input').props.onChangeText('StrongPass@123');
      await harness.settle();

      // Advance to Step 2
      harness.findByTestId('signup-next-step-btn').props.onPress();
      await harness.settle();
      expect(harness.getText()).toContain('STEP 2 OF 2');

      // Navigate Back and verify every typed value remained intact
      harness.findByTestId('signup-prev-step-btn').props.onPress();
      await harness.settle();
      expect(harness.getText()).toContain('STEP 1 OF 2');
      expect(harness.findByTestId('signup-name-input').props.value).toBe('  Amina Khan  ');
      expect(harness.findByTestId('signup-mobile-input').props.value).toBe('98765 43210');
      expect(harness.findByTestId('signup-email-input').props.value).toBe('  Amina.Test@Example.COM ');
      expect(harness.findByTestId('signup-password-input').props.value).toBe('StrongPass@123');
      expect(harness.findByTestId('signup-confirm-password-input').props.value).toBe('StrongPass@123');

      // Return to Step 2, accept Terms, and submit Adult signup
      harness.findByTestId('signup-next-step-btn').props.onPress();
      await harness.settle();
      harness.findByTestId('signup-terms-checkbox').props.onPress();
      await harness.settle();
      harness.findByTestId('signup-submit-btn').props.onPress();
      await harness.settle();

      expect(mockSignUp).toHaveBeenCalledTimes(1);
      expect(mockSignUp).toHaveBeenCalledWith(
        'Amina Khan',
        'amina.test@example.com',
        'StrongPass@123',
        'student',
        '',
        {
          is_minor: false,
          age_bracket: '18_plus',
          phone: '+919876543210',
          gender: 'female',
          whatsapp_consent: true,
          organization_id: 'org_default_1',
        }
      );
    }, 15000);

    it('submits the exact expected minor complianceData payload including guardian fields', async () => {
      const SignupScreen = require('../app/auth/signup').default;
      const harness = createTestHarness(() => React.createElement(SignupScreen));
      await harness.settle();

      harness.findByTestId('signup-name-input').props.onChangeText('Fatima Zahra');
      harness.findByTestId('signup-gender-female-btn').props.onPress();
      harness.findByTestId('signup-mobile-input').props.onChangeText('9876543210');
      harness.findByTestId('signup-email-input').props.onChangeText('fatima@example.com');
      harness.findByTestId('signup-password-input').props.onChangeText('StrongPass@123');
      harness.findByTestId('signup-confirm-password-input').props.onChangeText('StrongPass@123');
      await harness.settle();

      harness.findByTestId('signup-next-step-btn').props.onPress();
      await harness.settle();

      harness.findByTestId('signup-age-minor-btn').props.onPress();
      await harness.settle();

      harness.findByTestId('signup-guardian-name-input').props.onChangeText('  Mrs. Maryam Khan ');
      harness.findByTestId('signup-guardian-phone-input').props.onChangeText('91234 56789');
      harness.findByTestId('signup-guardian-consent-checkbox').props.onPress();
      harness.findByTestId('signup-terms-checkbox').props.onPress();
      harness.findByTestId('signup-whatsapp-consent-checkbox').props.onPress();
      await harness.settle();

      harness.findByTestId('signup-submit-btn').props.onPress();
      await harness.settle();

      expect(mockSignUp).toHaveBeenCalledTimes(1);
      expect(mockSignUp).toHaveBeenCalledWith(
        'Fatima Zahra',
        'fatima@example.com',
        'StrongPass@123',
        'student',
        '',
        {
          is_minor: true,
          age_bracket: 'under_18',
          phone: '+919876543210',
          gender: 'female',
          whatsapp_consent: false,
          organization_id: 'org_default_1',
          guardian_name: 'Mrs. Maryam Khan',
          guardian_phone: '+919123456789',
        }
      );
    }, 15000);
  });

  describe('4b. Conditional Home & Progress UI states render correctly', () => {
    it('does NOT render StudentFeeDueCard on the Home dashboard (WS03)', async () => {
      const fs = require('fs');
      const path = require('path');
      const homeSrc = fs.readFileSync(path.resolve(__dirname, '../app/(tabs)/index.tsx'), 'utf8');
      expect(homeSrc).not.toContain('StudentFeeDueCard');
      const paymentSrc = fs.readFileSync(path.resolve(__dirname, '../app/payment.tsx'), 'utf8');
      expect(paymentSrc).toContain('<StudentFeeDueCard');
    });

    it('renders compact "Fee paid · Receipts" row when academic fee is paid and ignores donations', async () => {
      mockGetDocs.mockResolvedValueOnce([
        {
          data: () => ({
            state: 'succeeded',
            payment_domain: 'donation',
            payment_type: 'sadqah',
            created_at: { toDate: () => new Date() },
          }),
        },
        {
          data: () => ({
            state: 'succeeded',
            payment_domain: 'academic_fee',
            created_at: { toDate: () => new Date() },
          }),
        },
      ]);

      const { StudentFeeDueCard } = require('../components/dashboard/StudentFeeDueCard');
      const harness = createTestHarness(() =>
        React.createElement(StudentFeeDueCard, {
          organizationId: 'org_default_1',
          organizationName: 'Suffah',
          monthlyFee: 500,
          upiConfigured: true,
        })
      );
      await harness.settle();

      const text = harness.getText();
      expect(text).toContain('Fee paid · Receipts');
      expect(text).not.toContain('MONTHLY FEE DUE');
    });

    it('keeps MONTHLY FEE DUE active if only a donation was made this month', async () => {
      mockGetDocs.mockResolvedValueOnce([
        {
          data: () => ({
            state: 'succeeded',
            payment_domain: 'donation',
            payment_type: 'zakat',
            created_at: { toDate: () => new Date() },
          }),
        },
      ]);

      const { StudentFeeDueCard } = require('../components/dashboard/StudentFeeDueCard');
      const harness = createTestHarness(() =>
        React.createElement(StudentFeeDueCard, {
          organizationId: 'org_default_1',
          organizationName: 'Suffah',
          monthlyFee: 500,
          upiConfigured: true,
        })
      );
      await harness.settle();

      const text = harness.getText();
      expect(text).toContain('MONTHLY FEE DUE');
      expect(text).not.toContain('Fee paid · Receipts');
    });

    it('renders live-class hero banner when an active live class is emitted', async () => {
      mockSubscribeScopedLiveClasses.mockImplementation((_params: any, cb: (list: any[]) => void) => {
        cb([
          {
            id: 'live_1',
            status: 'live',
            title: 'Tafseer Surah Al-Kahf',
            teacher_name: 'Ustaadha Ayesha',
          },
        ]);
        return () => {};
      });
      mockSubscribeToStudentSabaqDiary.mockImplementation((_uid: string, cb: (entries: any[]) => void) => {
        cb([]);
        return () => {};
      });

      const { StudentTodayHeroCard } = require('../components/dashboard/StudentTodayHeroCard');
      const harness = createTestHarness(() => React.createElement(StudentTodayHeroCard));
      await harness.settle();

      const text = harness.getText();
      expect(text).toContain('LIVE CLASS NOW');
      expect(text).toContain('Tafseer Surah Al-Kahf');
      expect(text).toContain('Ustaadha Ayesha');
      expect(text).toContain('Join Live Dars Now');
    });

    it('renders resume learning card with active course & lesson progress', async () => {
      const { StudentLearningCard } = require('../components/dashboard/StudentLearningCard');
      const harness = createTestHarness(() =>
        React.createElement(StudentLearningCard, {
          profile: mockAuthValue.profile,
          totalLessons: 8,
          lessonsDone: 4,
          completionPercent: 50,
          coursesCount: 1,
          isLessonPending: true,
          resume: {
            courseId: 'course_1',
            courseName: 'Tajweed Foundations',
            lessonId: 'lesson_2',
            lessonTitle: 'Idgham Rules',
          },
        })
      );
      await harness.settle();

      const text = harness.getText();
      expect(text).toContain('CONTINUE LEARNING');
      expect(text).toContain('Tajweed Foundations');
      expect(text).toContain('Idgham Rules');
      expect(text).toContain('4/8 Lessons (50%)');
      expect(text).toContain('Continue Learning');
    });

    it('renders non-zero Dashboard Statistics on ProgressScreen', async () => {
      mockOnSnapshot.mockImplementation((_q: any, cb: (snap: any) => void) => {
        cb([
          {
            id: 'quiz_1',
            data: () => ({
              score: 9,
              total_questions: 10,
              category: 'Tajweed',
              organization_id: 'org_default_1',
              created_at: { toDate: () => new Date() },
            }),
          },
        ]);
        return () => {};
      });

      const ProgressScreen = require('../app/(tabs)/progress').default;
      const harness = createTestHarness(() => React.createElement(ProgressScreen));
      await harness.settle();

      const text = harness.getText();
      expect(text).toContain('DASHBOARD STATISTICS');
      expect(text).toContain('Lessons Done');
      expect(text).toContain('Quiz Attempts');
      expect(text).toContain('Courses Done');
    }, 15000);
  });

  describe('4c. Home tab role isolation preserves Teacher and Admin dashboards', () => {
    it('routes teacher role directly to TeacherDashboard and admin role to AdminDashboard', async () => {
      const HomeScreen = require('../app/(tabs)/index').default;

      mockAuthValue = {
        ...mockAuthValue,
        profile: { ...mockAuthValue.profile, role: 'teacher' },
      };
      const teacherHarness = createTestHarness(() => React.createElement(HomeScreen));
      await teacherHarness.settle();
      expect(teacherHarness.findByTestId('teacher-dashboard')).toBeTruthy();

      mockAuthValue = {
        ...mockAuthValue,
        profile: { ...mockAuthValue.profile, role: 'admin' },
      };
      const adminHarness = createTestHarness(() => React.createElement(HomeScreen));
      await adminHarness.settle();
      expect(adminHarness.findByTestId('admin-dashboard')).toBeTruthy();
    });
  });
});
