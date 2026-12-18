import { useCallback, useRef, useState, type ReactNode } from 'react';
import { CalendarClock, CalendarDays, ChevronDown, FileText, Mountain, Store } from 'lucide-react';
import CalendarPicker from '../../components/ui/CalendarPicker';
import Chip from '../../components/ui/Chip';
import { formatDateLongTh, formatDateShort, toIsoDate } from '../../lib/format';
import { defaultValidUntil } from '../../lib/quotationLink';
import { ORDER_SOURCE_LABEL, type OrderSource } from '../../types';
import StepTitle from '../new-order/StepTitle';

interface Props {
  /** Sources this account may create; one means it is fixed. */
  sources: OrderSource[];
  source: OrderSource | null;
  onSelect: (source: OrderSource) => void;
  /** '' means today. */
  orderDate: string;
  onDateChange: (date: string) => void;
  /** '' means no expiration date. */
  validUntil: string;
  onValidUntilChange: (date: string) => void;
  onOpenPicker: () => void;
}

const OPTIONS: { value: OrderSource; icon: ReactNode; hint: string; docNo: string }[] = [
  { value: 'shop', icon: <Store size={32} aria-hidden />, hint: 'เสนอราคาในนามร้านวัสดุก่อสร้าง', docNo: 'เลขที่ QT…' },
  { value: 'pit', icon: <Mountain size={32} aria-hidden />, hint: 'เสนอราคาจากท่าทรายโดยตรง', docNo: 'เลขที่ QT…' },
];

const VALID_DAYS = [7, 15, 30] as const;

export default function StepQuotationSource({
  sources,
  source,
  onSelect,
  orderDate,
  onDateChange,
  validUntil,
  onValidUntilChange,
  onOpenPicker,
}: Props) {
  const today = toIsoDate();
  const date = orderDate || today;
  const fixed = sources.length === 1 ? sources[0] : null;

  const [dateOpen, setDateOpen] = useState(false);
  const dateTrigger = useRef<HTMLButtonElement>(null);
  const closeDate = useCallback(() => {
    setDateOpen(false);
    dateTrigger.current?.focus();
  }, []);
  const pickDate = (iso: string) => {
    onDateChange(iso === today ? '' : iso);
    closeDate();
  };

  const [validOpen, setValidOpen] = useState(false);
  const validTrigger = useRef<HTMLButtonElement>(null);
  const closeValid = useCallback(() => {
    setValidOpen(false);
    validTrigger.current?.focus();
  }, []);
  const pickValid = (iso: string) => {
    onValidUntilChange(iso);
    closeValid();
  };

  return (
    <div className="step-enter flex flex-col gap-5">
      {fixed ? (
        <StepTitle
          title="วันที่ใบเสนอราคา"
          subtitle={`ใบเสนอราคา${ORDER_SOURCE_LABEL[fixed]} · เลือกวันที่ แล้วกด "ถัดไป"`}
        />
      ) : (
        <StepTitle
          title="ประเภทใบเสนอราคา"
          subtitle="เลือกวันที่ วันยืนราคา และประเภทใบเสนอราคา"
        />
      )}

      <button
        type="button"
        onClick={onOpenPicker}
        className="flex min-h-14 items-center gap-3 rounded border border-dashed border-primary/50 bg-primary-soft/40 px-4 py-3 text-left transition-colors hover:bg-primary-soft cursor-pointer"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <FileText size={18} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-primary">ดึงข้อมูลจากออเดอร์ / ใบเสนอราคาเดิม</span>
          <span className="block text-xs text-muted">ไม่ต้องกรอกสินค้าและที่อยู่ใหม่ สามารถแก้ไขยอดต่อได้</span>
        </span>
      </button>

      <section
        className="flex flex-col gap-3 rounded border border-border bg-surface p-4"
        aria-labelledby="quotation-date-label"
      >
        <div className="flex items-center gap-2">
          <CalendarDays size={18} className="text-primary" aria-hidden />
          <h3 id="quotation-date-label" className="font-semibold">
            วันที่ใบเสนอราคา
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={date === today} onClick={() => onDateChange('')}>
            วันนี้
          </Chip>
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <button
              ref={dateTrigger}
              type="button"
              onClick={() => setDateOpen((o) => !o)}
              aria-label={`${formatDateLongTh(date)} · เลือกวันที่ใบเสนอราคา`}
              aria-haspopup="dialog"
              aria-expanded={dateOpen}
              className={[
                'flex min-h-12 w-full items-center gap-2 rounded border px-4 text-base font-medium transition-colors cursor-pointer sm:min-w-56',
                dateOpen ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface hover:bg-subtle',
              ].join(' ')}
            >
              <CalendarDays size={18} className={dateOpen ? '' : 'text-muted'} aria-hidden />
              <span className="truncate tabular-nums">{formatDateShort(date)}</span>
              <ChevronDown size={16} className="ml-auto shrink-0 text-muted" aria-hidden />
            </button>
            {dateOpen ? <CalendarPicker value={date} today={today} onSelect={pickDate} onClose={closeDate} /> : null}
          </div>
        </div>
        <p className={['text-sm', date === today ? 'text-muted' : 'font-medium text-warning'].join(' ')}>
          {date === today ? 'ลงวันที่วันนี้' : date < today ? 'ลงวันที่ย้อนหลัง' : 'ลงวันที่ล่วงหน้า'} ·{' '}
          {formatDateLongTh(date)}
        </p>
      </section>

      <section
        className="flex flex-col gap-3 rounded border border-border bg-surface p-4"
        aria-labelledby="quotation-valid-label"
      >
        <div className="flex items-center gap-2">
          <CalendarClock size={18} className="text-primary" aria-hidden />
          <h3 id="quotation-valid-label" className="font-semibold">
            ยืนราคาถึงวันที่
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {VALID_DAYS.map((days) => {
            const target = defaultValidUntil(date, days);
            return (
              <Chip key={days} active={validUntil === target} onClick={() => onValidUntilChange(target)}>
                {days} วัน
              </Chip>
            );
          })}
          <Chip active={!validUntil} onClick={() => onValidUntilChange('')}>
            ไม่กำหนด
          </Chip>
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <button
              ref={validTrigger}
              type="button"
              onClick={() => setValidOpen((o) => !o)}
              aria-label={validUntil ? `${formatDateLongTh(validUntil)} · เลือกวันยืนราคา` : 'เลือกวันยืนราคา'}
              aria-haspopup="dialog"
              aria-expanded={validOpen}
              className={[
                'flex min-h-12 w-full items-center gap-2 rounded border px-4 text-base font-medium transition-colors cursor-pointer sm:min-w-56',
                validOpen ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface hover:bg-subtle',
              ].join(' ')}
            >
              <CalendarDays size={18} className={validOpen ? '' : 'text-muted'} aria-hidden />
              <span className="truncate tabular-nums">{validUntil ? formatDateShort(validUntil) : 'เลือกวันที่'}</span>
              <ChevronDown size={16} className="ml-auto shrink-0 text-muted" aria-hidden />
            </button>
            {validOpen ? (
              <CalendarPicker
                value={validUntil || defaultValidUntil(date, 30)}
                today={today}
                onSelect={pickValid}
                onClose={closeValid}
              />
            ) : null}
          </div>
        </div>
        <p className="text-sm text-muted">
          {validUntil ? `ยืนราคาถึง ${formatDateLongTh(validUntil)}` : 'ไม่กำหนดวันหมดอายุ'}
        </p>
      </section>

      {fixed ? null : (
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="ประเภทใบเสนอราคา">
          {OPTIONS.filter((o) => sources.includes(o.value)).map((o) => {
            const active = source === o.value;
            return (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelect(o.value)}
                className={[
                  'flex min-h-32 items-center gap-4 rounded border-2 p-5 text-left transition-colors cursor-pointer sm:flex-col sm:justify-center sm:text-center',
                  active ? 'border-primary bg-primary-soft/50' : 'border-border bg-surface hover:bg-subtle',
                ].join(' ')}
              >
                <span
                  className={[
                    'flex h-14 w-14 shrink-0 items-center justify-center rounded-full',
                    active ? 'bg-primary text-primary-foreground' : 'bg-subtle text-primary',
                  ].join(' ')}
                >
                  {o.icon}
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="text-lg font-semibold text-ink">ใบเสนอราคา{ORDER_SOURCE_LABEL[o.value]}</span>
                  <span className="text-sm text-muted">{o.hint}</span>
                  <span className="text-xs tabular-nums text-muted">{o.docNo}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
