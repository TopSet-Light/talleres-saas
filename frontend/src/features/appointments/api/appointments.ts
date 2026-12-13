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
  customer: { name: string | null; phone: string };
  vehicle: { brand: string | null; model: string | null; plate: string | null };
};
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
  customerId: string;
  vehicleId: string;
}) {
  return request<Appointment>('/appointments', { method: 'POST', body });
}
