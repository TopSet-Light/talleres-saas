import HelpOutlineRounded from '@mui/icons-material/HelpOutlineRounded';
import { useOnboarding } from './OnboardingProvider';

const LABEL = 'Ver recorrido guiado';

/** Vuelve a abrir el recorrido desde cualquier pantalla. */
export function TourButton({
  variant,
}: Readonly<{ variant: 'sidebar' | 'mobile' }>) {
  const { start } = useOnboarding();
  return (
    <button
      type="button"
      className={`tour-button tour-button-${variant}`}
      data-tour={variant === 'sidebar' ? 'help' : 'help-mobile'}
      aria-label={LABEL}
      title={LABEL}
      onClick={start}
    >
      <HelpOutlineRounded />
      {variant === 'sidebar' && <span>Recorrido guiado</span>}
    </button>
  );
}
