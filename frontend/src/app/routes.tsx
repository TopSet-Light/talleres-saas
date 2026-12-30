import { lazy, Suspense } from 'react';
import { Link, Navigate, Outlet, RouteObject } from 'react-router';
import { App } from '../App';
import { RecordSkeleton } from '../shared/ui/RecordSkeleton';
import { AcceptInvitationPage } from '../features/auth/pages/invitations/AcceptInvitationPage';
import { LoginPage } from '../features/auth/pages/local/LoginPage';
import { RegisterPage } from '../features/auth/pages/local/RegisterPage';
import { RecoveryPage } from '../features/auth/pages/local/RecoveryPage';
import { OrderSettingsPage } from '../features/work-orders/pages/OrderSettingsPage';
import { WorkshopSettingsPage } from '../features/workshop-settings/pages/WorkshopSettingsPage';
import { AppointmentPage } from '../features/appointments/pages/AppointmentPage';
import {
  AgendaPage,
  BookingRedirect,
} from '../features/appointments/pages/AgendaPage';
import { SchedulePage } from '../features/appointments/pages/SchedulePage';
import { CompleteRegistrationPage } from '../features/auth/pages/local/CompleteRegistrationPage';
import { GoogleRegistrationPage } from '../features/auth/pages/google/GoogleRegistrationPage';
import { ConfirmLogoutPage } from '../features/auth/pages/account/ConfirmLogoutPage';
import { ProfilePage } from '../features/auth/pages/account/ProfilePage';
import {
  ExpiredSessionPage,
  RequireSession,
} from '../features/auth/components/RequireSession';
import { EmployeesPage } from '../features/users/pages/EmployeesPage';
import { CustomersLayout } from '../features/customers/CustomersLayout';
import { CustomersPage } from '../features/customers/pages/CustomersPage';
import { CustomerPage } from '../features/customers/pages/CustomerPage';
import {
  EditCustomerPage,
  NewCustomerPage,
} from '../features/customers/pages/CustomerFormPage';
import { AppLayout } from './layouts/AppLayout';
import { HomePage } from '../features/dashboard/pages/HomePage';
import { MorePage } from './pages/MorePage';
import { VehiclesLayout } from '../features/vehicles/VehiclesLayout';
import { VehiclesPage } from '../features/vehicles/pages/VehiclesPage';
import { VehiclePage } from '../features/vehicles/pages/VehiclePage';
import {
  EditVehiclePage,
  NewVehiclePage,
} from '../features/vehicles/pages/VehicleFormPage';
import { IntakePage } from '../features/work-orders/pages/IntakePage';
import { WorkOrderPage } from '../features/work-orders/pages/WorkOrderPage';
import { WorkOrdersBoardPage } from '../features/work-orders/pages/WorkOrdersBoardPage';
import {
  BillingLayout,
  BillingOrderPage,
  BillingPage,
} from '../features/billing/pages/BillingPage';
import { ProductsLayout } from '../features/products/ProductsLayout';
import { ProductsPage } from '../features/products/pages/ProductsPage';
import { ProductPage } from '../features/products/pages/ProductPage';
import {
  NewPurchasePage,
  PurchasePage,
} from '../features/purchases/pages/PurchasePage';
import { PurchasesPage } from '../features/purchases/pages/PurchasesPage';
import { ReadingPage } from '../features/purchases/pages/ReadingPage';
import { SearchPage } from '../features/search/pages/SearchPage';

import { EstimatesPage } from '../features/estimates/pages/EstimatesPage';
import { EstimateEditorPage } from '../features/estimates/pages/EstimateEditorPage';

const EstimatePage = lazy(async () => ({
  default: (await import('../features/estimates/pages/EstimatePage'))
    .EstimatePage,
}));
const EstimateFromOrderPage = lazy(async () => ({
  default: (await import('../features/estimates/pages/EstimateFromOrderPage'))
    .EstimateFromOrderPage,
}));

function NotFound() {
  return (
    <main className="page">
      <h1>Página no encontrada</h1>
      <p>
        <Link to="/">Volver al inicio</Link>
      </p>
    </main>
  );
}

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    errorElement: (
      <main className="page" role="alert">
        <h1>No pudimos mostrar esta pantalla</h1>
        <p>Volvé a cargar la página o regresá al inicio.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Volver a cargar
        </button>
        <p>
          <a href="/">Ir al inicio</a>
        </p>
      </main>
    ),
    children: [
      {
        index: true,
        element: (
          <RequireSession>
            <HomePage />
          </RequireSession>
        ),
      },
      {
        path: 'mas',
        element: (
          <RequireSession>
            <MorePage />
          </RequireSession>
        ),
      },
      {
        path: 'clientes',
        element: (
          <RequireSession permission="customers.read">
            <CustomersLayout />
          </RequireSession>
        ),
        children: [
          { index: true, element: <CustomersPage /> },
          {
            path: 'nuevo',
            element: (
              <RequireSession permission="customers.write">
                <NewCustomerPage />
              </RequireSession>
            ),
          },
          { path: ':id', element: <CustomerPage /> },
          {
            path: ':id/editar',
            element: (
              <RequireSession permission="customers.write">
                <EditCustomerPage />
              </RequireSession>
            ),
          },
        ],
      },
      {
        path: 'vehiculos',
        element: (
          <RequireSession permission="customers.read">
            <VehiclesLayout />
          </RequireSession>
        ),
        children: [
          { index: true, element: <VehiclesPage /> },
          { path: ':id', element: <VehiclePage /> },
          {
            path: 'nuevo',
            element: (
              <RequireSession permission="customers.write">
                <NewVehiclePage />
              </RequireSession>
            ),
          },
          {
            path: ':id/editar',
            element: (
              <RequireSession permission="customers.write">
                <EditVehiclePage />
              </RequireSession>
            ),
          },
        ],
      },
      {
        path: 'vehiculos/:id/ingreso',
        element: (
          <RequireSession permission="workOrders.open">
            <IntakePage />
          </RequireSession>
        ),
      },
      {
        path: 'buscar',
        element: (
          <RequireSession permission="workOrders.read">
            <SearchPage />
          </RequireSession>
        ),
      },
      {
        path: 'ordenes',
        element: (
          <RequireSession permission="workOrders.read">
            <WorkOrdersBoardPage />
          </RequireSession>
        ),
      },
      {
        path: 'ordenes/nueva',
        element: (
          <RequireSession permission="workOrders.open">
            <IntakePage />
          </RequireSession>
        ),
      },
      {
        path: 'ordenes/:id',
        element: (
          <RequireSession permission="workOrders.read">
            <WorkOrderPage />
          </RequireSession>
        ),
      },
      {
        path: 'liquidaciones',
        element: (
          <RequireSession permission="pricing.manage">
            <BillingLayout />
          </RequireSession>
        ),
        children: [
          { index: true, element: <BillingPage /> },
          { path: ':id', element: <BillingOrderPage /> },
        ],
      },
      {
        path: 'productos',
        element: (
          <RequireSession permission="products.read">
            <ProductsLayout />
          </RequireSession>
        ),
        children: [
          { index: true, element: <ProductsPage /> },
          {
            path: 'cargar',
            element: (
              <RequireSession permission="inventory.receive">
                <NewPurchasePage />
              </RequireSession>
            ),
          },
          {
            path: 'cargar/foto/:id',
            element: (
              <RequireSession permission="inventory.receive">
                <ReadingPage />
              </RequireSession>
            ),
          },
          // El alta suelta de productos se reemplazó por la carga.
          {
            path: 'nuevo',
            element: <Navigate to="/productos/cargar" replace />,
          },
          {
            path: 'ingresos',
            element: (
              <RequireSession permission="inventory.receive">
                <Outlet />
              </RequireSession>
            ),
            children: [
              { index: true, element: <PurchasesPage /> },
              { path: ':id', element: <PurchasePage /> },
            ],
          },
          { path: ':id', element: <ProductPage /> },
        ],
      },
      {
        path: 'presupuestos',
        element: (
          <RequireSession permission="estimates.manage">
            <Suspense
              fallback={
                <main className="page">
                  <RecordSkeleton
                    label="Cargando presupuesto…"
                    variant="profile"
                  />
                </main>
              }
            >
              <Outlet />
            </Suspense>
          </RequireSession>
        ),
        children: [
          { index: true, element: <EstimatesPage /> },
          { path: 'nuevo', element: <EstimateEditorPage /> },
          {
            path: 'desde-orden/:orderId',
            element: (
              <RequireSession permission="workOrders.read">
                <EstimateFromOrderPage />
              </RequireSession>
            ),
          },
          { path: ':id', element: <EstimatePage /> },
          { path: ':id/editar', element: <EstimatePage view="edit" /> },
          { path: ':id/revisar', element: <EstimatePage view="revise" /> },
          { path: ':id/versiones', element: <EstimatePage view="versions" /> },
          {
            path: ':id/versiones/:version',
            element: <EstimatePage view="versions" />,
          },
          { path: ':id/pdf', element: <EstimatePage view="pdf" /> },
          { path: ':id/whatsapp', element: <EstimatePage view="whatsapp" /> },
        ],
      },
      {
        path: 'empleados',
        element: (
          <RequireSession permission="employees.read">
            <EmployeesPage />
          </RequireSession>
        ),
      },
      {
        path: 'agenda',
        element: (
          <RequireSession permission="appointments.manage">
            <AgendaPage />
          </RequireSession>
        ),
      },
      {
        path: 'agenda/:id',
        element: (
          <RequireSession permission="appointments.manage">
            <AppointmentPage />
          </RequireSession>
        ),
      },
      {
        path: 'agenda/nuevo',
        element: (
          <RequireSession permission="appointments.manage">
            <BookingRedirect />
          </RequireSession>
        ),
      },
      {
        path: 'configuracion/ordenes',
        element: (
          <RequireSession permission="settings.manage">
            <OrderSettingsPage />
          </RequireSession>
        ),
      },
      {
        path: 'configuracion/horarios',
        element: (
          <RequireSession permission="settings.manage">
            <SchedulePage />
          </RequireSession>
        ),
      },
      {
        path: 'configuracion',
        element: (
          <RequireSession permission="settings.read">
            <WorkshopSettingsPage />
          </RequireSession>
        ),
      },
      { path: 'login', element: <LoginPage /> },
      { path: 'registro', element: <RegisterPage /> },
      { path: 'registro/google', element: <GoogleRegistrationPage /> },
      {
        path: 'perfil',
        element: (
          <RequireSession>
            <ProfilePage />
          </RequireSession>
        ),
      },
      {
        path: 'cerrar-sesion',
        element: (
          <RequireSession>
            <ConfirmLogoutPage />
          </RequireSession>
        ),
      },
      { path: 'sesion-vencida', element: <ExpiredSessionPage /> },
      // Destino del enlace del email de registro: allí se elige la contraseña.
      { path: 'verificar-email', element: <CompleteRegistrationPage /> },
      { path: 'invitacion', element: <AcceptInvitationPage /> },
      { path: 'recuperar-contrasena', element: <RecoveryPage /> },
      { path: 'restablecer-contrasena', element: <RecoveryPage reset /> },
      // Control de salud de la primera entrega, ahora en su propia ruta pública.
      { path: 'estado', element: <App /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
