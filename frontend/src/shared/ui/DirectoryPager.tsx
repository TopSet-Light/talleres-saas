import { useSearchParams } from 'react-router';
import { useQuery } from '../api/useQuery';
import { request } from '../api/http';

type Page<T> = { items: T[]; hasNext: boolean };
function loadPage(path: string) {
  return request<Page<unknown>>(path);
}
export function useDirectory<T>(
  resource: 'customers' | 'vehicles',
  query: string,
  status: string,
) {
  const [params, setParams] = useSearchParams();
  const raw = params.get('pagina') ?? '1';
  const page = /^[1-9][0-9]{0,6}$/.test(raw) ? Number(raw) : 1;
  const search = new URLSearchParams({
    page: String(page),
    status:
      status === 'archivados'
        ? 'archived'
        : status === 'todos'
          ? 'all'
          : 'active',
  });
  if (query.trim()) search.set('q', query.trim());
  const { result, retry } = useQuery(
    loadPage,
    '/' + resource + '?' + search,
    250,
  );
  const data = result.status === 'success' ? result.data : undefined;
  function go(number: number) {
    const next = new URLSearchParams(params);
    if (number > 1) next.set('pagina', String(number));
    else next.delete('pagina');
    setParams(next, { replace: true });
  }
  const items = (data?.items ?? []) as T[];
  function refresh() {
    if (page > 1 && items.length === 1) go(page - 1);
    else retry();
  }
  const pager =
    data && (page > 1 || data.hasNext) ? (
      <nav className="directory-pager" aria-label="Paginación">
        <button
          className="secondary"
          type="button"
          disabled={page === 1}
          onClick={() => go(page - 1)}
        >
          Anterior
        </button>
        <span aria-live="polite">Página {page}</span>
        <button
          className="secondary"
          type="button"
          disabled={!data.hasNext}
          onClick={() => go(page + 1)}
        >
          Siguiente
        </button>
      </nav>
    ) : null;
  return { items, result, retry, refresh, pager };
}
