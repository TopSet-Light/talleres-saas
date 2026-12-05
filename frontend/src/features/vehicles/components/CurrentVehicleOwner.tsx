import { useQuery } from '../../../shared/api/useQuery';
import { Field } from '../../../shared/ui/Field';
import { getCustomer } from '../../customers/api/customers';
import { customerName } from '../../customers/lib/format';
import { VehicleQueryError } from './VehicleQueryError';

export function CurrentVehicleOwner({
  id,
  label = 'Titular',
}: {
  readonly id: string;
  readonly label?: string;
}) {
  const { result, retry } = useQuery(getCustomer, id);

  let ownerName = 'Sin datos';
  if (result.status === 'success') {
    ownerName = customerName(result.data);
  } else if (result.status === 'loading') {
    ownerName = 'Cargando…';
  }

  return (
    <>
      <Field label={label} name="owner" readOnly value={ownerName} />
      {result.status === 'error' && (
        <VehicleQueryError
          title="No pudimos cargar el titular."
          message={result.message}
          retry={retry}
        />
      )}
    </>
  );
}
