import { type SubmitEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError, toApiError } from '../../../../shared/api/http';
import { Alert, useSuccessNotice } from '../../../../shared/ui/Alert';
import { Field } from '../../../../shared/ui/Field';
import { login } from '../../api/auth';
import { AuthScreen } from '../../components/AuthScreen';
import { GoogleAccess, GoogleFeedback } from '../../components/GoogleAccess';
import { useSession } from '../../providers/session';

export function LoginPage() {
  const notify = useSuccessNotice();
  const { state, setMe } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  if (state.status === 'authenticated') return <Navigate to="/" replace />;
  if (
    error?.code === 'ACCESS_DISABLED' ||
    new URLSearchParams(location.search).get('google') === 'disabled'
  ) {
    return (
      <AuthScreen
        variant="notice"
        tone="danger"
        title="Cuenta desactivada"
        badge="Acceso al taller"
        description="Consultá con la persona administradora de tu taller."
      >
        <Link
          className="button-link primary"
          to="/login"
          replace
          onClick={() => setError(null)}
        >
          Volver al inicio
        </Link>
      </AuthScreen>
    );
  }
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = form.get('email');
    const password = form.get('password');
    setSubmitting(true);
    setError(null);
    try {
      setMe(
        await login(
          typeof email === 'string' ? email : '',
          typeof password === 'string' ? password : '',
        ),
      );
      notify('Sesión iniciada.');
      await navigate(from, { replace: true });
    } catch (error_) {
      setError(toApiError(error_));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen
      variant="login"
      title="Ingresá a tu taller"
      description="Entrá con tu cuenta de Google o con tu email."
      badge="Acceso seguro"
    >
      <GoogleFeedback search={location.search} />
      {error && <Alert tone="error">{error.message}</Alert>}
      <GoogleAccess first />
      <form className="auth-form" onSubmit={onSubmit} noValidate>
        <h2 className="form-section-title">Inicio de sesión</h2>
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          error={error?.fields.email}
        />
        <div className="auth-password">
          <Field
            label="Contraseña"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            error={error?.fields.password}
          />
          <Link className="auth-forgot" to="/recuperar-contrasena">
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <button type="submit" disabled={submitting}>
          {submitting ? 'Ingresando…' : 'Iniciar sesión'}
        </button>
      </form>
      <p className="auth-signup">
        ¿Todavía no tenés cuenta? <Link to="/registro">Registrá tu taller</Link>
      </p>
    </AuthScreen>
  );
}
