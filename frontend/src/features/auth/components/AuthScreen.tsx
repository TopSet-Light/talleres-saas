import { ProductLogo } from '../../../shared/ui/ProductLogo';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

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
  variant?: 'access' | 'login' | 'card' | 'notice';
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
            <ProductLogo />
            <span className="desktop-brand-label">Espacio de trabajo</span>
          </Link>
          <span className="mobile-access-label">Acceso</span>
        </header>
        <div className="auth-card">
          {heading}
          {children}
        </div>
      </main>
    );

  // Ingreso, registro y recuperación: la marca con el titular y, al lado (o debajo en
  // celular), el formulario en una tarjeta. La etiqueta queda solo en los avisos.
  return (
    <main className={`auth-screen auth-split auth-screen-${variant}`}>
      <header className="auth-hero">
        <Link to="/login" className="auth-brand-link">
          <ProductLogo />
        </Link>
        <p className="auth-hero-title">
          Tu taller,
          <br />
          <span>a fondo.</span>
        </p>
        <p className="auth-hero-text">
          Órdenes, presupuestos, agenda, stock y cobros. Todo el taller en una
          sola pantalla.
        </p>
      </header>
      <div className="auth-card">
        <div className="auth-heading">
          <h1>{title}</h1>
          {description && <p className="muted">{description}</p>}
        </div>
        {children}
      </div>
      <footer className="auth-footer">
        © {new Date().getFullYear()} TS Garage
      </footer>
    </main>
  );
}
