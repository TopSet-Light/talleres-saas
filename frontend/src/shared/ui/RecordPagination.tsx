import useMediaQuery from '@mui/material/useMediaQuery';
import ChevronLeftRounded from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import './record-pagination.css';
export function usePageSize(size: string | null) {
  const desktop = useMediaQuery('(min-width: 900px)');

  const limit = desktop && (size === '25' || size === '50') ? Number(size) : 10;
  return { desktop, limit };
}
export function RecordPagination({
  page,
  limit,
  total,
  desktop,
  goToPage,
  count,
  singular,
  plural,
  onSize,
  busy,
}: Readonly<{
  page: number;
  limit: number;
  total: number;
  desktop: boolean;
  goToPage: (page: number) => void;
  count: number;
  singular: string;
  plural: string;
  onSize: (size: string) => void;
  busy?: boolean;
}>) {
  const pages = Math.ceil(total / limit);
  const visiblePages = Math.min(pages, desktop ? 5 : 3);
  const start = Math.max(
    1,
    Math.min(page - Math.floor(visiblePages / 2), pages - visiblePages + 1),
  );

  return (
    <footer className="record-pagination">
      <span>
        Mostrando {(page - 1) * limit + 1}–{(page - 1) * limit + count} de{' '}
        {total.toLocaleString('es-AR')} {total === 1 ? singular : plural}
      </span>
      {desktop && (
        <label>
          Por página
          <select
            disabled={busy}
            value={limit}
            onChange={(event) =>
              onSize(event.target.value === '10' ? '' : event.target.value)
            }
          >
            {[10, 25, 50].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      )}
      {pages > 1 && (
        <nav aria-label={'Páginas de ' + plural}>
          <button
            type="button"
            className="secondary"
            aria-label="Página anterior"
            disabled={busy || page === 1}
            onClick={() => goToPage(page - 1)}
          >
            <ChevronLeftRounded />
          </button>
          {Array.from(
            { length: visiblePages },
            (_, index) => start + index,
          ).map((number) => (
            <button
              key={number}
              type="button"
              className={number === page ? 'primary' : 'secondary'}
              aria-label={'Página ' + number}
              disabled={busy}
              aria-current={number === page ? 'page' : undefined}
              onClick={() => goToPage(number)}
            >
              {number}
            </button>
          ))}
          <button
            type="button"
            className="secondary"
            aria-label="Página siguiente"
            disabled={busy || page === pages}
            onClick={() => goToPage(page + 1)}
          >
            <ChevronRightRounded />
          </button>
        </nav>
      )}
    </footer>
  );
}
