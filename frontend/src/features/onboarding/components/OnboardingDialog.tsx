import CloseRounded from '@mui/icons-material/CloseRounded';
import WavingHandOutlined from '@mui/icons-material/WavingHandOutlined';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import type { Me } from '../../auth/api/auth';
import { findTarget, placeCard, type Box } from '../lib/placement';
import type { TourStep } from '../lib/steps';

export type OnboardingView =
  | { kind: 'welcome'; stepCount: number }
  | { kind: 'step'; steps: TourStep[]; index: number };

type Props = Readonly<{
  me: Me;
  view: OnboardingView;
  onStart: () => void;
  onSkip: () => void;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}>;

const SPOTLIGHT_PADDING = 6;

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

const reducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Mide el destino del paso. Mientras la página se desplaza o cambia de tamaño,
 * `tracking` desactiva las transiciones para que el foco siga al elemento sin
 * retraso; al cambiar de paso, el foco se desliza hasta el nuevo destino.
 */
function useTargetBox(step: TourStep | null) {
  const [box, setBox] = useState<Box | null>(null);
  const [tracking, setTracking] = useState(false);
  useLayoutEffect(() => {
    if (!step) {
      setBox(null);
      return;
    }
    const initial = findTarget(step.targets);
    if (initial) {
      const rect = initial.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight)
        initial.scrollIntoView({
          block: 'center',
          inline: 'nearest',
          behavior: reducedMotion() ? 'auto' : 'smooth',
        });
    }
    function measure() {
      const target = findTarget(step!.targets);
      if (!target) return setBox(null);
      const { top, left, width, height } = target.getBoundingClientRect();
      setBox((previous) =>
        previous &&
        previous.top === top &&
        previous.left === left &&
        previous.width === width &&
        previous.height === height
          ? previous
          : { top, left, width, height },
      );
    }
    let frame = 0;
    let settle = 0;
    function follow() {
      setTracking(true);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
      window.clearTimeout(settle);
      settle = window.setTimeout(() => setTracking(false), 150);
    }
    measure();
    // Cambios de tamaño sin evento de ventana: datos que terminan de cargar,
    // la barra de desplazamiento que aparece o desaparece.
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(follow) : null;
    observer?.observe(document.documentElement);
    if (initial) observer?.observe(initial);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      observer?.disconnect();
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [step]);
  return { box, tracking };
}

export function OnboardingDialog({
  me,
  view,
  onStart,
  onSkip,
  onBack,
  onNext,
  onClose,
}: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = view.kind === 'step' ? view.steps[view.index] : null;
  // Se abre antes de medir: al abrirse se bloquea el scroll de la página y,
  // si se midiera antes, el foco quedaría corrido respecto del elemento.
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus();
    };
  }, []);
  const { box, tracking } = useTargetBox(step);
  const [position, setPosition] = useState<CSSProperties | null>(null);

  // Cada paso nuevo lleva el foco al título para que se anuncie.
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [view.kind, step]);

  useLayoutEffect(() => {
    if (!box || !card.current) return setPosition(null);
    const { offsetWidth: width, offsetHeight: height } = card.current;
    const { top, left } = placeCard(
      box,
      { width, height },
      { width: window.innerWidth, height: window.innerHeight },
    );
    setPosition({ top, left });
  }, [box, step]);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (view.kind !== 'step') return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      onNext();
    } else if (event.key === 'ArrowLeft' && view.index > 0) {
      event.preventDefault();
      onBack();
    }
  }

  const total = view.kind === 'step' ? view.steps.length : 0;
  const last = view.kind === 'step' && view.index === total - 1;

  return (
    <dialog
      ref={dialog}
      className={`tour-dialog${tracking ? ' tour-tracking' : ''}`}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onCancel={(event) => {
        event.preventDefault();
        if (view.kind === 'welcome') onSkip();
        else onClose();
      }}
      onKeyDown={onKeyDown}
    >
      {box ? (
        <div
          className="tour-spotlight"
          aria-hidden="true"
          style={{
            top: box.top - SPOTLIGHT_PADDING,
            left: box.left - SPOTLIGHT_PADDING,
            width: box.width + SPOTLIGHT_PADDING * 2,
            height: box.height + SPOTLIGHT_PADDING * 2,
          }}
        />
      ) : (
        <div className="tour-backdrop" aria-hidden="true" />
      )}

      <div
        // Cada paso monta una tarjeta nueva: aparece en su lugar con un fundido
        // en vez de cruzar la pantalla desde el paso anterior.
        key={step?.id ?? 'welcome'}
        ref={card}
        className={`tour-card${view.kind === 'welcome' ? ' tour-welcome' : ''}${position ? '' : ' tour-card-centered'}`}
        style={position ?? undefined}
      >
        {view.kind === 'welcome' ? (
          <>
            <span className="tour-welcome-icon" aria-hidden="true">
              <WavingHandOutlined />
            </span>
            <p className="tour-eyebrow">{me.workshop.name}</p>
            <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
              ¡Hola, {firstName(me.user.name)}! Te damos la bienvenida
            </h2>
            <div id={`${id}-body`}>
              <p>
                En menos de un minuto te mostramos dónde está cada cosa para que
                empieces a trabajar.
              </p>
              <p className="tour-hint">
                Son {view.stepCount} pasos. Podés saltearlo y verlo más tarde
                desde el botón de ayuda.
              </p>
            </div>
            <div className="tour-actions">
              <button type="button" className="secondary" onClick={onSkip}>
                Ahora no
              </button>
              <button type="button" onClick={onStart}>
                Empezar recorrido
              </button>
            </div>
          </>
        ) : (
          step && (
            <>
              <div className="tour-card-header">
                {total > 1 ? (
                  <p className="tour-eyebrow">
                    Paso {view.index + 1} de {total}
                  </p>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  className="tour-close"
                  aria-label="Cerrar recorrido"
                  title="Cerrar recorrido"
                  onClick={onClose}
                >
                  <CloseRounded />
                </button>
              </div>
              <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
                {step.title}
              </h2>
              <p id={`${id}-body`}>{step.body}</p>
              {total > 1 && (
                <div className="tour-progress" aria-hidden="true">
                  {view.steps.map((item, index) => (
                    <span
                      key={item.id}
                      className={index === view.index ? 'active' : undefined}
                    />
                  ))}
                </div>
              )}
              <div className="tour-actions">
                {total > 1 && !last && (
                  <button
                    type="button"
                    className="link-button tour-skip"
                    onClick={onClose}
                  >
                    Saltear recorrido
                  </button>
                )}
                {view.index > 0 && (
                  <button type="button" className="secondary" onClick={onBack}>
                    Anterior
                  </button>
                )}
                <button type="button" onClick={onNext}>
                  {total === 1 ? 'Entendido' : last ? 'Finalizar' : 'Siguiente'}
                </button>
              </div>
            </>
          )
        )}
      </div>
    </dialog>
  );
}
