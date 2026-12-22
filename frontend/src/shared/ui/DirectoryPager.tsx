import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery } from '../api/useQuery';
import { request } from '../api/http';
import { RecordPagination, usePageSize } from './RecordPagination';

type Page<T> = { items: T[]; page: number; total: number };

function loadPage(path: string) {
  return request<Page<unknown>>(path);
}

const names = {
  customers: { singular: 'cliente', plural: 'clientes' },
  vehicles: { singular: 'vehículo', plural: 'vehículos' },
};

export function useDirectory<T>(
  resource: 'customers' | 'vehicles',
  query: string,
  status: string,
) {
  const [params, setParams] = useSearchParams();
  const raw = params.get('pagina') ?? '1';
  const page = /^[1-9][0-9]{0,6}$/.test(raw) ? Number(raw) : 1;
  const { desktop, limit } = usePageSize(params.get('cantidad'));
  const search = new URLSearchParams({
    page: String(page),
    status:
      status === 'archivados'
        ? 'archived'
        : status === 'todos'
          ? 'all'
          : 'active',
  });
  if (query.trim()) {
    search.set('q', query.trim());
    if (resource === 'vehicles') search.set('byOwner', 'true');
  }
  if (limit !== 10) search.set('limit', String(limit));

  const { result, retry } = useQuery(
    loadPage,
    '/' + resource + '?' + search,
    250,
  );
  const data = result.status === 'success' ? result.data : undefined;
  const current = data?.page ?? page;

  useEffect(() => {
    if (current === page) return;
    const next = new URLSearchParams(params);
    if (current > 1) next.set('pagina', String(current));
    else next.delete('pagina');
    setParams(next, { replace: true });
  }, [current, page, params, setParams]);

  function goToPage(number: number) {
    const next = new URLSearchParams(params);
    if (number > 1) next.set('pagina', String(number));
    else next.delete('pagina');
    setParams(next, { replace: true });
  }

  function onSize(size: string) {
    const next = new URLSearchParams(params);
    next.delete('pagina');
    if (size) next.set('cantidad', size);
    else next.delete('cantidad');
    setParams(next, { replace: true });
  }

  const items = (data?.items ?? []) as T[];
  const pager =
    data && data.total > 0 ? (
      <RecordPagination
        page={current}
        limit={limit}
        total={data.total}
        desktop={desktop}
        goToPage={goToPage}
        count={items.length}
        {...names[resource]}
        onSize={onSize}
      />
    ) : null;
  /** Datos de la página para pantallas que dibujan su propia paginación. */
  const paging =
    data && data.total > 0
      ? {
          page: current,
          pages: Math.ceil(data.total / limit),
          first: (current - 1) * limit + 1,
          last: (current - 1) * limit + items.length,
          total: data.total,
          goToPage,
        }
      : null;
  return { items, result, retry, pager, paging, desktop };
}
