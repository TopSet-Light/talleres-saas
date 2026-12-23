import { RecordSkeleton } from '../../../shared/ui/RecordSkeleton';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { useEffect, useState } from 'react';
import { reminderLink } from '../lib/reminder';
import { Link, useParams } from 'react-router';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useQuery } from '../../../shared/api/useQuery';
import { Alert, useSuccessNotice } from '../../../shared/ui/Alert';
import { Modal } from '../../../shared/ui/Modal';
import { formatArgentinaDateTime } from '../../../shared/lib/format';
import { VehiclePlate } from '../../vehicles/components/VehiclePlate';
import { vehiclePlate } from '../../vehicles/lib/format';
import { IntakeForm } from '../../work-orders/pages/IntakePage';
import { orderPath } from '../../work-orders/api/work-orders';
import { getAppointment, type AppointmentDetail } from '../api/appointments';
import { AgendaLayout } from '../components/AgendaLayout';
import { LinkRecords } from '../components/RecordFields';
import { ChangeDialog } from '../components/ChangeDialog';
import {
  dayLabel,
  durationHours,
  labels,
  minutes,
  shortDay,
} from '../lib/calendar';
import {
  appointmentName,
  appointmentPlate,
  appointmentVehicle,
} from '../lib/format';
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
const notices = {
  reason: 'Motivo actualizado.',
  cancel: 'Turno cancelado.',
  'no-show': 'Ausencia registrada.',
  reschedule: 'Turno reprogramado.',
};

function History({ history }: Readonly<Pick<AppointmentDetail, 'history'>>) {
  return (
    <section className="agenda-panel appointment-history">
      <h2>Historial del turno</h2>
      {history.length === 0 && <p>Sin movimientos registrados.</p>}
      <ol>
        {history
          .slice()
          .reverse()
          .map(
            (
              { action, createdAt, userName, snapshot, cancellationReason },
              index,
            ) => (
              <li key={createdAt + index}>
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
              </li>
            ),
          )}
      </ol>
    </section>
  );
}

/** «Marcar como no asistió» aparece cuando terminó el horario del turno. */
function useEnded(end: number) {
  const [ended, setEnded] = useState(() => Date.now() >= end);
  useEffect(() => {
    if (ended) return;
    let timer: number;
    function check() {
      const remaining = end - Date.now();
      if (remaining <= 0) setEnded(true);
      else timer = window.setTimeout(check, Math.min(remaining, 2147483647));
    }
    check();
    return () => window.clearTimeout(timer);
  }, [ended, end]);
  return ended;
}

export function AppointmentPage() {
  const { id } = useParams();
  const { result, retry } = useQuery(getAppointment, id ?? null);
  if (result.status !== 'success')
    return (
      <AgendaLayout
        title={<DetailTitle />}
        back={{ to: '/agenda', label: 'Volver a Agenda' }}
      >
        {result.status === 'loading' ? (
          <RecordSkeleton label="Cargando turno…" variant="profile" />
        ) : (
          <Alert tone="error">
            {result.message} <button onClick={retry}>Reintentar</button>
          </Alert>
        )}
      </AgendaLayout>
    );
  return <Detail key={result.data.id} item={result.data} refresh={retry} />;
}

function DetailTitle() {
  return (
    <>
      <span className="agenda-title-rest">Detalle del </span>
      <span className="agenda-title-accent">turno</span>
      <span className="agenda-title-rest" aria-hidden="true">
        .
      </span>
    </>
  );
}

function Detail({
  item,
  refresh,
}: Readonly<{ item: AppointmentDetail; refresh: () => void }>) {
  const notify = useSuccessNotice();
  const desktop = useMediaQuery('(min-width: 900px)');
  const [action, setAction] = useState<Change['action']>();
  const [linking, setLinking] = useState(false);
  const [intake, setIntake] = useState(false);
  const [busy, setBusy] = useState(false);
  const { customer, vehicle, date, start, end, status, workOrderId } = item;
  const name = appointmentName(item, 'Sin cliente vinculado');
  const plate = appointmentPlate(item);
  const phone = customer?.phone ?? item.contactPhone;
  const scheduled = status === 'SCHEDULED';
  const ended = useEnded(
    Date.parse(date + 'T00:00:00-03:00') + minutes(end) * 60000,
  );

  const started = useEnded(
    Date.parse(date + 'T00:00:00-03:00') + minutes(start) * 60000,
  );
  const reminder = scheduled && !started ? reminderLink(item) : null;
  const intakeButton = scheduled && (
    <button
      type="button"
      className="agenda-strong agenda-intake"
      onClick={() => setIntake(true)}
    >
      Nuevo ingreso
    </button>
  );
  const actions = scheduled && (
    <div className="appointment-actions">
      {!desktop && intakeButton}
      {reminder &&
        ('href' in reminder ? (
          <a
            className="button-link appointment-reminder"
            href={reminder.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            <WhatsApp fontSize="small" aria-hidden="true" /> Recordar por
            WhatsApp
          </a>
        ) : (
          <small className="appointment-reminder-warning">
            {reminder.error}
          </small>
        ))}
      {!vehicle && (
        <button className="secondary" onClick={() => setLinking(true)}>
          {customer ? 'Vincular vehículo' : 'Vincular fichas'}
        </button>
      )}
      <div className="appointment-pair">
        <button className="secondary" onClick={() => setAction('reschedule')}>
          Reprogramar
        </button>
        <button className="secondary" onClick={() => setAction('reason')}>
          Editar motivo
        </button>
      </div>
      {ended && (
        <button className="secondary" onClick={() => setAction('no-show')}>
          Marcar como no asistió
        </button>
      )}
      <button
        className="appointment-danger"
        onClick={() => setAction('cancel')}
      >
        Cancelar turno
      </button>
    </div>
  );
  const order = workOrderId && (
    <Link
      className="button-link primary appointment-order"
      to={orderPath(workOrderId)}
    >
      Ver orden de trabajo
    </Link>
  );

  return (
    <AgendaLayout
      title={<DetailTitle />}
      eyebrow={dayLabel(date, { dateStyle: 'full' }).replace(/^./, (c) =>
        c.toUpperCase(),
      )}
      back={{ to: '/agenda?fecha=' + date, label: 'Volver a Agenda' }}
      action={desktop ? intakeButton : undefined}
    >
      <div className="appointment-layout">
        <div className="appointment-main">
          <section className="agenda-panel appointment-summary">
            <div className="appointment-top">
              <div className="appointment-time">
                <span className="agenda-desktop-only">
                  {shortDay(date).toUpperCase()}
                </span>
                <strong>{start}</strong>
                <small>
                  a {end} · {durationHours(minutes(end) - minutes(start))} h
                </small>
              </div>
              {desktop && (
                <div className="appointment-who">
                  <h2>{name}</h2>
                  <div className="appointment-vehicle">
                    {plate && <VehiclePlate plate={plate} />}
                    <span>
                      {appointmentVehicle(item, 'Sin vehículo vinculado')}
                    </span>
                  </div>
                </div>
              )}
              <small className="appointment-status" data-status={status}>
                {labels[status]}
              </small>
            </div>
            {!desktop && (
              <div className="appointment-who">
                <h2>{name}</h2>
                <div className="appointment-vehicle">
                  {plate && <VehiclePlate plate={plate} />}
                  <span>
                    {appointmentVehicle(item, 'Sin vehículo vinculado')}
                  </span>
                </div>
              </div>
            )}
            <div className="appointment-reason">
              <span>Motivo de la visita</span>
              <p>{item.reason}</p>
            </div>
            {desktop && actions}
            {order}
          </section>
          {!desktop && actions && (
            <section className="agenda-panel">
              <h2>Acciones</h2>
              {actions}
            </section>
          )}
          {desktop && <History history={item.history} />}
        </div>
        <aside className="agenda-panel appointment-contact">
          <h2>Contacto</h2>
          {desktop && (
            <div>
              <span>Cliente</span>
              <strong>{name}</strong>
            </div>
          )}
          <div>
            <span>Teléfono</span>
            {phone ? (
              <a href={'tel:' + phone.replace(/[^\d+]/g, '')}>{phone}</a>
            ) : (
              <p>Sin teléfono</p>
            )}
          </div>
          {desktop && (
            <div>
              <span>Vehículo</span>
              <p>
                {appointmentVehicle(item, 'Sin vehículo vinculado')}
                {plate ? ' · ' + vehiclePlate(plate) : ''}
              </p>
            </div>
          )}
          {(customer || vehicle) && (
            <div className="appointment-links">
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
          )}
        </aside>
        {!desktop && <History history={item.history} />}
      </div>
      {action && (
        <ChangeDialog
          item={item}
          action={action}
          onClose={() => setAction(undefined)}
          onSaved={() => {
            notify(notices[action]);
            setAction(undefined);
            refresh();
          }}
          onStale={() => {
            setAction(undefined);
            refresh();
          }}
        />
      )}
      {linking && (
        <LinkRecords
          item={item}
          close={() => setLinking(false)}
          refresh={() => {
            notify('Fichas vinculadas.');
            setLinking(false);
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
              onCancel: () => setIntake(false),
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
