import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toApiError } from '../../../../shared/api/http';
import { Alert, useSuccessNotice } from '../../../../shared/ui/Alert';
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
      <Link to="/perfil">‹ Mi perfil</Link>
      <p className="account-eyebrow">Cuenta / Confirmación</p>
      <h1>Cerrar sesión</h1>
      <p className="muted">
        {me?.workshop.name} · {me?.user.name}
      </p>
      <section className="account-page-panel" aria-labelledby="logout-detail">
        <h2 id="logout-detail">Detalle</h2>
        <div className="account-logout-notice">
          <strong>Cerrar sesión</strong>
          <p>Podés iniciar sesión de nuevo con tu cuenta del taller.</p>
        </div>
        {error && <Alert tone="error">No se cerró la sesión. {error}</Alert>}
        <div className="auth-actions">
          <button type="button" disabled={busy} onClick={() => void onLogout()}>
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
