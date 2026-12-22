/** Error de carga en el lugar del dato que falta, con «Reintentar». */
export function VehicleLoadError({
  title,
  message,
  retry,
  card = false,
}: Readonly<{
  title: string;
  message: string;
  retry: () => void;
  /** Con tarjeta propia, cuando ocupa el lugar de toda la pantalla. */
  card?: boolean;
}>) {
  return (
    <div className={card ? 'vehicle-card vehicle-message' : 'vehicle-message'}>
      <div role="alert">
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
      <button type="button" className="secondary" onClick={retry}>
        Reintentar
      </button>
    </div>
  );
}
