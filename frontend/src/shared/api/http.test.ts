import { afterEach, expect, it, vi } from 'vitest';
import { NETWORK_ERROR, request } from './http';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('normaliza un error de serialización y cancela el temporizador del pedido', async () => {
  vi.useFakeTimers();
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const body = {
    toJSON() {
      throw new TypeError('No serializable');
    },
  };

  await expect(
    request('/vehicles', { method: 'POST', body }),
  ).rejects.toMatchObject({
    status: 0,
    message: NETWORK_ERROR,
  });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
