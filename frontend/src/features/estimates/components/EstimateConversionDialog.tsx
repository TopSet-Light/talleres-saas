import { useState } from 'react';
import { Modal } from '../../../shared/ui/Modal';
import type { CreatedWorkOrder } from '../../work-orders/api/work-orders';
import { IntakeForm } from '../../work-orders/pages/IntakePage';
import { convertEstimate, type Estimate } from '../api/estimates';
import {
  estimateRecipient,
  estimateReference,
  estimateVehicle,
} from '../lib/format';
import { EstimateRows } from './EstimateRows';

export function EstimateConversionDialog({
  estimate,
  onCreated,
  onDismiss,
}: Readonly<{
  estimate: Estimate;
  onCreated: (order: CreatedWorkOrder) => void;
  onDismiss: () => void;
}>) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Convertir en orden"
      eyebrow="Presupuestos"
      description="Completá los datos de ingreso para generar la OT."
      busy={busy}
      size="wide"
      onDismiss={onDismiss}
    >
      <EstimateRows
        rows={[
          ['Presupuesto', estimateReference(estimate)],
          ['Cliente', estimateRecipient(estimate)],
          ['Vehículo', estimateVehicle(estimate)?.label ?? 'Sin vehículo'],
        ]}
      />
      <div className="quote-conversion">
        <IntakeForm
          initialCustomer={estimate.customer ?? undefined}
          initialVehicle={estimate.vehicle ?? undefined}
          conversion={{
            contact: estimate.contact,
            vehicleDescription: estimate.vehicleDescription,
            vehicleBrand: estimate.vehicleBrand,
            vehicleModel: estimate.vehicleModel,
            vehicleYear: estimate.vehicleYear,
            vehiclePlate: estimate.vehiclePlate,
            create: (body) => convertEstimate(estimate.id, body),
          }}
          modal={{ onCreated, onPending: setBusy, onCancel: onDismiss }}
        />
      </div>
    </Modal>
  );
}
