import { RecordSkeleton } from '../../../../shared/ui/RecordSkeleton';
import { type SubmitEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError, toApiError } from '../../../../shared/api/http';
import {
  formatDateTime,
  ROLE_LABELS,
  tokenFromHash,
} from '../../../../shared/lib/format';
import { Alert } from '../../../../shared/ui/Alert';
import { Field } from '../../../../shared/ui/Field';
import {
  acceptInvitation,
  InvitationPreview,
  previewInvitation,
} from '../../api/auth';
import { PASSWORD_HINT } from '../../lib/password';
import { GoogleAccess, GoogleFeedback } from '../../components/GoogleAccess';
import { AuthScreen } from '../../components/AuthScreen';
import { useSession } from '../../providers/session';

type State =
  | { kind: 'loading' }
  | { kind: 'invalid'; error: ApiError }
  | { kind: 'ready'; invitation: InvitationPreview };

export function AcceptInvitationPage() {
  const { hash, search } = useLocation();
  const token = tokenFromHash(hash);
  return <InvitationForm key={token ?? ''} token={token} search={search} />;
}

function InvitationForm({
  token,
  search,
}: Readonly<{
  token: ReturnType<typeof tokenFromHash>;
  search: string;
}>) {
  const [state, setState] = useState<State>(
    token
      ? { kind: 'loading' }
      : {
          kind: 'invalid',
          error: new ApiError(
            400,
            'El enlace no es válido. Abrilo de nuevo desde el email.',
            'INVALID_TOKEN',
          ),
        },
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { setMe } = useSession();
  const navigate = useNavigate();

  useEffect(() => {
    if (!token) return;
    let active = true;
    previewInvitation(token)
      .then((invitation) => {
        if (active) setState({ kind: 'ready', invitation });
      })
      .catch((error_) => {
        if (active) setState({ kind: 'invalid', error: toApiError(error_) });
      });
    return () => {
      active = false;
    };
  }, [token, attempt]);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const form = new FormData(event.currentTarget);
    const readText = (name: string) => {
      const value = form.get(name);
      return typeof value === 'string' ? value : '';
    };
    const password = readText('password');
    if (password !== readText('passwordConfirm')) {
      setError(
        new ApiError(400, 'Revisá los datos ingresados.', 'VALIDATION_ERROR', {
          passwordConfirm: 'Las contraseñas no coinciden.',
        }),
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      // La API inicia la sesión al aceptar: se entra directo al taller.
      setMe(
        await acceptInvitation({ token, name: readText('name'), password }),
      );
      void navigate('/', { replace: true });
    } catch (error_) {
      const failure = toApiError(error_);
      if (
        ['INVALID_TOKEN', 'INVITATION_EXPIRED', 'INVITATION_USED'].includes(
          failure.code ?? '',
        )
      ) {
        setState({ kind: 'invalid', error: failure });
      } else {
        setError(failure);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (state.kind === 'invalid') {
    const used = state.error.code === 'INVITATION_USED';
    let title = 'Invitación no disponible';
    if (state.error.code === 'INVITATION_EXPIRED') {
      title = 'Invitación vencida';
    } else if (used) {
      title = 'Invitación ya utilizada';
    }
    return (
      <AuthScreen
        variant="notice"
        tone="warning"
        title={title}
        description={state.error.message}
        badge="Acceso al taller"
      >
        {token &&
          (state.error.status === 0 ||
            state.error.status >= 500 ||
            state.error.status === 429) && (
            <button
              type="button"
              onClick={() => {
                setState({ kind: 'loading' });
                setAttempt(attempt + 1);
              }}
            >
              Reintentar
            </button>
          )}
        <Link className="button-link primary" to="/login">
          {used ? 'Iniciar sesión' : 'Volver al inicio'}
        </Link>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      variant="card"
      title="Aceptá tu invitación"
      badge="Acceso al taller"
    >
      {state.kind === 'loading' && (
        <RecordSkeleton label="Revisando la invitación…" variant="compact" />
      )}
      {state.kind === 'ready' && (
        <>
          <p>
            Te invitaron a <strong>{state.invitation.workshopName}</strong> con
            el rol <strong>{ROLE_LABELS[state.invitation.role]}</strong>. La
            invitación vence el {formatDateTime(state.invitation.expiresAt)}.
          </p>
          <GoogleFeedback search={search} />
          {error && <Alert tone="error">{error.message}</Alert>}
          {token && <GoogleAccess first invitationToken={token} />}
          <form className="auth-form" onSubmit={onSubmit} noValidate>
            <Field
              label="Email"
              name="email"
              type="email"
              value={state.invitation.email}
              readOnly
            />
            <Field
              label="Tu nombre"
              name="name"
              autoComplete="name"
              required
              maxLength={160}
              error={error?.fields.name}
            />
            <Field
              label="Contraseña"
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
            <button type="submit" disabled={submitting}>
              {submitting ? 'Aceptando…' : 'Aceptar invitación'}
            </button>
          </form>
        </>
      )}
    </AuthScreen>
  );
}
