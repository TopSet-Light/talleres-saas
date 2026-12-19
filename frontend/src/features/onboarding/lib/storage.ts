import type { Me } from '../../auth/api/auth';

export type OnboardingOutcome = 'done' | 'skipped';

// Cambiar la versión vuelve a ofrecer el recorrido cuando cambie su contenido.
const VERSION = 'v1';

export const onboardingKey = (me: Me) =>
  `onboarding.${VERSION}.${me.workshop.id}.${me.user.id}`;

/**
 * `null` solo si nunca se respondió. Si el navegador no permite guardar datos,
 * se considera visto para no ofrecerlo en cada carga.
 */
export function readOnboarding(key: string): OnboardingOutcome | null {
  try {
    const value = localStorage.getItem(key);
    return value === 'done' || value === 'skipped' ? value : null;
  } catch {
    return 'skipped';
  }
}

export function saveOnboarding(key: string, outcome: OnboardingOutcome) {
  try {
    localStorage.setItem(key, outcome);
  } catch {
    // Sin almacenamiento el recorrido se puede seguir abriendo desde Ayuda.
  }
}
