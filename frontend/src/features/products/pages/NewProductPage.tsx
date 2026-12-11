import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ProductForm } from '../components/ProductForm';

export function NewProductPage() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const [pending, setPending] = useState(false);

  return (
    <main className="products-page product-create">
      <Link className="products-back" to={`/productos${search}`}>
        ‹ Productos
      </Link>
      <header className="products-heading">
        <span className="products-eyebrow">Gestión / Formulario</span>
        <h1>Nuevo producto</h1>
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
