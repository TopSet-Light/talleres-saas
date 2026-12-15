import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { vehicleName, vehiclePlate } from '../../vehicles/lib/format';
import { IntakeForm } from '../../work-orders/pages/IntakePage';
import { orderPath } from '../../work-orders/api/work-orders';
import { getAppointment, type AppointmentDetail } from '../api/appointments';
import { AgendaLayout } from '../components/AgendaLayout';
import { LinkRecords } from '../components/RecordFields';
import { ChangeForm } from '../components/ChangeForm';
import { dayLabel, labels, minutes } from '../lib/calendar';
import type { Change } from '../api/appointments';

const events = {
  CREATED: 'Turno agendado',
  LINKED: 'Fichas vinculadas',
  EDITED: 'Motivo editado',
  RESCHEDULED: 'Turno reprogramado',
  CANCELLED: 'Turno cancelado',
  NO_SHOW: 'Ausencia registrada',
  RECEIVED: 'Ingreso registrado',
};
function History({ history }: Readonly<Pick<AppointmentDetail, 'history'>>) {
  return (
    <div className="appointment-history">
      <h2>Historial del turno</h2>
      {history
        .slice()
        .reverse()
        .map(
          (
            { action, createdAt, userName, snapshot, cancellationReason },
            index,
          ) => (
            <div key={createdAt + index}>
              <strong>
                {events[action]} por {userName}
              </strong>
              <p>{formatArgentinaDateTime(createdAt)}</p>
              {(action === 'CREATED' || action === 'RESCHEDULED') && (
                <p>
                  {dayLabel(snapshot.date, { dateStyle: 'short' })} ·{' '}
                  {snapshot.start} a {snapshot.end}
                </p>
              )}
              {(action === 'EDITED' || action === 'CREATED') && (
                <p>{snapshot.reason}</p>
              )}
              {cancellationReason && <p>{cancellationReason}</p>}
            </div>
          ),
        )}
    </div>
  );
}
function Absence({
  end,
  onClick,
}: Readonly<{ end: number; onClick: () => void }>) {
  const [available, setAvailable] = useState(() => Date.now() >= end);
  useEffect(() => {
    if (available) return;
    let timer: number;
    function check() {
      const remaining = end - Date.now();
      if (remaining <= 0) setAvailable(true);
      else timer = window.setTimeout(check, Math.min(remaining, 2147483647));
    }
    check();
    return () => window.clearTimeout(timer);
  }, [available, end]);
  return available ? (
    <button className="appointment-danger" onClick={onClick}>
      Marcar como no asistió
    </button>
  ) : null;
}
export function AppointmentPage() {
  const { id } = useParams();
  const { result, retry } = useQuery(getAppointment, id ?? null);
  if (result.status !== 'success')
    return (
      <AgendaLayout title="Detalle del turno" subtitle="" back="/agenda">
        {result.status === 'loading' ? (
          <output>Cargando turno…</output>
        ) : (
          <Alert tone="error">
            {result.message} <button onClick={retry}>Reintentar</button>
          </Alert>
        )}
      </AgendaLayout>
    );
  return <Detail key={result.data.id} item={result.data} refresh={retry} />;
}

function Detail({
  item,
  refresh,
}: Readonly<{ item: AppointmentDetail; refresh: () => void }>) {
  const notify = useSuccessNotice();
  const [action, setAction] = useState<Change['action']>();
  const [linking, setLinking] = useState(false);
  const [intake, setIntake] = useState(false);
  const [busy, setBusy] = useState(false);
  const { customer, vehicle, date, start, end, status, workOrderId } = item;
  const name =
    customer?.name ||
    customer?.phone ||
    item.contactName ||
    item.contactPhone ||
    'Sin cliente vinculado';
  const back = '/agenda?fecha=' + date;
  const summary = (
    <div className="appointment-summary">
      <div className="agenda-row">
        <h2>{name}</h2>
        <small className={'appointment-status ' + status}>
          {labels[status]}
        </small>
      </div>
      <p>
        {vehicle
          ? vehicleName(vehicle) + ' · ' + vehiclePlate(vehicle.plate)
          : item.vehicleDescription || 'Sin vehículo vinculado'}
      </p>
      {!customer && item.contactName && item.contactPhone && (
        <p>{item.contactPhone}</p>
      )}
      <span>{item.reason}</span>
      <b>
        {dayLabel(date, { weekday: 'short', day: 'numeric', month: 'short' })} ·{' '}
        {start} a {end}
      </b>
    </div>
  );
  if (action)
    return (
      <ChangeForm
        item={item}
        action={action}
        summary={summary}
        back={back}
        close={() => setAction(undefined)}
        refresh={() => {
          notify(
            {
              reason: 'Motivo actualizado.',
              cancel: 'Turno cancelado.',
              'no-show': 'Ausencia registrada.',
              reschedule: 'Turno reprogramado.',
            }[action],
          );
          refresh();
        }}
      />
    );
  return (
    <AgendaLayout
      title="Detalle del turno"
      subtitle={dayLabel(date, { dateStyle: 'full' })}
      back={back}
    >
      <div className="agenda-columns">
        <div className="agenda-card">
          {summary}
          {status === 'SCHEDULED' && (
            <div className="appointment-actions">
              {!vehicle && (
                <button className="secondary" onClick={() => setLinking(true)}>
                  {customer ? 'Vincular vehículo' : 'Vincular fichas'}
                </button>
              )}
              <button onClick={() => setIntake(true)}>Nuevo ingreso</button>
              <div className="agenda-pair">
                <button
                  className="secondary"
                  onClick={() => setAction('reschedule')}
                >
                  Reprogramar
                </button>
                <button
                  className="secondary"
                  onClick={() => setAction('reason')}
                >
                  Editar motivo
                </button>
              </div>
              <Absence
                end={
                  Date.parse(date + 'T00:00:00-03:00') + minutes(end) * 60000
                }
                onClick={() => setAction('no-show')}
              />
              <button
                className="appointment-danger"
                onClick={() => setAction('cancel')}
              >
                Cancelar turno
              </button>
            </div>
          )}
          {workOrderId && (
            <Link
              className="button-link primary appointment-order"
              to={orderPath(workOrderId)}
            >
              Ver orden de trabajo
            </Link>
          )}
          <History history={item.history} />
        </div>
        <aside className="agenda-card agenda-desktop">
          <h2>Contacto</h2>
          <strong>{name}</strong>
          <p>{customer?.phone ?? item.contactPhone}</p>
          <div className="agenda-row">
            {customer && (
              <Link className="button-link" to={'/clientes/' + customer.id}>
                Ver cliente
              </Link>
            )}
            {vehicle && (
              <Link className="button-link" to={'/vehiculos/' + vehicle.id}>
                Ver vehículo
              </Link>
            )}
          </div>
        </aside>
      </div>
      {linking && (
        <LinkRecords
          item={item}
          close={() => setLinking(false)}
          refresh={() => {
            notify('Fichas vinculadas.');
            refresh();
          }}
        />
      )}
      {intake && (
        <Modal
          title="Nuevo ingreso"
          busy={busy}
          size="wide"
          onDismiss={() => setIntake(false)}
        >
          <IntakeForm
            initialCustomer={customer ?? undefined}
            initialVehicle={vehicle ?? undefined}
            appointment={item}
            modal={{
              onPending: setBusy,
              onCreated: () => {
                notify('Ingreso registrado.');
                refresh();
              },
            }}
          />
        </Modal>
      )}
    </AgendaLayout>
  );
}
