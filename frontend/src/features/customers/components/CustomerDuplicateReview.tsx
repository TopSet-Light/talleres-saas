import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { Modal } from '../../../shared/ui/Modal';
import { RecordStatus } from '../../../shared/ui/RecordStatus';
import type { DuplicateMatch } from '../api/customers';
import { customerName } from '../lib/format';

const fieldLabels = {
  phone: 'Teléfono',
  taxId: 'DNI/CUIT',
  email: 'Email',
};

/** Aviso posterior al guardado: la ficha ya existe y se parece a otras. */
export function CustomerDuplicateReview({
  savedName,
  matches,
  onReturn,
  onViewSaved,
  onDismiss,
}: Readonly<{
  savedName: string;
  matches: DuplicateMatch[];
  onReturn: () => void;
  onViewSaved: () => void;
  onDismiss: () => void;
}>) {
  return createPortal(
    <Modal
      title="Posible cliente duplicado"
      eyebrow="Clientes"
      description="Revisá si ya lo tenías cargado."
      busy={false}
      onDismiss={onDismiss}
    >
      <div className="customer-duplicates">
        <p className="customer-warning">
          La ficha de <strong>{savedName}</strong> ya se guardó, pero sus datos
          coinciden con otras fichas del taller.
        </p>
        <ul>
          {matches.map((match) => (
            <li key={match.id}>
              <div>
                <strong>{customerName(match)}</strong>
                <small>
                  Coincide en{' '}
                  {match.matchedFields
                    .map((field) => fieldLabels[field])
                    .join(', ')}
                </small>
              </div>
              <RecordStatus active={match.active} />
              <Link
                to={`/clientes/${encodeURIComponent(match.id)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ver ficha{' '}
                <span className="visually-hidden">
                  de {customerName(match)} (nueva pestaña)
                </span>
                <span aria-hidden="true">↗</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <div className="workspace-modal-actions">
        <button type="button" className="secondary" onClick={onReturn}>
          Volver a editar
        </button>
        <button type="button" onClick={onViewSaved}>
          Ver ficha guardada
        </button>
      </div>
    </Modal>,
    document.body,
  );
}
