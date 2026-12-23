import { RecordSkeleton } from '../../../../shared/ui/RecordSkeleton';
import { useEffect, useState, type SubmitEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError, toApiError } from '../../../../shared/api/http';
import { Alert } from '../../../../shared/ui/Alert';
import { Field } from '../../../../shared/ui/Field';
import { tokenFromHash } from '../../../../shared/lib/format';
import { AuthScreen } from '../../components/AuthScreen';
import {
  forgotPassword,
  previewPasswordReset,
  resetPassword,
} from '../../api/auth';
import { PASSWORD_HINT } from '../../lib/password';
import { useSession } from '../../providers/session';

type Preview =
  | { kind: 'loading' }
  | { kind: 'ready'; email: string }
  | { kind: 'error'; error: ApiError };

export function RecoveryPage({ reset = false }: { reset?: boolean }) {
  const { hash } = useLocation();
  const token = tokenFromHash(hash) ?? '';
  return reset ? <ResetForm key={token} token={token} /> : <RecoveryForm />;
}

function RecoveryForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [message, setMessage] = useState<string>();

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const emailEntry = new FormData(event.currentTarget).get('email');
    const email = typeof emailEntry === 'string' ? emailEntry : '';
    setBusy(true);
    setError(undefined);
    try {
      setMessage((await forgotPassword(email)).message);
    } catch (error_) {
      setError(toApiError(error_));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen
      variant={message ? 'notice' : 'access'}
      tone={message ? 'success' : 'info'}
      title={message ? 'Revisá tu correo' : 'Recuperar contraseña'}
      description={
        message
          ? 'Revisá también la carpeta de spam. El enlace vence en una hora.'
          : 'Solicitá un enlace para volver a ingresar.'
      }
      badge="Acceso al taller"
    >
      {error && <Alert tone="error">{error.message}</Alert>}
      {message ? (
        <>
          <Alert tone="success" persistent>
            {message}
          </Alert>
          <button
            className="secondary"
            type="button"
            onClick={() => setMessage(undefined)}
          >
            Solicitar otro enlace
          </button>
        </>
      ) : (
        <form className="auth-form" onSubmit={submit} noValidate>
          <h2 className="form-section-title">Cuenta</h2>
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            required
            error={error?.fields.email}
          />
          <button type="submit" disabled={busy}>
            {busy ? 'Enviando…' : 'Enviar enlace'}
          </button>
        </form>
      )}
      <Link className={`button-link${message ? ' primary' : ''}`} to="/login">
        {message ? 'Volver a iniciar sesión' : 'Volver al inicio de sesión'}
      </Link>
    </AuthScreen>
  );
}

function ResetForm({ token }: Readonly<{ token: string }>) {
  const { reload } = useSession();
  const [preview, setPreview] = useState<Preview>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  const [message, setMessage] = useState<string>();

  useEffect(() => {
    if (!token) return;
    let active = true;
    previewPasswordReset(token)
      .then((value) => {
        if (active) setPreview({ kind: 'ready', email: value.email });
      })
      .catch((error_) => {
        if (active) setPreview({ kind: 'error', error: toApiError(error_) });
      });
    return () => {
      active = false;
    };
  }, [token, attempt]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const passwordEntry = form.get('password');
    const password = typeof passwordEntry === 'string' ? passwordEntry : '';
    if (password !== form.get('passwordConfirm')) {
      setError(
        new ApiError(400, 'Revisá los datos ingresados.', 'VALIDATION_ERROR', {
          passwordConfirm: 'Las contraseñas no coinciden.',
        }),
      );
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      setMessage((await resetPassword(token, password)).message);
      await reload();
    } catch (error_) {
      const failure = toApiError(error_);
      if (failure.code === 'INVALID_TOKEN')
        setPreview({ kind: 'error', error: failure });
      else setError(failure);
    } finally {
      setBusy(false);
    }
  }

  const invalid =
    !token ||
    (preview.kind === 'error' && preview.error.code === 'INVALID_TOKEN');
  let title = 'Elegí una nueva contraseña';
  let content;
  if (message) {
    title = 'Contraseña actualizada';
    content = (
      <Alert tone="success" persistent>
        {message}
      </Alert>
    );
  } else if (invalid) {
    title = 'El enlace no es válido';
    content = (
      <>
        <Alert tone="error">El enlace no es válido, ya se usó o venció.</Alert>
        <Link className="button-link" to="/recuperar-contrasena">
          Solicitar otro enlace
        </Link>
      </>
    );
  } else if (preview.kind === 'loading') {
    content = <RecordSkeleton label="Revisando el enlace…" variant="compact" />;
  } else if (preview.kind === 'error') {
    content = (
      <>
        <Alert tone="error">{preview.error.message}</Alert>
        <button
          type="button"
          onClick={() => {
            setPreview({ kind: 'loading' });
            setAttempt((value) => value + 1);
          }}
        >
          Reintentar
        </button>
      </>
    );
  } else {
    content = (
      <>
        <p>Cuenta de {preview.email}</p>
        {error && <Alert tone="error">{error.message}</Alert>}
        <form className="auth-form" onSubmit={submit} noValidate>
          <Field
            label="Nueva contraseña"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            hint={PASSWORD_HINT}
            error={error?.fields.password}
          />
          <Field
            label="Repetí la contraseña"
            name="passwordConfirm"
            type="password"
            autoComplete="new-password"
            required
            error={error?.fields.passwordConfirm}
          />
          <button type="submit" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar contraseña'}
          </button>
        </form>
      </>
    );
  }

  return (
    <AuthScreen title={title} badge="Recuperación de acceso">
      {content}
      <Link className="button-link" to="/login">
        Volver al inicio de sesión
      </Link>
    </AuthScreen>
  );
}
