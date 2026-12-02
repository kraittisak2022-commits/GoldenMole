import { InputHTMLAttributes, forwardRef } from 'react';

interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'> {
  value: number | '';
  onValueChange: (n: number | '') => void;
  invalid?: boolean;
}

const HAS_TEXT_SIZE_RE = /(?:^|\s)(?:[a-z0-9-]+:)?text-(?:xs|sm|base|lg|xl|2xl|\[)/;
const HAS_WIDTH_RE = /(?:^|\s)!?w-/;
const HAS_MIN_H_RE = /(?:^|\s)!?min-h-/;
const HAS_PX_RE = /(?:^|\s)!?p(?:x)?-/;
const HAS_PY_RE = /(?:^|\s)!?p(?:y)?-/;

const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  { value, onValueChange, className = '', invalid = false, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      type="number"
      inputMode="decimal"
      min={0}
      step="0.01"
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        if (v === '') onValueChange('');
        else onValueChange(Number(v));
      }}
      className={[
        HAS_WIDTH_RE.test(className) ? '' : 'w-full',
        HAS_MIN_H_RE.test(className) ? '' : 'min-h-11',
        HAS_PX_RE.test(className) ? '' : 'px-3',
        HAS_PY_RE.test(className) ? '' : 'py-2.5',
        'rounded-DEFAULT border bg-surface text-ink tabular-nums transition-colors duration-200',
        HAS_TEXT_SIZE_RE.test(className) ? '' : 'text-base sm:text-sm',
        invalid ? 'border-destructive' : 'border-border focus:border-accent',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
});

export default MoneyInput;
