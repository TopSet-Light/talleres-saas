import LogoutRounded from '@mui/icons-material/LogoutRounded';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toApiError } from '../../../../shared/api/http';
import { Alert, useSuccessNotice } from '../../../../shared/ui/Alert';
import { BackButton } from '../../../../shared/ui/BackButton';
import { useMe, useSession } from '../../providers/session';

export function ConfirmLogoutPage() {
  const notify = useSuccessNotice();
  const me = useMe();
  const { logout } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function onLogout() {
    setBusy(true);
    setError(undefined);
    try {
      await logout();
      notify('Sesión cerrada.');
      void navigate('/login', { replace: true });
    } catch (error_) {
      setError(toApiError(error_).message);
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
          <h1>Cerrar sesión</h1>
          <p className="muted">
            {me?.workshop.name} · {me?.user.name}
          </p>
        </div>
      </div>
      <section className="account-page-panel" aria-labelledby="logout-detail">
        <h2 id="logout-detail">¿Salir de esta cuenta?</h2>
        <p className="muted">
          Podés iniciar sesión de nuevo con tu cuenta del taller.
        </p>
        {error && <Alert tone="error">No se cerró la sesión. {error}</Alert>}
        <div className="account-actions">
          <button
            type="button"
            className="account-logout-confirm"
            disabled={busy}
            onClick={() => void onLogout()}
          >
            <LogoutRounded aria-hidden="true" />
            {busy ? 'Cerrando…' : 'Cerrar sesión'}
          </button>
          <Link className="button-link" to="/">
            Cancelar
          </Link>
        </div>
      </section>
    </main>
  );
}
