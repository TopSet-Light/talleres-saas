import useMediaQuery from '@mui/material/useMediaQuery';
import type { ReactNode } from 'react';
import { BackButton } from '../../../shared/ui/BackButton';
import { Link, useLocation, useMatch, type LinkProps } from 'react-router';
import { Alert } from '../../../shared/ui/Alert';
import { useMe } from '../../auth/providers/session';
import type { EstimateStatus } from '../api/estimates';
import { estimateStatuses, pesos, scaledDecimal } from '../lib/format';
import '../styles/estimates.css';

export const estimatesUrl = '/presupuestos';
export const estimateUrl = (id: string) =>
  estimatesUrl + '/' + encodeURIComponent(id);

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

export function EstimateLayout({
  title,
  desktopTitle,
  section,
  subtitle,
  desktopSubtitle,
  back,
  actions,
  children,
}: Readonly<{
  title: string;
  desktopTitle?: string;
  section: string;
  subtitle?: string;
  desktopSubtitle?: string;
  back?: { to: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}>) {
  const me = useMe();
  const list = useEstimateList();
  const desktop = useMediaQuery('(min-width: 900px)');
  const isList = Boolean(useMatch(estimatesUrl));
  const showBack = !isList || !desktop;
  const destination = back ?? {
    to: list.to,
    label: 'Volver a presupuestos',
  };
  return (
    <main className="estimate-page">
      <div className="home-toolbar estimate-toolbar">
        <p>
          {me?.workshop.name} <span aria-hidden="true">/</span>{' '}
          {isList ? 'Presupuestos' : <Link to={list.to}>Presupuestos</Link>}
        </p>
      </div>
      <div className="estimate-content">
        <header className="estimate-heading">
          <div>
            <div className={showBack ? 'heading-with-back' : undefined}>
              {showBack && (
                <BackButton
                  label={destination.label}
                  to={destination.to}
                  state={
                    destination.to.startsWith(estimatesUrl + '/')
                      ? list.state
                      : undefined
                  }
                />
              )}
              <div>
                <p className="estimate-eyebrow">{section}</p>
                <h1>
                  {desktopTitle ? (
                    <>
                      <span className="estimate-desktop">{desktopTitle}</span>
                      <span className="estimate-mobile">{title}</span>
                    </>
                  ) : (
                    title
                  )}
                </h1>
              </div>
            </div>
            {subtitle && (
              <p className="estimate-subtitle">
                {desktopSubtitle ? (
                  <>
                    <span className="estimate-desktop">{desktopSubtitle}</span>
                    <span className="estimate-mobile">{subtitle}</span>
                  </>
                ) : (
                  subtitle
                )}
              </p>
            )}
          </div>
          {actions && <div className="estimate-actions">{actions}</div>}
        </header>
        {children}
      </div>
    </main>
  );
}

export function EstimateStatusBadge({
  status,
}: Readonly<{ status: EstimateStatus }>) {
  return (
    <span className="estimate-badge" data-status={status}>
      {estimateStatuses[status]}
    </span>
  );
}

export function EstimateTotals({
  subtotal,
  discount,
  discountLabel = 'Descuento',
  total,
}: Readonly<{
  subtotal: string | bigint;
  discount: string | bigint;
  discountLabel?: string;
  total: string | bigint;
}>) {
  const discountCents =
    typeof discount === 'string' ? scaledDecimal(discount, 2) : discount;
  return (
    <dl className="estimate-amounts">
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
