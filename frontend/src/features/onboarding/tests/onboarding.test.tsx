import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '../../auth/api/auth';
import { json, mockApi, owner, renderAt } from '../../../test-utils';
import { placeCard } from '../lib/placement';
import { buildTour } from '../lib/steps';
import { onboardingKey } from '../lib/storage';

const key = onboardingKey(owner as Me);

const mechanic: Me = {
  ...(owner as Me),
  user: { id: 'u2', name: 'Mecánico Sur', email: 'mecanico@example.invalid' },
  role: 'MECHANIC',
  permissions: ['workOrders.read'],
};

const fullAccess: Me = {
  ...(owner as Me),
  permissions: [
    'workOrders.open',
    'workOrders.read',
    'appointments.manage',
    'customers.read',
    'estimates.manage',
    'pricing.manage',
    'products.read',
    'settings.read',
    'settings.manage',
  ],
};

const title = (step: { title: string }) => step.title;

beforeEach(() => localStorage.removeItem(key));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem(key);
});

function session() {
  mockApi({ 'GET /api/auth/me': () => json(200, owner) });
}

describe('recorrido guiado en pantalla', () => {
  it('da la bienvenida la primera vez, recorre los pasos y no vuelve a ofrecerse', async () => {
    session();
    renderAt('/');

    expect(
      await screen.findByRole('heading', {
        name: '¡Hola, Dueña! Te damos la bienvenida',
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Empezar recorrido' }));

    const steps = buildTour(owner as Me, false);
    for (const [index, step] of steps.entries()) {
      expect(
        screen.getByText(`Paso ${index + 1} de ${steps.length}`),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: step.title }),
      ).toBeInTheDocument();
      if (index > 0)
        expect(
          screen.getByRole('button', { name: 'Anterior' }),
        ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', {
          name: index === steps.length - 1 ? 'Finalizar' : 'Siguiente',
        }),
      );
    }

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(key)).toBe('done');

    cleanup();
    session();
    renderAt('/');
    expect(
      await screen.findByRole('heading', { name: 'Hoy en el taller.' }),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('permite saltearlo desde la bienvenida y señala el botón de ayuda', async () => {
    session();
    renderAt('/');

    fireEvent.click(await screen.findByRole('button', { name: 'Ahora no' }));

    expect(localStorage.getItem(key)).toBe('skipped');
    expect(
      screen.getByRole('heading', { name: 'Lo dejamos para después' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Paso /)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(key)).toBe('skipped');
  });

  it('se puede cerrar a mitad del recorrido con Saltear o Escape', async () => {
    session();
    renderAt('/');
    fireEvent.click(
      await screen.findByRole('button', { name: 'Empezar recorrido' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Saltear recorrido' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(localStorage.getItem(key)).toBe('skipped');

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Ver recorrido guiado' })[0],
    );
    const dialog = await screen.findByRole('dialog');
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('el botón de ayuda abre el recorrido desde otra pantalla y vuelve a Inicio', async () => {
    localStorage.setItem(key, 'done');
    session();
    const router = renderAt('/mas');

    expect(await screen.findByRole('heading', { name: 'Menú' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Ver recorrido guiado' })[0],
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(screen.getByText(/^Paso 1 de \d+$/)).toBeInTheDocument();
    expect(localStorage.getItem(key)).toBe('done');
  });

  it('no se cierra si se abre apenas aparece la pantalla', async () => {
    localStorage.setItem(key, 'done');
    session();
    // Hace clic en cuanto el botón entra al DOM, antes de que corran los efectos pendientes.
    const clicked = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        const [button] = screen.queryAllByRole('button', {
          name: 'Ver recorrido guiado',
        });
        if (!button) return;
        observer.disconnect();
        button.click();
        resolve();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    const router = renderAt('/mas');

    await clicked;
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(await screen.findByText(/^Paso 1 de \d+$/)).toBeInTheDocument();
  });
});

describe('pasos según permisos y pantalla', () => {
  it('muestra a cada rol solo los módulos a los que accede', () => {
    expect(buildTour(mechanic, true).map(title)).toEqual([
      'Encontrá todo desde un solo lugar',
      'Seguí el trabajo en el tablero',
      'Volvé cuando quieras',
    ]);
    expect(buildTour(fullAccess, true).map(({ id }) => id)).toEqual([
      'intake',
      'search',
      'orders',
      'agenda',
      'customers',
      'estimates',
      'billing',
      'products',
      'settings',
      'help',
    ]);
  });

  it('en móvil agrupa los módulos en el paso de Menú', () => {
    const steps = buildTour(fullAccess, false);
    expect(steps.map(({ id }) => id)).toEqual([
      'intake',
      'search',
      'orders',
      'menu',
      'help',
    ]);
    expect(steps[3].body).toBe(
      'Desde acá entrás a Agenda, Clientes, Vehículos, Presupuestos, Liquidaciones y cobros, Productos y stock y Configuración, además de tu perfil.',
    );
    expect(buildTour(mechanic, false).map(({ id }) => id)).toEqual([
      'search',
      'orders',
      'help',
    ]);
  });
});

describe('ubicación de la tarjeta', () => {
  const card = { width: 360, height: 200 };
  const viewport = { width: 1280, height: 800 };

  it('va a la derecha de un enlace de la barra lateral', () => {
    expect(
      placeCard({ top: 300, left: 14, width: 220, height: 44 }, card, viewport),
    ).toEqual({ placement: 'right', left: 248, top: 222 });
  });

  it('va debajo de un destino ancho y se mantiene dentro de la pantalla', () => {
    expect(
      placeCard({ top: 20, left: 900, width: 360, height: 40 }, card, viewport),
    ).toEqual({ placement: 'bottom', left: 900, top: 74 });
  });

  it('va arriba de la barra inferior móvil', () => {
    expect(
      placeCard(
        { top: 740, left: 20, width: 335, height: 60 },
        { width: 343, height: 200 },
        { width: 375, height: 812 },
      ),
    ).toEqual({ placement: 'top', left: 16, top: 526 });
  });
});
