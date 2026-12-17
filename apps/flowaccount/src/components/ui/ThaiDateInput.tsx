import {
  ChangeEvent,
  ChangeEventHandler,
  FocusEvent,
  InputHTMLAttributes,
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  TH_MONTHS,
  formatThaiShortDate,
  localTodayIso,
  parseThaiDateToIso,
} from '../../lib/ledgerMonth';

export interface ThaiDateInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  invalid?: boolean;
}

const TH_WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] as const;
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const HAS_TEXT_SIZE_RE = /(?:^|\s)(?:[a-z0-9-]+:)?text-(?:xs|sm|base|lg|xl|2xl|\[)/;
const WIDTH_TOKEN_RE = /^(?:[a-z0-9-]+:)?!?w-/;
const HAS_MIN_H_RE = /(?:^|\s)!?min-h-/;
const HAS_PX_RE = /(?:^|\s)!?p(?:x)?-/;
const HAS_PY_RE = /(?:^|\s)!?p(?:y)?-/;

function normalizeIsoProp(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return ISO_RE.test(trimmed) ? trimmed : '';
}

function splitWrapperWidthClasses(className: string): {
  wrapperWidth: string;
  inputRest: string;
} {
  const tokens = className.trim().split(/\s+/).filter(Boolean);
  const widthTokens: string[] = [];
  const restTokens: string[] = [];
  for (const token of tokens) {
    if (WIDTH_TOKEN_RE.test(token)) {
      widthTokens.push(token);
    } else {
      restTokens.push(token);
    }
  }
  return {
    wrapperWidth: widthTokens.length > 0 ? widthTokens.join(' ') : 'w-full',
    inputRest: restTokens.join(' '),
  };
}

function emitIsoChange(
  onChange: ChangeEventHandler<HTMLInputElement> | undefined,
  inputEl: HTMLInputElement | null,
  isoValue: string,
  id?: string,
  name?: string,
) {
  if (!onChange) return;
  const target = Object.create(inputEl || {}) as HTMLInputElement;
  Object.defineProperty(target, 'value', { value: isoValue, enumerable: true });
  Object.defineProperty(target, 'id', { value: inputEl?.id ?? id ?? '', enumerable: true });
  Object.defineProperty(target, 'name', { value: inputEl?.name ?? name ?? '', enumerable: true });
  const syntheticEvent = {
    target,
    currentTarget: target,
    type: 'change',
    bubbles: true,
    cancelable: false,
    preventDefault: () => {},
    stopPropagation: () => {},
  } as ChangeEvent<HTMLInputElement>;
  onChange(syntheticEvent);
}

function isOutOfBounds(iso: string, minIso: string, maxIso: string): string | null {
  if (!iso) return null;
  if (minIso && iso < minIso) {
    return `วันที่ต้องไม่น้อยกว่า ${formatThaiShortDate(minIso)}`;
  }
  if (maxIso && iso > maxIso) {
    return `วันที่ต้องไม่เกิน ${formatThaiShortDate(maxIso)}`;
  }
  return null;
}

function parseViewMonth(iso: string): { yearCe: number; monthIdx: number } {
  if (ISO_RE.test(iso)) {
    const [y, m] = iso.split('-').map(Number);
    return { yearCe: y, monthIdx: m - 1 };
  }
  const now = new Date();
  return { yearCe: now.getFullYear(), monthIdx: now.getMonth() };
}

function formatIsoYmd(yearCe: number, monthIdx: number, day: number): string {
  return `${String(yearCe).padStart(4, '0')}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const ThaiDateInput = forwardRef<HTMLInputElement, ThaiDateInputProps>(function ThaiDateInput(
  {
    className = '',
    invalid = false,
    id,
    name,
    value,
    defaultValue,
    min,
    max,
    required,
    disabled,
    readOnly,
    placeholder,
    onChange,
    onBlur,
    onFocus,
    ...restProps
  },
  forwardedRef,
) {
  const isControlled = value !== undefined;
  const propIso = normalizeIsoProp(isControlled ? value : defaultValue);
  const minIso = normalizeIsoProp(min);
  const maxIso = normalizeIsoProp(max);

  const [uncontrolledIso, setUncontrolledIso] = useState(propIso);
  const activeIso = isControlled ? propIso : uncontrolledIso;

  const [draftText, setDraftText] = useState(() =>
    activeIso ? formatThaiShortDate(activeIso) : '',
  );
  const [hasFormatError, setHasFormatError] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => parseViewMonth(activeIso));
  const [popoverStyle, setPopoverStyle] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const innerInputRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedIsoRef = useRef(activeIso);

  const setInputRef = useCallback(
    (node: HTMLInputElement | null) => {
      innerInputRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef],
  );

  // Sync visible text whenever external controlled value changes
  useEffect(() => {
    if (activeIso !== lastSyncedIsoRef.current) {
      lastSyncedIsoRef.current = activeIso;
      setDraftText(activeIso ? formatThaiShortDate(activeIso) : '');
      setHasFormatError(false);
      innerInputRef.current?.setCustomValidity('');
      if (activeIso) {
        setView(parseViewMonth(activeIso));
      }
    }
  }, [activeIso]);

  const updatePopoverPosition = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popupWidth = 288;
    const popupHeight = 336;
    const gap = 6;
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;

    const spaceBelow = vh - rect.bottom;
    const top =
      spaceBelow < popupHeight + gap && rect.top > popupHeight + gap
        ? Math.max(8, rect.top - popupHeight - gap)
        : Math.min(Math.max(8, rect.bottom + gap), Math.max(8, vh - popupHeight - 8));
    const left = Math.min(Math.max(8, rect.left), Math.max(8, vw - popupWidth - 8));
    setPopoverStyle({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (wrapperRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };

    // Capture phase so pressing Escape closes ONLY the calendar popover, not a parent Modal
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        innerInputRef.current?.focus();
      }
    };

    const handleReposition = () => updatePopoverPosition();

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePopoverPosition]);

  const commitIso = useCallback(
    (nextIso: string, formattedDisplay: string) => {
      lastSyncedIsoRef.current = nextIso;
      if (!isControlled) setUncontrolledIso(nextIso);
      setDraftText(formattedDisplay);
      setHasFormatError(false);
      innerInputRef.current?.setCustomValidity('');
      if (nextIso) setView(parseViewMonth(nextIso));
      emitIsoChange(onChange, innerInputRef.current, nextIso, id, name);
    },
    [id, isControlled, name, onChange],
  );

  const handleTextChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraftText(raw);

    if (raw.trim() === '') {
      lastSyncedIsoRef.current = '';
      if (!isControlled) setUncontrolledIso('');
      setHasFormatError(false);
      e.target.setCustomValidity('');
      emitIsoChange(onChange, innerInputRef.current, '', id, name);
      return;
    }

    const parsed = parseThaiDateToIso(raw);
    if (parsed) {
      const boundError = isOutOfBounds(parsed, minIso, maxIso);
      if (boundError) {
        setHasFormatError(true);
        e.target.setCustomValidity(boundError);
        return;
      }
      // If caller/user pasted or dispatched ISO YYYY-MM-DD, format display right away to dd/mm/yyyy BE
      const displayVal = ISO_RE.test(raw.trim()) ? formatThaiShortDate(parsed) : raw;
      commitIso(parsed, displayVal);
    } else {
      e.target.setCustomValidity('');
      setHasFormatError(false);
    }
  };

  const handleTextBlur = (e: FocusEvent<HTMLInputElement>) => {
    const trimmed = draftText.trim();
    if (!trimmed) {
      setHasFormatError(false);
      e.target.setCustomValidity('');
    } else {
      const parsed = parseThaiDateToIso(trimmed);
      if (!parsed) {
        setHasFormatError(true);
        e.target.setCustomValidity('กรุณาระบุวันที่ในรูปแบบ วว/ดด/ปปปป (พ.ศ.)');
      } else {
        const boundError = isOutOfBounds(parsed, minIso, maxIso);
        if (boundError) {
          setHasFormatError(true);
          e.target.setCustomValidity(boundError);
        } else {
          const canonical = formatThaiShortDate(parsed);
          setDraftText(canonical);
          setHasFormatError(false);
          e.target.setCustomValidity('');
          if (parsed !== activeIso) {
            commitIso(parsed, canonical);
          }
        }
      }
    }
    onBlur?.(e);
  };

  const handleToggleCalendar = () => {
    if (disabled || readOnly) return;
    if (!open) {
      setView(parseViewMonth(activeIso || minIso || maxIso));
      updatePopoverPosition();
    }
    setOpen((prev) => !prev);
  };

  const shiftViewMonth = (delta: number) => {
    setView((prev) => {
      const d = new Date(prev.yearCe, prev.monthIdx + delta, 1);
      return { yearCe: d.getFullYear(), monthIdx: d.getMonth() };
    });
  };

  const todayIso = localTodayIso();
  const todayDisabled = Boolean(isOutOfBounds(todayIso, minIso, maxIso));

  const yearOptionsCe = useMemo(() => {
    const currentCe = new Date().getFullYear();
    const minY = Math.min(currentCe - 10, view.yearCe - 5, 2020);
    const maxY = Math.max(currentCe + 10, view.yearCe + 5);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y += 1) list.push(y);
    return list;
  }, [view.yearCe]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(view.yearCe, view.monthIdx, 1).getDay();
    const daysInCurrentMonth = new Date(view.yearCe, view.monthIdx + 1, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInCurrentMonth; d += 1) {
      cells.push({ day: d, iso: formatIsoYmd(view.yearCe, view.monthIdx, d) });
    }
    return cells;
  }, [view.yearCe, view.monthIdx]);

  const { wrapperWidth, inputRest } = splitWrapperWidthClasses(className);
  const showInvalid = invalid || hasFormatError;

  const inputClasses = [
    'w-full',
    HAS_MIN_H_RE.test(inputRest) ? '' : 'min-h-11',
    HAS_PX_RE.test(inputRest) ? '' : 'pl-3',
    'pr-10',
    HAS_PY_RE.test(inputRest) ? '' : 'py-2.5',
    'rounded-DEFAULT border bg-surface text-ink tabular-nums placeholder:text-muted transition-colors duration-200',
    HAS_TEXT_SIZE_RE.test(inputRest) ? '' : 'text-base sm:text-sm',
    showInvalid
      ? 'border-destructive focus:border-destructive'
      : 'border-border focus:border-accent',
    inputRest,
  ]
    .filter(Boolean)
    .join(' ');

  const popover =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="ปฏิทินเลือกวันที่ (พ.ศ.)"
            style={{ top: popoverStyle.top, left: popoverStyle.left }}
            className="fixed z-[120] w-72 rounded-xl border border-border bg-white p-3 shadow-xl ring-1 ring-slate-900/10"
          >
            <div className="mb-2.5 flex items-center justify-between gap-1.5">
              <button
                type="button"
                aria-label="เดือนก่อนหน้า"
                onClick={() => shiftViewMonth(-1)}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-ink hover:bg-slate-50"
              >
                <ChevronLeft size={16} aria-hidden />
              </button>

              <div className="flex min-w-0 flex-1 items-center justify-center gap-1">
                <select
                  aria-label="เลือกเดือน"
                  value={String(view.monthIdx)}
                  onChange={(e) =>
                    setView((prev) => ({ ...prev, monthIdx: Number(e.target.value) }))
                  }
                  className="h-8 min-w-0 flex-1 cursor-pointer rounded-lg border border-border bg-surface px-1.5 text-xs font-semibold text-ink focus:border-accent focus:outline-none"
                >
                  {TH_MONTHS.map((mName, idx) => (
                    <option key={mName} value={String(idx)}>
                      {mName}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="เลือกปี พ.ศ."
                  value={String(view.yearCe + 543)}
                  onChange={(e) =>
                    setView((prev) => ({ ...prev, yearCe: Number(e.target.value) - 543 }))
                  }
                  className="h-8 w-[4.5rem] shrink-0 cursor-pointer rounded-lg border border-border bg-surface px-1.5 text-xs font-semibold tabular-nums text-ink focus:border-accent focus:outline-none"
                >
                  {yearOptionsCe.map((ce) => (
                    <option key={ce} value={String(ce + 543)}>
                      {ce + 543}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                aria-label="เดือนถัดไป"
                onClick={() => shiftViewMonth(1)}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-ink hover:bg-slate-50"
              >
                <ChevronRight size={16} aria-hidden />
              </button>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold text-muted">
              {TH_WEEKDAYS.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="h-8" />;
                const isSelected = cell.iso === activeIso;
                const isToday = cell.iso === todayIso;
                const cellDisabled = Boolean(isOutOfBounds(cell.iso, minIso, maxIso));
                const labelBe = formatThaiShortDate(cell.iso);
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={cellDisabled}
                    aria-label={labelBe}
                    aria-pressed={isSelected}
                    onClick={() => {
                      commitIso(cell.iso, labelBe);
                      setOpen(false);
                    }}
                    className={[
                      'h-8 w-full rounded-lg text-xs font-medium tabular-nums transition-colors',
                      cellDisabled
                        ? 'cursor-not-allowed text-slate-300'
                        : isSelected
                          ? 'cursor-pointer bg-accent font-semibold text-white'
                          : isToday
                            ? 'cursor-pointer border border-accent/60 bg-sky-50 font-semibold text-accent hover:bg-sky-100'
                            : 'cursor-pointer text-ink hover:bg-slate-100',
                    ].join(' ')}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
              <button
                type="button"
                disabled={todayDisabled}
                onClick={() => {
                  commitIso(todayIso, formatThaiShortDate(todayIso));
                  setOpen(false);
                }}
                className="cursor-pointer font-medium text-accent hover:underline disabled:cursor-not-allowed disabled:text-slate-300"
              >
                วันนี้ ({formatThaiShortDate(todayIso)})
              </button>
              {!required && activeIso ? (
                <button
                  type="button"
                  onClick={() => {
                    commitIso('', '');
                    setOpen(false);
                  }}
                  className="cursor-pointer font-medium text-muted hover:text-destructive"
                >
                  ล้างวันที่
                </button>
              ) : null}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={wrapperRef} className={`relative inline-flex items-center ${wrapperWidth}`}>
      <input
        ref={setInputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={draftText}
        placeholder={placeholder ?? 'วว/ดด/ปปปป'}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        data-iso-value={activeIso}
        aria-invalid={showInvalid || undefined}
        onChange={handleTextChange}
        onBlur={handleTextBlur}
        onFocus={onFocus}
        className={inputClasses}
        {...restProps}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled || readOnly}
        aria-label="เลือกวันที่จากปฏิทิน"
        aria-expanded={open}
        onClick={handleToggleCalendar}
        className="absolute right-1.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Calendar size={16} aria-hidden />
      </button>
      {popover}
    </div>
  );
});

export default ThaiDateInput;
