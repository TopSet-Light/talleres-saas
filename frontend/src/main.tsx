import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { createReporter } from './app/observability/errorTracking';
import { startRum } from './app/observability/rum';
import { routes } from './app/routes';
import './style.css';
import './features/auth/styles/auth.css';
import './features/users/styles/users.css';
import './features/workshop-settings/styles/workshop-settings.css';

const report = createReporter(
  import.meta.env.VITE_BETTER_STACK_DSN,
  import.meta.env.PROD,
);
if (report) {
  window.addEventListener('error', (event) => report(event.error));
  window.addEventListener('unhandledrejection', (event) =>
    report(event.reason),
  );
}

startRum(import.meta.env.VITE_BETTER_STACK_RUM_TOKEN, import.meta.env.PROD);

const router = createBrowserRouter(routes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider onError={report} router={router} />
  </StrictMode>,
);
