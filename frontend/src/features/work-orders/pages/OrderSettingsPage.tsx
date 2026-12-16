import { useState } from 'react';
import { useOrdersBack } from '../components/WorkOrderHeader';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert } from '../../../shared/ui/Alert';
import {
  getOrderSettings,
  saveOrderSettings,
  type OrderSettings,
  type WorkOrderStatus,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from '../components/WorkOrderMutationError';
import { statuses, statusLabels, isClosed } from '../lib/status';
import { checks } from '../lib/inspection';
import { SettingsLayout } from '../../workshop-settings/components/SettingsLayout';
import '../styles/order-settings.css';

export function OrderSettingsPage() {
  const back = useOrdersBack();
  const { result, retry } = useQuery(getOrderSettings, 'order-settings');
  return (
    // Desde el tablero de órdenes se ofrece volver al tablero; desde Configuración, al menú (celular).
    <SettingsLayout
      section="Órdenes"
      description="Elegí las etapas y los controles que usa tu taller."
      back={back}
      className="ot-settings"
    >
      <div className="work-order-content">
        {result.status === 'loading' && (
          <output>Cargando configuración…</output>
        )}
        {result.status === 'error' && (
          <Alert tone="error">
            {result.message} <button onClick={retry}>Reintentar</button>
          </Alert>
        )}
        {result.status === 'success' && (
          <Settings initial={result.data} reload={retry} />
        )}
      </div>
    </SettingsLayout>
  );
}

function Settings({
  initial,
  reload,
}: {
  initial: OrderSettings;
  reload: () => void;
}) {
  const [saved, setSaved] = useState(initial);
  const [disabled, setDisabled] = useState(saved.disabled);
  const [labels, setLabels] = useState(saved.points.map((p) => p.label));
  const [input, setInput] = useState('');
  const [success, setSuccess] = useState(false);
  const { run, error, pending, clearError } = useWorkOrderMutation();
  const name = input.trim().replace(/\s+/g, ' ');
  const normalize = (s: string) =>
    s.normalize('NFC').toLocaleLowerCase('es-AR');
  const duplicate = labels.some(
    (label) => normalize(label) === normalize(name),
  );
  const dirty =
    labels.join('\n') !== saved.points.map((p) => p.label).join('\n') ||
    statuses.some((s) => disabled.includes(s) !== saved.disabled.includes(s));
  function edit() {
    setSuccess(false);
    clearError();
  }
  function toggle(status: WorkOrderStatus) {
    edit();
    setDisabled(
      disabled.includes(status)
        ? disabled.filter((s) => s !== status)
        : [...disabled, status],
    );
  }
  function add() {
    if (!name || duplicate || labels.length >= 60) return;
    edit();
    setLabels([...labels, name]);
    setInput('');
  }
  function save() {
    void run(async () => {
      const updated = await saveOrderSettings({
        version: saved.version,
        disabled,
        labels,
      });
      setSaved(updated);
      setSuccess(true);
    });
  }
  return (
    <div className="work-order-main">
      <fieldset className="ot-options" disabled={pending}>
        <section className="work-order-panel">
          <h2>Estados de la orden</h2>
          <p>
            Se omiten las etapas desactivadas. Para quitar una etapa, mové
            primero sus órdenes a otro estado.
          </p>
          {statuses.map((status) => {
            const fixed = status === 'RECEIVED' || isClosed(status);
            const count = saved.counts[status] ?? 0;
            return (
              <label className="ot-option" key={status}>
                <input
                  type="checkbox"
                  checked={!disabled.includes(status)}
                  disabled={fixed || count > 0}
                  onChange={() => toggle(status)}
                />
                <span>{statusLabels[status]}</span>
                {fixed ? (
                  <small>Fijo</small>
                ) : count > 0 ? (
                  <small>
                    {count} {count === 1 ? 'orden' : 'órdenes'}
                  </small>
                ) : null}
              </label>
            );
          })}
          {!disabled.includes('READY_FOR_DELIVERY') ? null : (
            <p>
              Al entregar se registra también la finalización. Solo Dueño y
              Recepción pueden entregar.
            </p>
          )}
        </section>
        <section className="work-order-panel">
          <h2>Control general del vehículo · {labels.length}</h2>
          <p>
            La lista se aplica a las órdenes sin revisión guardada. Los
            controles ya registrados se conservan.
          </p>
          <form
            className="ot-add"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <label className="field">
              <span>Nuevo control</span>
              <input
                value={input}
                maxLength={100}
                placeholder="Ej. Estado de batería"
                onChange={(e) => {
                  setInput(e.target.value);
                  edit();
                }}
              />
            </label>
            <button
              type="submit"
              className="secondary"
              disabled={!name || duplicate || labels.length >= 60}
            >
              Agregar
            </button>
          </form>
          {duplicate && <p role="alert">Ese control ya está en la lista.</p>}
          {labels.length >= 60 && <p>Alcanzaste el máximo de 60 controles.</p>}
          {!labels.length && (
            <p>
              Sin controles. El control general quedará oculto en las órdenes
              sin revisión.
            </p>
          )}
          {labels.map((label) => (
            <div key={label} className="ot-option">
              <span>{label}</span>
              <button
                type="button"
                className="link-button"
                aria-label={'Quitar ' + label}
                onClick={() => {
                  edit();
                  setLabels(labels.filter((item) => item !== label));
                }}
              >
                Quitar
              </button>
            </div>
          ))}
          <button
            className="secondary"
            type="button"
            onClick={() => {
              edit();
              setLabels(Object.values(checks));
              setInput('');
            }}
          >
            Restablecer los 8 controles iniciales
          </button>
        </section>
      </fieldset>
      <div className="ot-save">
        {success && <Alert tone="success">Configuración guardada.</Alert>}
        <WorkOrderMutationError error={error} />
        {name && (
          <p>Agregá el nuevo control o borrá el texto antes de guardar.</p>
        )}
        <div className="work-order-actions">
          {error?.code === 'SETTINGS_CHANGED' ||
          error?.code === 'STATUS_IN_USE' ? (
            <button onClick={reload}>Recargar configuración</button>
          ) : (
            <button
              className="primary"
              onClick={save}
              disabled={!dirty || !!name || pending}
            >
              {pending ? 'Guardando…' : 'Guardar configuración'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
