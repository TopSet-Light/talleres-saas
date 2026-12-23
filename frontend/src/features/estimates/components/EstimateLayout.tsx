import useMediaQuery from '@mui/material/useMediaQuery';
import type { ReactNode } from 'react';
import { Link, useLocation, type LinkProps } from 'react-router';
import { Alert } from '../../../shared/ui/Alert';
import {
  BackButton,
  type BackDestination,
} from '../../../shared/ui/BackButton';
import type { EstimateStatus } from '../api/estimates';
import { estimateStatuses, pesos, scaledDecimal } from '../lib/format';
import '../styles/estimates.css';
import '../styles/estimate-pages.css';

export const estimatesUrl = '/presupuestos';
export const estimateUrl = (id: string) =>
  estimatesUrl + '/' + encodeURIComponent(id);

export const useDesktop = () => useMediaQuery('(min-width: 900px)');

export function useEstimateList() {
  const { state, pathname, search } = useLocation();
  const filters = pathname === estimatesUrl ? search : state?.estimateFilters;
  const estimateFilters =
    typeof filters === 'string' && filters.startsWith('?') ? filters : '';
  return { to: estimatesUrl + estimateFilters, state: { estimateFilters } };
}

export function EstimateLink(props: Omit<LinkProps, 'state'>) {
  const list = useEstimateList();
  return <Link {...props} state={list.state} />;
}

/** Página de la sección: contexto, título con acento celeste y acciones. */
export function EstimateLayout({
  title,
  accent,
  eyebrow,
  long = false,
  back,
  actions,
  children,
}: Readonly<{
  title?: string;
  /** Parte final del título, en celeste en la PC. */
  accent?: string;
  eyebrow?: ReactNode;
  /** Título de palabras largas: más chico en el celular. */
  long?: boolean;
  /** Por defecto vuelve al listado; `null` lo oculta. */
  back?: BackDestination | null;
  actions?: ReactNode;
  children: ReactNode;
}>) {
  const list = useEstimateList();
  const destination =
    back === undefined ? { to: list.to, label: 'Volver a presupuestos' } : back;
  return (
    <main className="estimate-page quote-page">
      <header className="quote-heading">
        {destination && (
          <BackButton
            {...destination}
            state={
              destination.to.startsWith(estimatesUrl + '/')
                ? list.state
                : undefined
            }
          />
        )}
        <div className="quote-title">
          {eyebrow && <p className="quote-eyebrow">{eyebrow}</p>}
          <h1
            data-long={long || undefined}
            // El número va partido en dos colores, pero se lee entero.
            aria-label={accent && (title ?? '') + accent}
          >
            {title}
            {accent && <span className="quote-title-accent">{accent}</span>}
            <span className="quote-title-accent quote-title-dot" aria-hidden>
              .
            </span>
          </h1>
        </div>
        {actions && <div className="quote-heading-actions">{actions}</div>}
      </header>
      {children}
    </main>
  );
}

export function EstimateStatusBadge({
  status,
}: Readonly<{ status: EstimateStatus }>) {
  return (
    <span className="quote-pill" data-status={status}>
      {estimateStatuses[status]}
    </span>
  );
}

export function EstimateTotals({
  subtotal,
  discount,
  discountLabel = 'Descuento',
  total,
  className = 'estimate-amounts',
}: Readonly<{
  subtotal: string | bigint;
  discount: string | bigint;
  discountLabel?: string;
  total: string | bigint;
  className?: string;
}>) {
  const discountCents =
    typeof discount === 'string' ? scaledDecimal(discount, 2) : discount;
  return (
    <dl className={className}>
      <div>
        <dt>Subtotal</dt>
        <dd>{pesos(subtotal)}</dd>
      </div>
      <div>
        <dt>{discountLabel}</dt>
        <dd>
          {discountCents > 0n ? '−' : ''}
          {pesos(discountCents)}
        </dd>
      </div>
      <div className="estimate-total">
        <dt>Total</dt>
        <dd>{pesos(total)}</dd>
      </div>
    </dl>
  );
}

/** Error de una acción, junto al formulario o al botón que falló. */
export function EstimateError({
  title,
  message,
  retry,
}: Readonly<{ title: string; message: string; retry?: () => void }>) {
  return (
    <Alert tone="error">
      <strong>{title}</strong>
      <p>{message}</p>
      {retry && (
        <button type="button" className="secondary" onClick={retry}>
          Reintentar
        </button>
      )}
    </Alert>
  );
}

/** Error de carga en el lugar del dato que falta. */
export function EstimateLoadError({
  title,
  message,
  retry,
  card = true,
}: Readonly<{
  title: string;
  message: string;
  retry: () => void;
  card?: boolean;
}>) {
  return (
    <div className={card ? 'quote-card quote-message' : 'quote-message'}>
      <div role="alert">
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
      <button type="button" className="secondary" onClick={retry}>
        Reintentar
      </button>
    </div>
  );
}
