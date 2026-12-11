import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useSearchDraft } from '../useSearchDraft';

it('conserva lo tipeado aunque la URL llegue atrasada y adopta una navegación externa', () => {
  const commit = vi.fn();
  const { result, rerender } = renderHook(
    ({ value }) => useSearchDraft(value, commit),
    { initialProps: { value: '' } },
  );
  // Se tipea rápido: la URL todavía no se actualizó.
  act(() => result.current.onChange('s'));
  act(() => result.current.onChange('so'));
  act(() => result.current.onChange('sof'));
  rerender({ value: '' });
  expect(result.current.value).toBe('sof');
  // Las actualizaciones atrasadas de la URL no pisan el texto.
  rerender({ value: 's' });
  rerender({ value: 'so' });
  expect(result.current.value).toBe('sof');
  rerender({ value: 'sof' });
  expect(result.current.value).toBe('sof');
  expect(commit).toHaveBeenLastCalledWith('sof');
  // Volver a la pantalla sin búsqueda (por ejemplo, desde el menú) limpia el campo.
  rerender({ value: '' });
  expect(result.current.value).toBe('');
});
