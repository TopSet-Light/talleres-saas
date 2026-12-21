import type { WorkOrderStatus } from '../api/work-orders';
import { statusLabels } from '../lib/status';

const steps: WorkOrderStatus[] = [
  'RECEIVED',
  'IN_DIAGNOSIS',
  'AWAITING_APPROVAL',
  'IN_REPAIR',
  'IN_TESTING',
  'READY_FOR_DELIVERY',
  'DELIVERED',
];

/** Avance de la orden en siete pasos, como en el diseño «Orden · celular». */
export function WorkOrderProgress({
  status,
}: Readonly<{ status: WorkOrderStatus }>) {
  const current = steps.indexOf(status);
  return (
    <div className="ot-progress" data-status={status}>
      {current >= 0 && (
        <div className="ot-progress-bar" aria-hidden="true">
          {steps.map((step, index) => (
            <span
              key={step}
              data-step={
                index < current
                  ? 'done'
                  : index === current
                    ? 'current'
                    : undefined
              }
            />
          ))}
        </div>
      )}
      <p>
        <strong>{statusLabels[status]}</strong>
        {current >= 0 && (
          <span>
            Paso {current + 1} de {steps.length}
          </span>
        )}
      </p>
    </div>
  );
}
