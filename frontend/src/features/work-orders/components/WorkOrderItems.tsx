import { useRef, useState } from 'react';
import {
  addWorkOrderItem,
  type WorkOrderItem,
  type WorkOrderItemInput,
} from '../api/work-orders';
import { useWorkOrderMutation } from '../hooks/useWorkOrderMutation';
import { WorkOrderMutationError } from './WorkOrderMutationError';

const labels = { SERVICE: 'Servicio', PART: 'Repuesto' };

function readFormText(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export function WorkOrderItems({
  id,
  items,
  canAdd,
  onAdded,
  onPending,
}: Readonly<{
  id: string;
  items: WorkOrderItem[];
  canAdd: boolean;
  onAdded: (item: WorkOrderItem) => Promise<void>;
  onPending: (pending: boolean) => void;
}>) {
  const { run, pending, error } = useWorkOrderMutation(onPending);
  const [showForm, setShowForm] = useState(false);
  const operations = useRef(new Map<string, string>());
  return (
    <section className="work-order-panel work-order-edit-panel">
      <h2>Repuestos y servicios</h2>
      {items.length === 0 && (
        <p className="muted">
          Todavía no hay repuestos ni servicios registrados.
        </p>
      )}
      <ul className="work-order-records">
        {items.map((item) => (
          <li key={item.id}>
            <strong>{item.description}</strong>
            <p>
              {[
                labels[item.type],
                item.code,
                `Cantidad ${item.quantity.replace('.', ',')}`,
                item.loadedBy?.name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {item.voidedAt && <p>Anulado · {item.voidReason}</p>}
          </li>
        ))}
      </ul>
      {canAdd && !showForm && (
        <button
          type="button"
          className="work-order-next"
          disabled={pending}
          onClick={() => setShowForm(true)}
        >
          Agregar servicio o repuesto
        </button>
      )}
      {canAdd && showForm && (
        <form
          className="work-order-rule"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const payload: WorkOrderItemInput = {
              type: data.get('type') === 'PART' ? 'PART' : 'SERVICE',
              description: readFormText(data, 'description'),
              code: readFormText(data, 'code') || null,
              quantity: readFormText(data, 'quantity').replace(',', '.'),
            };
            const signature = JSON.stringify(payload);
            void run(async () => {
              const operationId =
                operations.current.get(signature) ?? crypto.randomUUID();
              operations.current.set(signature, operationId);
              const item = await addWorkOrderItem(id, {
                ...payload,
                operationId,
              });
              operations.current.delete(signature);
              setShowForm(false);
              await onAdded(item);
            });
          }}
        >
          <fieldset className="work-order-main" disabled={pending}>
            <label className="field">
              <span>Tipo</span>
              <select name="type">
                <option value="SERVICE">Servicio</option>
                <option value="PART">Repuesto</option>
              </select>
            </label>
            <label className="field">
              <span>Descripción</span>
              <input name="description" required maxLength={300} />
            </label>
            <label className="field">
              <span>Código (opcional)</span>
              <input name="code" maxLength={60} />
            </label>
            <label className="field">
              <span>Cantidad</span>
              <input
                name="quantity"
                inputMode="decimal"
                required
                defaultValue="1"
                maxLength={13}
              />
            </label>
            <WorkOrderMutationError error={error} />
            <div className="work-order-actions">
              <button type="submit">
                {pending ? 'Agregando…' : 'Confirmar carga'}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => setShowForm(false)}
              >
                Volver
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
