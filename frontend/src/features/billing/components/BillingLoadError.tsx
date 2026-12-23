/** Error de carga en el lugar del dato que falta, con «Reintentar». */
export function BillingLoadError({
  title,
  message,
  retry,
}: Readonly<{ title: string; message: string; retry: () => void }>) {
  return (
    <section className="charge-card billing-message">
      <div role="alert">
        <strong>{title}</strong>
        <p>{message}</p>
      </div>
      <button type="button" className="billing-button" onClick={retry}>
        Reintentar
      </button>
    </section>
  );
}
