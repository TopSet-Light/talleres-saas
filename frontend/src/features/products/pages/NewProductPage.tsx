import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { BackButton } from '../../../shared/ui/BackButton';
import { ProductForm } from '../components/ProductForm';

export function NewProductPage() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const [pending, setPending] = useState(false);

  return (
    <main className="products-page product-create">
      <header className="products-heading">
        <div className="heading-with-back">
          <BackButton
            className="products-mobile"
            to={`/productos${search}`}
            label="Volver a productos"
          />
          <div>
            <span className="products-eyebrow">Gestión / Formulario</span>
            <h1>Nuevo producto</h1>
          </div>
        </div>
        <p>Registrá los datos del catálogo y el stock mínimo.</p>
      </header>
      <div className="products-panel product-create-panel">
        <h2>Datos</h2>
        <ProductForm
          pending={pending}
          onPending={setPending}
          onSaved={({ id }) =>
            navigate(`/productos/${encodeURIComponent(id)}${search}`, {
              replace: true,
            })
          }
        />
      </div>
    </main>
  );
}
