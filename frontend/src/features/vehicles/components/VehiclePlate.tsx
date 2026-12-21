import type { Vehicle } from '../api/vehicles';
import { vehiclePlate } from '../lib/format';
import '../styles/vehicle-plate.css';

/** Patente argentina: recuadro con la franja azul arriba, como la chapa real. */
export function VehiclePlate({
  plate,
  className,
}: Readonly<{ plate: Vehicle['plate']; className?: string }>) {
  return (
    <span
      className={className ? `vehicle-plate ${className}` : 'vehicle-plate'}
      data-empty={plate ? undefined : true}
    >
      {vehiclePlate(plate)}
    </span>
  );
}
