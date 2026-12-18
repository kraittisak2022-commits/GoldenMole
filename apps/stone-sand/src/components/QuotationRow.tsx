import { Link } from 'react-router-dom';
import { ChevronRight, Store, Truck } from 'lucide-react';
import { formatDateShort, formatMoney } from '../lib/format';
import { quotationBadge } from '../lib/quotationLink';
import type { Quotation } from '../types';
import SourceBadge from './SourceBadge';
import Badge from './ui/Badge';

export default function QuotationRow({ quotation: q }: { quotation: Quotation }) {
  const badge = quotationBadge(q);
  const cancelled = q.status === 'cancelled';
  const Icon = q.fulfillment === 'delivery' ? Truck : Store;
  const activeOrders = (q.orders ?? []).filter((o) => !o.cancelled);

  return (
    <Link
      to={`/quotations/${q.id}`}
      className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-subtle active:bg-border/60"
    >
      <span
        className={[
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
          cancelled ? 'bg-subtle text-muted' : 'bg-primary-soft text-primary',
        ].join(' ')}
        aria-hidden
      >
        <Icon size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className={['truncate font-medium', cancelled ? 'text-muted line-through' : ''].join(' ')}>
            {q.customer.name}
          </p>
          <p className="shrink-0 font-semibold tabular-nums">{formatMoney(q.total)}</p>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-muted tabular-nums">
            {q.quotationNo} · {formatDateShort(q.quotationDate)}
            {q.validUntil ? ` · ยืนราคาถึง ${formatDateShort(q.validUntil)}` : ''}
          </span>
          <SourceBadge source={q.source} />
          <Badge tone={badge.tone}>{badge.label}</Badge>
          {activeOrders.map((o) => (
            <Badge key={o.id} tone="info">
              อ้างอิง {o.orderNo}
            </Badge>
          ))}
        </div>
      </div>
      <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
    </Link>
  );
}
