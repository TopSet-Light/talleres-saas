import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import AssignmentOutlined from '@mui/icons-material/AssignmentOutlined';
import PeopleAltOutlined from '@mui/icons-material/PeopleAltOutlined';
import DirectionsCarOutlined from '@mui/icons-material/DirectionsCarOutlined';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import SettingsOutlined from '@mui/icons-material/SettingsOutlined';

export const modules = [
  {
    path: '/agenda',
    icon: CalendarMonthOutlined,
    label: 'Agenda',
    permission: 'appointments.manage',
    description: 'Turnos y disponibilidad',
  },
  {
    path: '/ordenes',
    icon: AssignmentOutlined,
    label: 'Órdenes de trabajo',
    permission: 'workOrders.read',
    description: 'Tablero y seguimiento',
  },
  {
    path: '/clientes',
    icon: PeopleAltOutlined,
    label: 'Clientes',
    permission: 'customers.read',
    description: 'Personas y empresas',
  },
  {
    path: '/vehiculos',
    icon: DirectionsCarOutlined,
    label: 'Vehículos',
    permission: 'customers.read',
    description: 'Patentes, titularidad e historial',
  },
  {
    path: '/presupuestos',
    icon: RequestQuoteOutlined,
    label: 'Presupuestos',
    permission: 'estimates.manage',
    description: 'Cotizaciones y conversiones a OT',
  },
  {
    path: '/liquidaciones',
    icon: AccountBalanceWalletOutlined,
    label: 'Liquidaciones y cobros',
    permission: 'pricing.manage',
    description: 'Anticipos, pagos y saldos',
  },
  {
    path: '/productos',
    icon: Inventory2Outlined,
    label: 'Productos y stock',
    permission: 'products.read',
    description: 'Catálogo y movimientos',
  },
  {
    path: '/configuracion',
    icon: SettingsOutlined,
    label: 'Configuración',
    permission: 'settings.read',
    description: 'Solo Dueño / Administrador',
  },
];
