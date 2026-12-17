import { InputHTMLAttributes, forwardRef } from 'react';
import ThaiDateInput from './ThaiDateInput';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

const HAS_TEXT_SIZE_RE = /(?:^|\s)(?:[a-z0-9-]+:)?text-(?:xs|sm|base|lg|xl|2xl|\[)/;
const HAS_WIDTH_RE = /(?:^|\s)!?w-/;
const HAS_MIN_H_RE = /(?:^|\s)!?min-h-/;
const HAS_PX_RE = /(?:^|\s)!?p(?:x)?-/;
const HAS_PY_RE = /(?:^|\s)!?p(?:y)?-/;

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = '', invalid = false, id, type, ...props },
  ref,
) {
  if (type === 'date') {
    return <ThaiDateInput ref={ref} id={id} className={className} invalid={invalid} {...props} />;
  }

  return (
    <input
      ref={ref}
      id={id}
      type={type}
      className={[
        HAS_WIDTH_RE.test(className) ? '' : 'w-full',
        HAS_MIN_H_RE.test(className) ? '' : 'min-h-11',
        HAS_PX_RE.test(className) ? '' : 'px-3',
        HAS_PY_RE.test(className) ? '' : 'py-2.5',
        'rounded-DEFAULT border bg-surface text-ink placeholder:text-muted transition-colors duration-200',
        HAS_TEXT_SIZE_RE.test(className) ? '' : 'text-base sm:text-sm',
        invalid
          ? 'border-destructive focus:border-destructive'
          : 'border-border focus:border-accent',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
});

export default Input;
