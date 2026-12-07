import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { markTutorialCompleted } from '@/lib/tutorialStorage';

export type TutorialScreen = 'dashboard' | 'courses' | 'live_classes' | 'notifications' | 'applications';

export const TUTORIAL_STEP_ORDER: TutorialScreen[] = [
  'dashboard',
  'courses',
  'live_classes',
  'notifications',
  'applications',
];

type TutorialContextType = {
  showTutorial: boolean;
  setShowTutorial: (v: boolean) => void;
  currentStep: TutorialScreen | null;
  setCurrentStep: (s: TutorialScreen | null) => void;
  completedSteps: Set<TutorialScreen>;
  markStepComplete: (s: TutorialScreen) => void;
  dismissTutorial: () => void;
};

type TutorialProviderProps = {
  children: React.ReactNode;
  autoShowOnMount?: boolean;
  initialStep?: TutorialScreen;
};

const TutorialContext = createContext<TutorialContextType | null>(null);

export function TutorialProvider({ children, autoShowOnMount = false, initialStep = 'dashboard' }: TutorialProviderProps) {
  const [showTutorial, setShowTutorialState] = useState(false);
  const [currentStep, setCurrentStep] = useState<TutorialScreen | null>(null);
  const [completedSteps, setCompletedSteps] = useState(new Set<TutorialScreen>());
  const [tutorialAutoShown, setTutorialAutoShown] = useState(false);

  const setShowTutorial = useCallback((v: boolean) => {
    setShowTutorialState(v);
    if (!v) {
      void markTutorialCompleted();
    }
  }, []);

  const dismissTutorial = useCallback(() => {
    setShowTutorialState(false);
    void markTutorialCompleted();
  }, []);

  useEffect(() => {
    if (!tutorialAutoShown && autoShowOnMount) {
      setCurrentStep(initialStep);
      setShowTutorialState(true);
      setTutorialAutoShown(true);
    }
  }, [autoShowOnMount, initialStep, tutorialAutoShown]);

  const markStepComplete = useCallback((s: TutorialScreen) => {
    setCompletedSteps((prev) => new Set([...prev, s]));
  }, []);

  return (
    <TutorialContext.Provider
      value={{
        showTutorial,
        setShowTutorial,
        currentStep,
        setCurrentStep,
        completedSteps,
        markStepComplete,
        dismissTutorial,
      }}
    >
      {children}
    </TutorialContext.Provider>
  );
}

export function useTutorial() {
  const ctx = useContext(TutorialContext);
  if (!ctx) {
    return {
      showTutorial: false,
      setShowTutorial: () => {},
      currentStep: null,
      setCurrentStep: () => {},
      completedSteps: new Set<TutorialScreen>(),
      markStepComplete: () => {},
      dismissTutorial: () => {},
    };
  }
  return ctx;
}
