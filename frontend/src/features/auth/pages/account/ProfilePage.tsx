import LogoutRounded from '@mui/icons-material/LogoutRounded';
import { useState } from 'react';
import { Link } from 'react-router';
import { toApiError } from '../../../../shared/api/http';
import { ROLE_LABELS, initials } from '../../../../shared/lib/format';
import { Alert, useSuccessNotice } from '../../../../shared/ui/Alert';
import { BackButton } from '../../../../shared/ui/BackButton';
import { unlinkGoogle } from '../../api/auth';
import { useGoogleAvailability } from '../../hooks/useGoogleAvailability';
import { useMe, useSession } from '../../providers/session';

export function ProfilePage() {
  const notify = useSuccessNotice();
  const me = useMe();
  const { setMe } = useSession();
  const google = useGoogleAvailability();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!me) return null;

  async function onUnlink() {
    if (!me) return;
    setBusy(true);
    setError(undefined);
    try {
      await unlinkGoogle();
      notify('Cuenta de Google desvinculada.');
      setMe({ ...me, googleLinked: false });
    } catch (error_) {
      setError(toApiError(error_).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="account-page">
      <div className="heading-with-back">
        <BackButton
          className="account-mobile-only"
          to="/mas"
          label="Volver al menú"
        />
        <div>
          <h1>Mi perfil</h1>
          <p className="muted">{me.workshop.name} · Sucursal única</p>
        </div>
      </div>
      <section className="account-page-panel" aria-label="Mi cuenta">
        <div className="account-identity">
          <span className="account-avatar" aria-hidden="true">
            {initials(me.user.name)}
          </span>
          <span>
            <strong>{me.user.name}</strong>
            <small>{ROLE_LABELS[me.role]}</small>
          </span>
        </div>
        <dl className="account-field">
          <dt>Correo</dt>
          <dd>{me.user.email}</dd>
        </dl>
      </section>
      {(google === 'available' || me.googleLinked) && (
        <section
          className="account-page-panel"
          aria-labelledby="google-account"
        >
          <h2 id="google-account">Cuenta de Google</h2>
          {!me.googleLinked && (
            <p className="muted">
              Entrá con un toque usando tu cuenta de Google.
            </p>
          )}
          {error && <Alert tone="error">{error}</Alert>}
          {me.googleLinked ? (
            <>
              <output>Google vinculado</output>
              {me.passwordConfigured ? (
                <button
                  className="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void onUnlink()}
                >
                  {busy ? 'Desvinculando…' : 'Desvincular Google'}
                </button>
              ) : (
                <Link to="/recuperar-contrasena">Crear una contraseña</Link>
              )}
            </>
          ) : (
            <a className="button-link" href="/api/auth/google/link/start">
              Vincular con Google
            </a>
          )}
        </section>
      )}
      <Link className="button-link account-logout-link" to="/cerrar-sesion">
        <LogoutRounded aria-hidden="true" />
        Cerrar sesión
      </Link>
    </main>
  );
}
