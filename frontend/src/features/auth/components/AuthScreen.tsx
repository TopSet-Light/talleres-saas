import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AuthShowcase } from './AuthShowcase';

export function AuthScreen({
  title,
  description,
  badge,
  variant = 'access',
  tone = 'info',
  children,
}: Readonly<{
  title: string;
  description?: ReactNode;
  badge?: string;
  variant?: 'access' | 'card' | 'notice';
  tone?: 'info' | 'warning' | 'danger' | 'success';
  children: ReactNode;
}>) {
  const heading = (
    <div className="auth-heading">
      {badge && (
        <span className={`auth-badge auth-badge-${tone}`}>{badge}</span>
      )}
      <h1>{title}</h1>
      {description && <p className="muted">{description}</p>}
    </div>
  );

  // Los avisos (cuenta desactivada, acceso denegado, sesión vencida) también aparecen
  // dentro del espacio de trabajo: conservan la tarjeta centrada.
  if (variant === 'notice')
    return (
      <main className="auth-screen auth-screen-notice">
        <header className="auth-identity">
          <Link to="/login" className="taller-brand">
            <span className="taller-symbol" aria-hidden="true">
              T
            </span>
            <span>
              Tsgarage{' '}
              <span className="desktop-brand-label">· Espacio de trabajo</span>
            </span>
          </Link>
          <span className="mobile-access-label">Acceso</span>
        </header>
        <div className="auth-card">
          {heading}
          {children}
        </div>
      </main>
    );

  // Ingreso, registro y recuperación: formulario a la izquierda y, en pantallas anchas,
  // un panel con lo que ofrece el sistema a la derecha.
  return (
    <main className={`auth-screen auth-split auth-screen-${variant}`}>
      <div className="auth-pane">
        <header className="auth-brand">
          <Link to="/login" className="auth-brand-link">
            <span className="auth-brand-symbol" aria-hidden="true">
              T
            </span>
            <span>
              <strong>Tsgarage</strong>
              <small>Gestión de talleres</small>
            </span>
          </Link>
          {/* En pantallas angostas el panel de la derecha no entra: la frase del sistema
              acompaña a la marca en el encabezado azul. */}
          <p className="auth-brand-tagline">
            Tu taller ordenado: órdenes, presupuestos, agenda y cobros.
          </p>
        </header>
        <div className="auth-card">
          {heading}
          {children}
        </div>
        <footer className="auth-footer">
          © {new Date().getFullYear()} Tsgarage
        </footer>
      </div>
      <AuthShowcase />
    </main>
  );
}
