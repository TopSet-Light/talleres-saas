import { request } from '../../../shared/api/http';

export type Reading = {
  id: string;
  status: 'PROCESSING' | 'READY' | 'FAILED' | 'DISCARDED';
  failure: 'UNREADABLE' | 'CREDIT_NOTE' | 'UNAVAILABLE' | null;
  /** La carga para revisar, cuando terminó. */
  purchaseId: string | null;
  createdAt: string;
};

const path = (id: string) => `/purchases/readings/${encodeURIComponent(id)}`;

export const photoUrl = (id: string) => `/api${path(id)}/photo`;

export function startReading(photo: Blob) {
  const body = new FormData();
  body.append('photo', photo, 'factura.jpg');
  return request<Reading>('/purchases/readings', {
    method: 'POST',
    body,
    timeout: 60_000,
  });
}

/** Las que se están leyendo o fallaron hoy. */
export const listReadings = (query: string) =>
  request<Reading[]>(`/purchases/readings${query}`);

export const getReading = (id: string) => request<Reading>(path(id));

export const retryReading = (id: string) =>
  request<Reading>(`${path(id)}/retry`, { method: 'POST' });

export const discardReading = (id: string) =>
  request<void>(path(id), { method: 'DELETE' });
