import { useState } from 'react';
import { Field } from '../../../shared/ui/Field';
import { lineErrors, newLine, type DraftLine } from '../lib/draft';
import { ProductChoice } from './ProductChoice';

/** Alta rápida de un renglón en el celular, sin abrir otra pantalla. */
export function AddLineCard({
  onAdd,
  onCreate,
}: Readonly<{
  onAdd: (line: DraftLine) => void;
  /** El producto todavía no existe: se completa en «Resolver renglón». */
  onCreate: (line: DraftLine) => void;
}>) {
  const [line, setLine] = useState(newLine);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const change = (values: Partial<DraftLine>) => {
    setLine((current) => ({ ...current, ...values }));
    setErrors({});
  };

  function add() {
    const next: DraftLine = {
      ...line,
      resolution: 'EXISTING',
      description: line.product?.name ?? '',
      packageChecked: true,
    };
    const found = lineErrors(next);
    setErrors(found);
    if (!Object.keys(found).length) onAdd(next);
  }

  return (
    <section className="purchase-card" aria-label="Agregar renglón">
      <h2>Agregar renglón</h2>
      <ProductChoice
        description=""
        selected={line.product}
        error={errors.productId}
        onSelect={(product) => change({ product })}
      />
      <div className="purchase-pair">
        <Field
          label="Cantidad"
          name="addQuantity"
          inputMode="decimal"
          maxLength={14}
          value={line.quantity}
          error={errors.quantity}
          onChange={(event) => change({ quantity: event.target.value })}
        />
        <Field
          label="Costo unitario"
          name="addUnitCost"
          inputMode="decimal"
          maxLength={20}
          value={line.unitCost}
          error={errors.unitCost}
          onChange={(event) => change({ unitCost: event.target.value })}
        />
      </div>
      <div className="purchase-pair">
        <button
          type="button"
          className="purchase-button"
          onClick={() => onCreate(line)}
        >
          Crear producto
        </button>
        <button type="button" className="purchase-strong" onClick={add}>
          Agregar
        </button>
      </div>
    </section>
  );
}
