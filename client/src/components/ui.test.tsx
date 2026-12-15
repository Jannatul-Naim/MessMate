import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ActionButton, Stepper } from './ui';

describe('Stepper', () => {
  it('steps by half meals within bounds', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Stepper label="meals" value={0} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Decrease meals' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Increase meals' }));
    expect(onChange).toHaveBeenLastCalledWith(0.5);

    rerender(<Stepper label="meals" value={10} onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Increase meals' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Decrease meals' }));
    expect(onChange).toHaveBeenLastCalledWith(9.5);
  });

  it('can be disabled', () => {
    render(<Stepper label="meals" value={2} onChange={() => {}} disabled />);
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled();
  });
});

describe('ActionButton', () => {
  it('shows the error when the action fails', async () => {
    render(<ActionButton action={() => Promise.reject(new Error('Nope'))}>Do it</ActionButton>);
    await userEvent.click(screen.getByRole('button', { name: 'Do it' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Nope');
  });

  it('does nothing when the confirmation is cancelled', async () => {
    const action = vi.fn(() => Promise.resolve());
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <ActionButton action={action} confirm="Sure?">
        Delete
      </ActionButton>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(action).not.toHaveBeenCalled();
  });
});
