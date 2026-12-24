import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useMe } from '../../auth/providers/session';
import { Dashboard } from '../components/Dashboard';
import { IntakeModal } from '../../work-orders/pages/IntakePage';
import { orderPath } from '../../work-orders/api/work-orders';

const dateLabel = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function HomePage() {
  const me = useMe();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const canSearch = me.permissions.includes('workOrders.read');

  // HIS-01 · La búsqueda de Inicio abre los resultados en Buscar en el taller.
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.elements.namedItem('q');
    const q = field instanceof HTMLInputElement ? field.value.trim() : '';
    void navigate(q ? `/buscar?${new URLSearchParams({ q })}` : '/buscar');
  }

  return (
    <main className="home-page">
      <div className="home-toolbar">
        <p>{me.workshop.name} / Inicio</p>
        <form role="search" onSubmit={search}>
          <label className="home-search" data-tour="search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              autoComplete="off"
              name="q"
              aria-label="Buscar patente, cliente u orden"
              placeholder="Buscar patente, cliente u OT"
              disabled={!canSearch}
            />
          </label>
        </form>
      </div>
      <div className="home-content">
        {/* En celular el encabezado es el panel azul noche del diseño y lleva el
            ingreso; en PC el botón queda a la derecha del título. */}
        <header className="home-heading">
          <div>
            <p className="home-date">{dateLabel.format(new Date())}</p>
            <h1>
              Hoy en el <span>taller.</span>
            </h1>
          </div>
          {me.permissions.includes('workOrders.open') && (
            <>
              <button
                type="button"
                className="home-desktop-intake home-intake-link"
                data-tour="intake"
                aria-haspopup="dialog"
                onClick={() => setCreating(true)}
              >
                + NUEVO INGRESO
              </button>
              <button
                type="button"
                className="home-mobile-intake-button"
                data-tour="intake-mobile"
                aria-haspopup="dialog"
                onClick={() => setCreating(true)}
              >
                + NUEVO INGRESO
              </button>
            </>
          )}
        </header>

        <Dashboard me={me} />
      </div>
      {creating && me.permissions.includes('workOrders.open') && (
        <IntakeModal
          busy={busy}
          onDismiss={() => setCreating(false)}
          onPending={setBusy}
          onCreated={(order) => {
            setCreating(false);
            void navigate(orderPath(order.id), {
              state: { createdOrder: order },
            });
          }}
        />
      )}
    </main>
  );
}
