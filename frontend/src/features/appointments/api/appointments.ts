import { request } from '../../../shared/api/http';

export type Range = { start: string; end: string };
export type Schedule = {
  capacity: number;
  windows: (Range & { weekday: number })[];
};
export type Appointment = Range & {
  id: string;
  date: string;
  reason: string;
  status: 'SCHEDULED' | 'RECEIVED' | 'CANCELLED' | 'NO_SHOW';
  contactName: string | null;
  contactPhone: string | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  vehiclePlate: string | null;
  vehicleDescription: string | null;
  customer: { id: string; name: string | null; phone: string } | null;
  vehicle: {
    id: string;
    brand: string | null;
    model: string | null;
    plate: string | null;
  } | null;
  workOrderId: string | null;
};
export type AppointmentDetail = Appointment & {
  workshop: { name: string; address: string | null; locality: string | null };
  history: {
    action:
      | 'LINKED'
      | 'CREATED'
      | 'EDITED'
      | 'RESCHEDULED'
      | 'CANCELLED'
      | 'NO_SHOW'
      | 'RECEIVED';
    createdAt: string;
    userName: string;
    snapshot: Pick<Appointment, 'date' | 'start' | 'end' | 'reason' | 'status'>;
    cancellationReason: string | null;
  }[];
};
const resource = (id: string) => '/appointments/' + encodeURIComponent(id);
export function getAppointment(id: string) {
  return request<AppointmentDetail>(resource(id));
}
export type Change =
  | { action: 'reason' | 'cancel'; body: { reason: string } }
  | { action: 'no-show'; body?: never }
  | {
      action: 'reschedule';
      body: { date: string; duration: number; start: string };
    };
export function changeAppointment(id: string, change: Change) {
  return request<Appointment>(resource(id) + '/' + change.action, {
    method: 'PATCH',
    body: change.body,
  });
}
export function listAppointments(period: string) {
  return request<Appointment[]>('/appointments?' + period);
}
export function readSchedule() {
  return request<Schedule>('/appointments/schedule');
}
export function saveSchedule(body: Schedule) {
  return request<Schedule>('/appointments/schedule', { method: 'PUT', body });
}
export function availability(query: string) {
  return request<Range[]>('/appointments/availability?' + query);
}
export function book(body: {
  date: string;
  start: string;
  duration: number;
  reason: string;
  customerId?: string;
  vehicleId?: string;
  contactName?: string;
  contactPhone?: string;
  vehicleBrand?: string;
  vehicleModel?: string;
  vehiclePlate?: string;
}) {
  return request<Appointment>('/appointments', { method: 'POST', body });
}

export function linkRecords(
  id: string,
  body: { customerId?: string; vehicleId?: string },
) {
  return request<Appointment>(resource(id) + '/records', {
    method: 'PATCH',
    body,
  });
}
