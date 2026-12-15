import { useState } from 'react';
import { estimateVehicle } from '../lib/format';
import { Modal } from '../../../shared/ui/Modal';
import type { CreatedWorkOrder } from '../../work-orders/api/work-orders';
import { IntakeForm } from '../../work-orders/pages/IntakePage';
import { convertEstimate, type Estimate } from '../api/estimates';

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
      title="Convertir en orden de trabajo"
      busy={busy}
      size="wide"
      onDismiss={onDismiss}
    >
      <p className="estimate-convert-description">
        Completá los datos de ingreso para generar la OT vinculada a{' '}
        {estimate.number}.
      </p>
      {!estimate.vehicle && estimateVehicle(estimate) && (
        <p className="estimate-convert-description">
          Vehículo cotizado: {estimateVehicle(estimate)}
        </p>
      )}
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
        modal={{ onCreated, onPending: setBusy }}
      />
    </Modal>
  );
}
