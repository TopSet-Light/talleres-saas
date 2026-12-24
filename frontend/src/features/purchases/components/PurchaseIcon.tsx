const paths = {
  plus: 'M12 5v14M5 12h14',
  search: 'M20 20l-4-4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
  document: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  check: 'M5 12l5 5 9-10',
  next: 'M9 6l6 6-6 6',
  pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  camera:
    'M4 8h4l2-3h4l2 3h4v11H4zM15.500 13a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0z',
};

export function PurchaseIcon({
  name,
  size = 20,
}: Readonly<{ name: keyof typeof paths; size?: number }>) {
  return (
    <svg
      className="purchase-icon"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
