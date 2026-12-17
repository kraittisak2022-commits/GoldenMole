import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import Input from './Input';

function ControlledDateHarness({
  initial = '2026-12-04',
  min,
  max,
  required = false,
  onIsoChange,
}: {
  initial?: string;
  min?: string;
  max?: string;
  required?: boolean;
  onIsoChange?: (val: string) => void;
}) {
  const [val, setVal] = useState(initial);
  return (
    <div>
      <label htmlFor="r-date">วันที่</label>
      <Input
        id="r-date"
        type="date"
        value={val}
        min={min}
        max={max}
        required={required}
        onChange={(e) => {
          setVal(e.target.value);
          onIsoChange?.(e.target.value);
        }}
      />
      <output data-testid="iso-out">{val}</output>
    </div>
  );
}

describe('Input type="date" (Thai Buddhist Era dd/mm/yyyy)', () => {
  it('displays ISO YYYY-MM-DD values as dd/mm/yyyy in Buddhist Era (พ.ศ.) instead of US MM/DD/YYYY', () => {
    render(<ControlledDateHarness initial="2026-12-04" />);
    const input = screen.getByLabelText('วันที่');
    expect(input).toHaveValue('04/12/2569');
    expect(input).toHaveAttribute('data-iso-value', '2026-12-04');
  });

  it('emits ISO YYYY-MM-DD when user types Thai BE dd/mm/yyyy or compact ddmmyyyy', async () => {
    const onIsoChange = vi.fn();
    const user = userEvent.setup();
    render(<ControlledDateHarness initial="2026-12-04" onIsoChange={onIsoChange} />);

    const input = screen.getByLabelText('วันที่');
    await user.clear(input);
    await user.type(input, '15/11/2569');
    expect(screen.getByTestId('iso-out')).toHaveTextContent('2026-11-15');
    expect(input).toHaveValue('15/11/2569');

    await user.clear(input);
    await user.type(input, '09082569');
    fireEvent.blur(input);
    expect(screen.getByTestId('iso-out')).toHaveTextContent('2026-08-09');
    expect(input).toHaveValue('09/08/2569');
    expect(onIsoChange).toHaveBeenLastCalledWith('2026-08-09');
  });

  it('accepts programmatic ISO YYYY-MM-DD change events and formats display as dd/mm/yyyy พ.ศ.', () => {
    render(<ControlledDateHarness initial="2026-12-04" />);
    const input = screen.getByLabelText('วันที่');
    fireEvent.change(input, { target: { value: '2026-11-16' } });
    expect(screen.getByTestId('iso-out')).toHaveTextContent('2026-11-16');
    expect(input).toHaveValue('16/11/2569');
  });

  it('opens a Thai Buddhist Era calendar popover and selects dates cleanly', async () => {
    const user = userEvent.setup();
    render(<ControlledDateHarness initial="2026-12-04" min="2026-12-03" max="2026-12-20" />);

    await user.click(screen.getByRole('button', { name: 'เลือกวันที่จากปฏิทิน' }));
    const calendar = screen.getByRole('dialog', { name: 'ปฏิทินเลือกวันที่ (พ.ศ.)' });

    // Month and BE year selectors show ธันวาคม and 2569
    expect(within(calendar).getByLabelText('เลือกเดือน')).toHaveValue('11');
    expect(within(calendar).getByLabelText('เลือกปี พ.ศ.')).toHaveValue('2569');

    // Out-of-range days are disabled
    expect(within(calendar).getByRole('button', { name: '02/12/2569' })).toBeDisabled();
    expect(within(calendar).getByRole('button', { name: '21/12/2569' })).toBeDisabled();

    // Selecting an in-range day updates both ISO value and Thai BE display and closes popover
    await user.click(within(calendar).getByRole('button', { name: '10/12/2569' }));
    expect(screen.getByTestId('iso-out')).toHaveTextContent('2026-12-10');
    expect(screen.getByLabelText('วันที่')).toHaveValue('10/12/2569');
    expect(screen.queryByRole('dialog', { name: 'ปฏิทินเลือกวันที่ (พ.ศ.)' })).not.toBeInTheDocument();
  });

  it('closes calendar popover on Escape without closing a parent modal listener', async () => {
    const user = userEvent.setup();
    const parentEscape = vi.fn();
    window.addEventListener('keydown', parentEscape);
    try {
      render(<ControlledDateHarness initial="2026-12-04" />);
      await user.click(screen.getByRole('button', { name: 'เลือกวันที่จากปฏิทิน' }));
      expect(screen.getByRole('dialog', { name: 'ปฏิทินเลือกวันที่ (พ.ศ.)' })).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'ปฏิทินเลือกวันที่ (พ.ศ.)' })).not.toBeInTheDocument();
      expect(parentEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', parentEscape);
    }
  });
});
