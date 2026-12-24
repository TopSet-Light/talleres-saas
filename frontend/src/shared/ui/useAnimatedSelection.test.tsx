import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAnimatedSelection } from './useAnimatedSelection';

function Options({ selected }: { selected?: string }) {
  const selection = useAnimatedSelection();
  return (
    <div ref={selection} role="group" aria-label="Estado">
      {['Primera', 'Segunda'].map((label) => (
        <button key={label} type="button" aria-pressed={selected === label}>
          {label}
        </button>
      ))}
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('moves the selection in both directions and hides it without an active option', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this.textContent === 'Segunda' ? 80 : 4;
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(70);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(160);

  const { rerender } = render(<Options selected="Primera" />);
  const group = screen.getByRole('group', { name: 'Estado' });
  expect(group).toHaveAttribute('data-selection-ready', 'true');
  expect(group.style.getPropertyValue('--selection-left')).toBe('4px');

  rerender(<Options selected="Segunda" />);
  expect(group).toHaveAttribute('data-direction', 'forward');
  expect(group.style.getPropertyValue('--selection-left')).toBe('80px');
  expect(group.style.getPropertyValue('--selection-right')).toBe('10px');

  rerender(<Options selected="Primera" />);
  expect(group).toHaveAttribute('data-direction', 'backward');

  rerender(<Options />);
  expect(group).toHaveAttribute('data-selection-ready', 'false');
});
