import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, FileText, Plus } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import OrderRow from '../components/OrderRow';
import SourceBadge from '../components/SourceBadge';
import SourceToggle from '../components/SourceToggle';
import CalendarPicker from '../components/ui/CalendarPicker';
import Card from '../components/ui/Card';
import Skeleton from '../components/ui/Skeleton';
import { Empty, ErrorBox, Loading } from '../components/ui/States';
import { listOrders, listUnclearedOrders } from '../data/orders';
import { useAsync } from '../hooks/useAsync';
import { TH_MONTHS, formatDateLongTh, formatMoney, formatNumber, monthRange, shiftIsoDate, toIsoDate } from '../lib/format';
import { periodStats, type PeriodStats } from '../lib/stats';
import { ORDER_SOURCES, type Order, type OrderSource } from '../types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const today = toIsoDate();
  const param = params.get('d') ?? '';
  const date = ISO_DATE.test(param) ? param : today;
  const isToday = date === today;
  const { from, to } = monthRange(date);

  const { lockedSource } = useAuth();
  const sourceParam = params.get('source');
  const source = lockedSource ? null : (ORDER_SOURCES.find((s) => s === sourceParam) ?? null);
  const ofSource = useCallback((orders: Order[]) => (source ? orders.filter((o) => o.source === source) : orders), [source]);
  const withSource = (path: string) => (source ? `${path}${path.includes('?') ? '&' : '?'}source=${source}` : path);

  const setParam = (key: string, value: string | null) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value);
    else p.delete(key);
    setParams(p, { replace: true });
  };
  const setDate = (next: string) => setParam('d', next && next !== today ? next : null);

  const month = useAsync(() => listOrders({ from, to, limit: 3000 }), [from, to], 'orders-month');
  const open = useAsync(() => listUnclearedOrders(), [], 'orders-uncleared');
  const waiting = useAsync(() => listOrders({ deliveryStatuses: ['waiting', 'dispatched'], limit: 200 }), [], 'orders-waiting');

  const sourceCounts = useMemo(() => {
    const day = (month.data ?? []).filter((o) => o.orderDate === date);
    const c = { all: day.length } as Record<OrderSource | 'all', number>;
    for (const s of ORDER_SOURCES) c[s] = day.filter((o) => o.source === s).length;
    return c;
  }, [month.data, date]);
  const monthOrders = useMemo(() => ofSource(month.data ?? []), [ofSource, month.data]);
  const dayOrders = useMemo(() => monthOrders.filter((o) => o.orderDate === date), [monthOrders, date]);
  const dayCounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const o of monthOrders) if (!o.cancelled) out[o.orderDate] = (out[o.orderDate] ?? 0) + 1;
    return out;
  }, [monthOrders]);
  const day = useMemo(() => periodStats(dayOrders), [dayOrders]);
  const monthStats = useMemo(() => periodStats(monthOrders), [monthOrders]);

  const openOrders = useMemo(() => ofSource(open.data ?? []), [ofSource, open.data]);
  const waitingAll = useMemo(() => ofSource(waiting.data ?? []), [ofSource, waiting.data]);
  const unpaidTotal = openOrders.filter((o) => o.paymentStatus === 'unpaid').reduce((s, o) => s + o.total, 0);
  const creditTotal = openOrders.filter((o) => o.paymentStatus === 'credit').reduce((s, o) => s + o.total, 0);

  const error = month.error || open.error || waiting.error;
  const monthPending = month.loading && !month.data;
  const openPending = open.loading && !open.data;
  const waitingPending = waiting.loading && !waiting.data;
  const [y, m] = date.split('-').map(Number);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">หน้าแรก</h1>
      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:justify-end">
        <Link
          to="/new?pickQuotation=1"
          className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded border border-border bg-surface px-4 text-sm font-medium text-ink hover:bg-subtle md:min-h-12"
        >
          <FileText size={18} aria-hidden /> เปิดออเดอร์จากใบเสนอราคา
        </Link>
        <Link
          to="/quotations/new"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded border border-primary/40 bg-primary-soft/50 px-4 text-sm font-medium text-primary hover:bg-primary-soft md:px-5 md:text-base"
        >
          <Plus size={20} aria-hidden /> สร้างใบเสนอราคา
        </Link>
        <Link
          to="/new"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover md:px-5 md:text-base"
        >
          <Plus size={20} aria-hidden /> สร้างออเดอร์
        </Link>
      </div>

      <DateBar date={date} today={today} counts={dayCounts} onChange={setDate} />

      {lockedSource ? null : (
        <SourceToggle className="-mt-3" value={source} onChange={(s) => setParam('source', s)} counts={sourceCounts} />
      )}

      {error ? <ErrorBox message={error} /> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="ออเดอร์" value={formatNumber(day.orderCount)} hint={`${formatMoney(day.net)} บาท`} pending={monthPending} />
        <Kpi label="สินค้า" value={`${formatNumber(day.quantity)} คิว`} hint={`${formatNumber(day.trips)} เที่ยว`} pending={monthPending} />
        <Kpi label="รับเงินแล้ว" value={formatMoney(day.paid)} hint="บาท" pending={monthPending} />
        <Kpi
          label="ค้างรับ"
          value={formatMoney(day.outstanding)}
          hint="ยังไม่จ่าย + เครดิต"
          warn={day.outstanding > 0}
          pending={monthPending}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section>
          <SectionTitle>
            ออเดอร์{isToday ? 'วันนี้' : 'วันที่เลือก'} {dayOrders.length ? `(${dayOrders.length})` : ''}
          </SectionTitle>
          {month.loading && !month.data ? (
            <Loading />
          ) : (
            <Card className="overflow-hidden">
              {dayOrders.length ? (
                <ul className="divide-y divide-border">
                  {dayOrders.map((o) => (
                    <li key={o.id}>
                      <OrderRow order={o} />
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty title={isToday ? 'ยังไม่มีออเดอร์วันนี้' : 'ไม่มีออเดอร์ในวันที่เลือก'} />
              )}
            </Card>
          )}
        </section>

        <section>
          <SectionTitle>สรุปวัน</SectionTitle>
          {monthPending ? <Loading rows={2} /> : <SummaryCard stats={day} bySource={!source} />}
        </section>
      </div>

      <section>
        <SectionTitle
          action={
            <Link to={withSource('/orders?f=waiting&r=all')} className="text-sm text-primary">
              ดูทั้งหมด
            </Link>
          }
        >
          งานค้าง (ทุกวัน)
        </SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Kpi
            to={withSource('/orders?f=waiting&r=all')}
            label="กำลังจัดส่ง"
            value={`${formatNumber(waitingAll.length)} ออเดอร์`}
            warn={waitingAll.length > 0}
            pending={waitingPending}
          />
          <Kpi
            to={withSource('/orders?f=unpaid&r=all')}
            label="ยังไม่จ่าย"
            value={formatMoney(unpaidTotal)}
            warn={unpaidTotal > 0}
            pending={openPending}
          />
          <Kpi to={source ? `/statements?view=${source}` : '/statements'} label="ค้างเครดิต" value={formatMoney(creditTotal)} pending={openPending} />
        </div>
        {waitingAll.length ? (
          <Card className="mt-3 overflow-hidden">
            <ul className="divide-y divide-border">
              {waitingAll.slice(0, 6).map((o) => (
                <li key={o.id}>
                  <OrderRow order={o} />
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </section>

      <section>
        <SectionTitle>
          สรุปเดือน{TH_MONTHS[m - 1]} {y + 543}
        </SectionTitle>
        {monthPending ? <Loading rows={2} /> : <SummaryCard stats={monthStats} bySource={!source} />}
      </section>
    </div>
  );
}

interface DateBarProps {
  date: string;
  today: string;
  counts: Record<string, number>;
  onChange: (d: string) => void;
}

function DateBar({ date, today, counts, onChange }: DateBarProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const isToday = date === today;
  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus();
  }, []);
  const pick = (iso: string) => {
    onChange(iso === today ? '' : iso);
    close();
  };
  const [weekday, ...rest] = formatDateLongTh(date).split(' ');
  const dayMonthYear = rest.join(' ');
  const step = 'inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-subtle text-ink hover:bg-border cursor-pointer';

  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="วันก่อนหน้า" onClick={() => onChange(shiftIsoDate(date, -1))} className={step}>
        <ChevronLeft size={22} aria-hidden />
      </button>
      <div className="relative min-w-0 flex-1">
        <button
          ref={trigger}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={`${formatDateLongTh(date)} · เลือกวันที่`}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={[
            'flex min-h-12 w-full items-center justify-center gap-2 rounded-full border px-3 text-base font-medium transition-colors cursor-pointer sm:px-4',
            open ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:bg-subtle',
          ].join(' ')}
        >
          <CalendarDays size={18} className={['hidden shrink-0 min-[400px]:block', open ? '' : 'text-muted'].join(' ')} aria-hidden />
          <span className="truncate">
            <span className="hidden sm:inline">{weekday} </span>
            {dayMonthYear}
          </span>
        </button>
        {open ? <CalendarPicker value={date} today={today} counts={counts} onSelect={pick} onClose={close} /> : null}
      </div>
      <button type="button" aria-label="วันถัดไป" onClick={() => onChange(shiftIsoDate(date, 1))} className={step}>
        <ChevronRight size={22} aria-hidden />
      </button>
      {isToday ? null : (
        <button
          type="button"
          onClick={() => onChange('')}
          className="min-h-12 shrink-0 rounded-full bg-ink px-4 text-sm font-medium text-white cursor-pointer"
        >
          วันนี้
        </button>
      )}
    </div>
  );
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h2 className="text-sm font-semibold text-muted">{children}</h2>
      {action}
    </div>
  );
}

function SummaryCard({ stats, bySource }: { stats: PeriodStats; bySource: boolean }) {
  const { lockedSource } = useAuth();
  return (
    <Card className="p-4">
      <dl className="flex flex-col gap-2 text-sm">
        <Row label="จำนวนออเดอร์" value={formatNumber(stats.orderCount)} />
        <Row label="ค่าสินค้า" value={formatMoney(stats.productSales)} />
        <Row label="ค่าจัดส่ง" value={formatMoney(stats.deliveryFees)} />
        {stats.discounts ? <Row label="ส่วนลด" value={`-${formatMoney(stats.discounts)}`} /> : null}
        <div className="flex items-baseline justify-between border-t border-border pt-2">
          <dt className="font-semibold">ยอดขายสุทธิ</dt>
          <dd className="text-lg font-semibold tabular-nums">{formatMoney(stats.net)}</dd>
        </div>
        <Row label="รับเงินแล้ว" value={formatMoney(stats.paid)} />
        <Row label="ค้างรับ" value={formatMoney(stats.outstanding)} />
        <Row label="ค่าจ้างคนขับ" value={formatMoney(stats.driverWages)} />
      </dl>
      {lockedSource || !bySource ? null : (
        <div className="mt-4 border-t border-border pt-3">
          <p className="mb-2 text-xs font-semibold text-muted">แยกตามประเภทออเดอร์</p>
          <ul className="grid grid-cols-2 gap-2">
            {ORDER_SOURCES.map((s) => {
              const row = stats.bySource[s];
              return (
                <li key={s} className="min-w-0 rounded border border-border px-3 py-2">
                  <SourceBadge source={s} />
                  <p className="mt-1.5 truncate text-base font-semibold tabular-nums">{formatMoney(row.net)}</p>
                  <p className="truncate text-xs text-muted tabular-nums">
                    {formatNumber(row.orderCount)} ออเดอร์ · {formatNumber(row.quantity)} คิว
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {stats.quantityByProduct.length ? (
        <div className="mt-4 border-t border-border pt-3">
          <p className="mb-2 text-xs font-semibold text-muted">ขายตามสินค้า</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {stats.quantityByProduct.map((p) => (
              <li key={p.name} className="flex justify-between gap-3">
                <span className="truncate">{p.name}</span>
                <span className="shrink-0 tabular-nums text-muted">
                  {formatNumber(p.quantity)} {p.unit} · {formatMoney(p.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

function Kpi({
  label,
  value,
  hint,
  warn,
  to,
  pending,
}: {
  label: string;
  value: string;
  hint?: string;
  warn?: boolean;
  to?: string;
  /** Data not loaded yet: show a placeholder instead of a misleading 0. */
  pending?: boolean;
}) {
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      {pending ? (
        <>
          <Skeleton className="mt-2 h-6 w-24" />
          {hint !== undefined ? <Skeleton className="mt-2 h-3 w-16" /> : null}
        </>
      ) : (
        <>
          <p className={['mt-1 truncate text-xl font-semibold tabular-nums', warn ? 'text-warning' : 'text-ink'].join(' ')}>{value}</p>
          {hint ? <p className="truncate text-xs text-muted">{hint}</p> : null}
        </>
      )}
    </>
  );
  const cls = 'min-w-0 rounded border border-border bg-surface p-4';
  return to ? (
    <Link to={to} className={`${cls} transition duration-150 hover:border-ink/30 active:scale-[0.98]`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
