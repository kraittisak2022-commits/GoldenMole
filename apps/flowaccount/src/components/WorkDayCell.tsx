import { memo, useRef, useState } from 'react';
import type { FaEmployee } from '../types';
import { formatMoney } from '../types';

export type WorkDayCellProps = {
  employee: FaEmployee;
  day: number;
  displayVal: string;
  isLeave: boolean;
  isFilled: boolean;
  disabled: boolean;
  quickFillAmount?: number;
  ariaLabelPrefix?: string;
  onQuickFill: (emp: FaEmployee, day: number) => void;
  onCommitValue: (emp: FaEmployee, day: number, raw: string) => void;
  onStartDragFill: (emp: FaEmployee, day: number) => void;
  onDragEnterEmpty: (emp: FaEmployee, day: number) => void;
  onHoverDay: (day: number | null) => void;
};

const WorkDayCell = memo(function WorkDayCell({
  employee,
  day,
  displayVal,
  isLeave,
  isFilled,
  disabled,
  quickFillAmount,
  ariaLabelPrefix,
  onQuickFill,
  onCommitValue,
  onStartDragFill,
  onDragEnterEmpty,
  onHoverDay,
}: WorkDayCellProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(displayVal);
  const skipBlurCommitRef = useRef(false);
  const filledOnPointerDownRef = useRef(false);
  const selectOnMouseUpRef = useRef(false);

  const fillAmount = quickFillAmount ?? employee.basePay;
  const isEmpty = !displayVal;
  const canQuickFill = isEmpty && fillAmount > 0;
  const inputValue = isFocused ? draft : displayVal;

  const handlePointerEnter = () => {
    onHoverDay(day);
    if (!disabled && canQuickFill) {
      onDragEnterEmpty(employee, day);
    }
  };

  return (
    <td className="px-0.5 py-1 text-center" onPointerEnter={handlePointerEnter}>
      <input
        type="text"
        disabled={disabled}
        value={inputValue}
        placeholder={canQuickFill ? String(fillAmount) : undefined}
        title={
          canQuickFill
            ? `คลิกหรือลากเพื่อลง ${formatMoney(fillAmount)} บาท`
            : undefined
        }
        onPointerEnter={handlePointerEnter}
        className={`w-11 rounded border px-0.5 py-1 text-center tabular-nums transition-colors duration-150 focus:outline-none focus:ring-2 ${
          isLeave
            ? 'border-amber-300 bg-amber-50 font-medium text-amber-800 hover:border-amber-400 focus:border-amber-500 focus:bg-white focus:ring-amber-200'
            : isFilled
              ? 'border-sky-200 bg-sky-50 text-ink hover:border-sky-300 focus:border-sky-500 focus:bg-white focus:ring-sky-200'
              : canQuickFill
                ? 'cursor-pointer select-none border-dashed border-slate-200/80 bg-white/60 text-muted placeholder:text-transparent hover:border-sky-400 hover:bg-sky-50/80 hover:placeholder:text-sky-600/60 focus:cursor-text focus:border-solid focus:border-sky-500 focus:bg-white focus:ring-sky-200 active:scale-95'
                : 'border-dashed border-slate-200/80 bg-white/60 text-muted focus:border-solid focus:border-sky-500 focus:bg-white focus:ring-sky-200'
        }`}
        onPointerDown={(e) => {
          if (disabled || !canQuickFill) return;
          if (e.pointerType === 'mouse' && e.button === 0) {
            if (
              document.activeElement instanceof HTMLElement &&
              document.activeElement !== e.currentTarget
            ) {
              document.activeElement.blur();
            }
            e.preventDefault();
            filledOnPointerDownRef.current = true;
            const clearFlag = () => {
              window.setTimeout(() => {
                filledOnPointerDownRef.current = false;
              }, 0);
            };
            window.addEventListener('pointerup', clearFlag, { once: true });
            window.addEventListener('pointercancel', clearFlag, { once: true });
            onStartDragFill(employee, day);
          }
        }}
        onMouseDown={(e) => {
          if (disabled || e.button !== 0) return;
          if (canQuickFill || filledOnPointerDownRef.current) {
            e.preventDefault();
          }
        }}
        onClick={(e) => {
          if (filledOnPointerDownRef.current) {
            filledOnPointerDownRef.current = false;
            return;
          }
          if (!disabled && canQuickFill) {
            e.preventDefault();
            e.currentTarget.blur();
            onQuickFill(employee, day);
          }
        }}
        onFocus={(e) => {
          setDraft(displayVal);
          setIsFocused(true);
          if (displayVal) {
            selectOnMouseUpRef.current = true;
            e.currentTarget.select();
          }
        }}
        onMouseUp={(e) => {
          if (selectOnMouseUpRef.current) {
            selectOnMouseUpRef.current = false;
            if (
              e.currentTarget.selectionStart === e.currentTarget.selectionEnd &&
              e.currentTarget.value
            ) {
              e.currentTarget.select();
            }
          }
        }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (draft.trim() === '' && canQuickFill) {
              skipBlurCommitRef.current = true;
              setIsFocused(false);
              onQuickFill(employee, day);
              e.currentTarget.blur();
            } else {
              e.currentTarget.blur();
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            skipBlurCommitRef.current = true;
            setDraft(displayVal);
            setIsFocused(false);
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          if (skipBlurCommitRef.current) {
            skipBlurCommitRef.current = false;
            setIsFocused(false);
            return;
          }
          const next = draft.trim();
          setIsFocused(false);
          if (next !== displayVal) {
            onCommitValue(employee, day, next);
          }
        }}
        aria-label={`${ariaLabelPrefix || employee.name} วันที่ ${day}`}
      />
    </td>
  );
});

export default WorkDayCell;
