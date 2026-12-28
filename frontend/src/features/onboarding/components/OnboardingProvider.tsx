import useMediaQuery from '@mui/material/useMediaQuery';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useMe } from '../../auth/providers/session';
import {
  onboardingKey,
  readOnboarding,
  saveOnboarding,
  type OnboardingOutcome,
} from '../lib/storage';
import { buildTour, skippedHelpStep, type TourStep } from '../lib/steps';
import { OnboardingDialog } from './OnboardingDialog';
import '../styles/onboarding.css';

type Phase =
  | { kind: 'idle' }
  | { kind: 'welcome' }
  | {
      kind: 'tour';
      steps: TourStep[];
      index: number;
      /** Resultado ya decidido (por ejemplo, al saltear desde la bienvenida). */
      outcome?: OnboardingOutcome;
    };

const OnboardingContext = createContext<{ start: () => void } | null>(null);

export function useOnboarding() {
  const context = useContext(OnboardingContext);
  if (!context) throw new Error('useOnboarding requiere OnboardingProvider');
  return context;
}

/**
 * Bienvenida y recorrido guiado sobre Inicio. Se ofrece una vez por usuario y
 * taller en este navegador; después se abre desde el botón de ayuda.
 */
export function OnboardingProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const me = useMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const desktop = useMediaQuery('(min-width: 900px)', { noSsr: true });
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const key = me ? onboardingKey(me) : null;
  const home = pathname === '/';

  useEffect(() => {
    if (!home || !key) return;
    if (readOnboarding(key) === null)
      setPhase((previous) =>
        previous.kind === 'idle' ? { kind: 'welcome' } : previous,
      );
    // El recorrido señala elementos de Inicio: al salir de allí se cierra. Va en la limpieza
    // para no cerrar uno recién abierto desde otra pantalla.
    return () => setPhase({ kind: 'idle' });
  }, [home, key]);

  const start = useCallback(() => {
    if (!me) return;
    setPhase({ kind: 'tour', steps: buildTour(me, desktop), index: 0 });
    if (!home) void navigate('/');
  }, [me, desktop, home, navigate]);

  const value = useMemo(() => ({ start }), [start]);

  function finish(outcome: OnboardingOutcome) {
    if (key)
      saveOnboarding(
        key,
        phase.kind === 'tour' && phase.outcome ? phase.outcome : outcome,
      );
    setPhase({ kind: 'idle' });
  }

  function move(offset: number) {
    if (phase.kind !== 'tour') return;
    const index = phase.index + offset;
    if (index >= phase.steps.length) return finish('done');
    setPhase({ ...phase, index: Math.max(0, index) });
  }

  return (
    <OnboardingContext.Provider value={value}>
      {children}
      {me && phase.kind !== 'idle' && (
        <OnboardingDialog
          me={me}
          view={
            phase.kind === 'welcome'
              ? { kind: 'welcome', stepCount: buildTour(me, desktop).length }
              : { kind: 'step', steps: phase.steps, index: phase.index }
          }
          onStart={start}
          onSkip={() => {
            if (key) saveOnboarding(key, 'skipped');
            // Antes de cerrar se muestra dónde queda el botón de ayuda.
            setPhase({
              kind: 'tour',
              steps: [skippedHelpStep],
              index: 0,
              outcome: 'skipped',
            });
          }}
          onBack={() => move(-1)}
          onNext={() => move(1)}
          onClose={() => finish('skipped')}
        />
      )}
    </OnboardingContext.Provider>
  );
}
