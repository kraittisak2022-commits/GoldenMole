import { SelectHTMLAttributes, forwardRef } from 'react';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

const HAS_TEXT_SIZE_RE = /(?:^|\s)(?:[a-z0-9-]+:)?text-(?:xs|sm|base|lg|xl|2xl|\[)/;
const HAS_PX_RE = /(?:^|\s)!?p(?:x)?-/;
const HAS_PY_RE = /(?:^|\s)!?p(?:y)?-/;

const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className = '', invalid = false, children, ...props },
  ref,
) {
  const hasWidth = /(?:^|\s)!?w-/.test(className);
  const hasMinHeight = /(?:^|\s)!?min-h-/.test(className);

  return (
    <select
      ref={ref}
      className={[
        hasWidth ? '' : 'w-full',
        hasMinHeight ? '' : 'min-h-11',
        HAS_PX_RE.test(className) ? '' : 'px-3',
        HAS_PY_RE.test(className) ? '' : 'py-2.5',
        'rounded-DEFAULT border bg-surface text-ink transition-colors duration-200',
        HAS_TEXT_SIZE_RE.test(className) ? '' : 'text-base sm:text-sm',
        invalid ? 'border-destructive' : 'border-border focus:border-accent',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </select>
  );
});

export default Select;
