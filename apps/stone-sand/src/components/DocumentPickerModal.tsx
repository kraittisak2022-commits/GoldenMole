import { useEffect, useMemo, useState } from 'react';
import { Search, Store, Truck } from 'lucide-react';
import { listOrders } from '../data/orders';
import { listQuotations } from '../data/quotations';
import { formatDateShort, formatMoney, formatNumber } from '../lib/format';
import { deliveryBadge, matchesSearch as matchesOrderSearch, paymentBadge } from '../lib/orderStatus';
import { matchesQuotationSearch, quotationBadge } from '../lib/quotationLink';
import type { Order, OrderItem, OrderSource, Quotation } from '../types';
import SourceBadge from './SourceBadge';
import Badge from './ui/Badge';
import Input from './ui/Input';
import Modal from './ui/Modal';
import { Empty, ErrorBox, Loading } from './ui/States';

export interface DocumentPickerModalProps {
  open: boolean;
  onClose: () => void;
  mode?: 'both' | 'quotation-only' | 'order-only';
  initialTab?: 'quotation' | 'order';
  sourceFilter?: OrderSource | null;
  customerIdFilter?: string | null;
  title?: string;
  onPickQuotation?: (q: Quotation) => void;
  onPickOrder?: (o: Order) => void;
}

type TabKey = 'quotation' | 'order';

function resolveTab(mode: NonNullable<DocumentPickerModalProps['mode']>, initialTab?: TabKey): TabKey {
  if (mode === 'quotation-only') return 'quotation';
  if (mode === 'order-only') return 'order';
  return initialTab ?? 'quotation';
}

function summarizeItems(items: OrderItem[]): string {
  if (!items.length) return 'ไม่มีรายการสินค้า';
  return items.map((it) => `${it.name} ${formatNumber(it.quantity)} ${it.unit}`).join(', ');
}

function matchesOrderOrItems(o: Order, query: string): boolean {
  if (matchesOrderSearch(o, query)) return true;
  const q = query.trim().toLowerCase();
  return !!q && o.items.some((it) => it.name.toLowerCase().includes(q));
}

export default function DocumentPickerModal({
  open,
  onClose,
  mode = 'both',
  initialTab,
  sourceFilter = null,
  customerIdFilter = null,
  title,
  onPickQuotation,
  onPickOrder,
}: DocumentPickerModalProps) {
  const [tab, setTab] = useState<TabKey>(() => resolveTab(mode, initialTab));
  const [query, setQuery] = useState('');
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(resolveTab(mode, initialTab));
    setQuery('');
  }, [open, mode, initialTab]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    const opts = {
      source: sourceFilter ?? undefined,
      customerId: customerIdFilter ?? undefined,
      limit: 200,
    };
    const loadQuotes = mode !== 'order-only' ? listQuotations(opts) : Promise.resolve<Quotation[]>([]);
    const loadOrds = mode !== 'quotation-only' ? listOrders(opts) : Promise.resolve<Order[]>([]);

    Promise.all([loadQuotes, loadOrds])
      .then(([qs, os]) => {
        if (!active) return;
        setQuotations(qs);
        setOrders(os);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'โหลดรายการเอกสารไม่สำเร็จ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, mode, sourceFilter, customerIdFilter]);

  const filteredQuotations = useMemo(
    () =>
      quotations.filter((q) => {
        if (q.status === 'cancelled') return false;
        if (sourceFilter && q.source !== sourceFilter) return false;
        if (customerIdFilter && q.customerId !== customerIdFilter) return false;
        return matchesQuotationSearch(q, query);
      }),
    [quotations, sourceFilter, customerIdFilter, query],
  );

  const filteredOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (o.cancelled) return false;
        if (sourceFilter && o.source !== sourceFilter) return false;
        if (customerIdFilter && o.customerId !== customerIdFilter) return false;
        return matchesOrderOrItems(o, query);
      }),
    [orders, sourceFilter, customerIdFilter, query],
  );

  const modalTitle =
    title ??
    (mode === 'quotation-only' ? 'เลือกใบเสนอราคา' : mode === 'order-only' ? 'เลือกออเดอร์' : 'เลือกเอกสารอ้างอิง');

  return (
    <Modal open={open} wide title={modalTitle} onClose={onClose}>
      <div className="flex flex-col gap-3">
        {mode === 'both' ? (
          <div className="flex rounded border border-border bg-subtle p-0.5" role="tablist" aria-label="ประเภทเอกสาร">
            {(
              [
                { key: 'quotation', label: 'ใบเสนอราคา' },
                { key: 'order', label: 'ออเดอร์' },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={[
                  'min-h-10 flex-1 rounded px-3 text-sm font-medium transition-colors cursor-pointer',
                  tab === t.key ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink',
                ].join(' ')}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : null}

        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <Input
            aria-label="ค้นหาเอกสาร"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาเลขที่, ชื่อลูกค้า, เบอร์โทร หรือสินค้า…"
            className="pl-10"
          />
        </div>

        {loading ? (
          <Loading rows={4} />
        ) : error ? (
          <ErrorBox message={error} />
        ) : tab === 'quotation' ? (
          filteredQuotations.length === 0 ? (
            <Empty title="ไม่พบใบเสนอราคา" />
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded border border-border">
              {filteredQuotations.map((q) => {
                const badge = quotationBadge(q);
                const Icon = q.fulfillment === 'delivery' ? Truck : Store;
                return (
                  <li key={q.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onPickQuotation?.(q);
                        onClose();
                      }}
                      className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle cursor-pointer"
                    >
                      <span
                        className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                        aria-hidden
                      >
                        <Icon size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate font-medium text-ink">{q.customer.name}</p>
                          <p className="shrink-0 font-semibold tabular-nums text-ink">{formatMoney(q.total)} บาท</p>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted">{summarizeItems(q.items)}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-muted tabular-nums">
                            {q.quotationNo} · {formatDateShort(q.quotationDate)}
                          </span>
                          <SourceBadge source={q.source} />
                          <Badge tone="neutral">{q.fulfillment === 'delivery' ? 'จัดส่ง' : 'มารับเอง'}</Badge>
                          <Badge tone={badge.tone}>{badge.label}</Badge>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : filteredOrders.length === 0 ? (
          <Empty title="ไม่พบออเดอร์" />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded border border-border">
            {filteredOrders.map((o) => {
              const pay = paymentBadge(o);
              const del = deliveryBadge(o);
              const Icon = o.fulfillment === 'delivery' ? Truck : Store;
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onPickOrder?.(o);
                      onClose();
                    }}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle cursor-pointer"
                  >
                    <span
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                      aria-hidden
                    >
                      <Icon size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate font-medium text-ink">{o.customer.name}</p>
                        <p className="shrink-0 font-semibold tabular-nums text-ink">{formatMoney(o.total)} บาท</p>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted">{summarizeItems(o.items)}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted tabular-nums">
                          {o.orderNo} · {formatDateShort(o.orderDate)}
                        </span>
                        <SourceBadge source={o.source} />
                        <Badge tone="neutral">{o.fulfillment === 'delivery' ? 'จัดส่ง' : 'มารับเอง'}</Badge>
                        <Badge tone={pay.tone}>{pay.label}</Badge>
                        <Badge tone={del.tone}>{del.label}</Badge>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
