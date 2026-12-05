import customersIcon from './assets/customers.svg';
import vehiclesIcon from './assets/vehicles.svg';
import estimatesIcon from './assets/estimates.svg';
import inventoryIcon from './assets/inventory.svg';

const iconPaths: Record<string, string | undefined> = {
  home: 'M2 7.25 8 2l6 5.25M3.5 6v8h9V6M6.5 14v-4h3v4',
  orders: 'M3 2.25h10v11.5H3zM5.5 5.5h5m-5 2.5h5m-5 2.5H9',
  search:
    'M10.5 10.5 14 14M11.75 7a4.75 4.75 0 1 1-9.5 0 4.75 4.75 0 0 1 9.5 0Z',
  menu: 'M2.75 4h10.5m-10.5 4h10.5m-10.5 4h10.5',
  person:
    'M8 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM2 14v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1Z',
  car: 'M2.5 11H1V8.5l2-1 2-3h5l2 3 3 1V11h-1.5M5.5 11h5M3 7.5h9M7.5 4.5v3M5.5 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM13.5 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z',
  document: 'M3 1h6l4 4v10H3ZM9 1v4h4M5.5 8h5m-5 3h5',
  box: 'M1 4l7-3 7 3v8l-7 3-7-3ZM1 4l7 3 7-3M8 7v8M4.5 2.5l7 3',
};

const customerNavIcons: Record<string, string | undefined> = {
  person: customersIcon,
  car: vehiclesIcon,
  document: estimatesIcon,
  box: inventoryIcon,
};

export function MenuIcon({
  name,
  customers,
  className = 'desktop-menu-icon',
}: Readonly<{
  name: string;
  customers?: boolean;
  className?: string;
}>) {
  const path = iconPaths[name];
  const asset = customers ? customerNavIcons[name] : undefined;
  return (
    <span className={className} aria-hidden="true">
      {asset ? (
        <img alt="" src={asset} />
      ) : path ? (
        <svg
          width="10"
          height="10"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={path} />
        </svg>
      ) : (
        name
      )}
    </span>
  );
}
