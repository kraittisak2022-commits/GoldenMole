import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import QuotationRow from '../../components/QuotationRow';
import SourceToggle from '../../components/SourceToggle';
import Card from '../../components/ui/Card';
import Chip from '../../components/ui/Chip';
import Input from '../../components/ui/Input';
import PageHeader from '../../components/ui/PageHeader';
import Select from '../../components/ui/Select';
import { Empty, ErrorBox, Loading } from '../../components/ui/States';
import { listQuotations } from '../../data/quotations';
import { useAsync } from '../../hooks/useAsync';
import { DATE_RANGES, DATE_RANGE_LABEL, parseDateRange, rangeFrom } from '../../lib/dateRange';
import { formatMoney } from '../../lib/format';
import {
  QUOTATION_FILTERS,
  matchesQuotationFilter,
  matchesQuotationSearch,
  type QuotationFilter,
} from '../../lib/quotationLink';
import { ORDER_SOURCES, type OrderSource } from '../../types';

export default function QuotationsPage() {
  const [params, setParams] = useSearchParams();
  const { lockedSource } = useAuth();
  const rawFilter = params.get('f');
  const filter: QuotationFilter = QUOTATION_FILTERS.some((x) => x.id === rawFilter)
    ? (rawFilter as QuotationFilter)
    : 'all';
  const range = parseDateRange(params.get('r'));
  const sourceParam = params.get('source');
  const source = lockedSource ? null : (ORDER_SOURCES.find((s) => s === sourceParam) ?? null);
  const [query, setQuery] = useState('');

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const { data, error, loading } = useAsync(
    () => listQuotations({ from: rangeFrom(range), limit: 1000 }),
    [range],
    'quotations-range',
  );
  const quotations = data ?? [];

  const sourceCounts = useMemo(() => {
    const c = { all: quotations.length } as Record<OrderSource | 'all', number>;
    for (const s of ORDER_SOURCES) c[s] = quotations.filter((q) => q.source === s).length;
    return c;
  }, [quotations]);

  const searched = useMemo(
    () => quotations.filter((q) => (!source || q.source === source) && matchesQuotationSearch(q, query)),
    [quotations, source, query],
  );

  const counts = useMemo(() => {
    const c = {} as Record<QuotationFilter, number>;
    for (const f of QUOTATION_FILTERS) c[f.id] = searched.filter((q) => matchesQuotationFilter(q, f.id)).length;
    return c;
  }, [searched]);

  const visible = useMemo(() => searched.filter((q) => matchesQuotationFilter(q, filter)), [searched, filter]);
  const visibleTotal = visible.reduce((s, q) => s + (q.status === 'cancelled' ? 0 : q.total), 0);

  return (
    <div>
      <PageHeader
        title="ใบเสนอราคา"
        subtitle="สร้างใบเสนอราคา ตรวจสอบวันยืนราคา และเปิดออเดอร์"
        actions={
          <Link
            to="/quotations/new"
            className="inline-flex min-h-11 items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            <Plus size={18} aria-hidden /> สร้างใบเสนอราคา
          </Link>
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <Input
            aria-label="ค้นหาใบเสนอราคา"
            placeholder="ค้นหาชื่อ ชื่อเรียก เบอร์โทร สินค้า หรือเลขที่ QT"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select aria-label="ช่วงวันที่" value={range} onChange={(e) => setParam('r', e.target.value)} className="sm:w-44">
          {DATE_RANGES.map((r) => (
            <option key={r} value={r}>
              {DATE_RANGE_LABEL[r]}
            </option>
          ))}
        </Select>
      </div>

      {lockedSource ? null : (
        <SourceToggle className="mb-3" value={source} onChange={(s) => setParam('source', s)} counts={sourceCounts} />
      )}

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {QUOTATION_FILTERS.map((f) => (
          <Chip key={f.id} active={filter === f.id} onClick={() => setParam('f', f.id)} count={counts[f.id]}>
            {f.label}
          </Chip>
        ))}
      </div>

      {error ? <ErrorBox message={error} /> : null}
      {loading && !data ? (
        <Loading />
      ) : (
        <Card className="overflow-hidden">
          {visible.length ? (
            <>
              <div className="flex items-center justify-between border-b border-border bg-subtle/60 px-4 py-2 text-xs text-muted">
                <span>{visible.length} รายการ</span>
                <span className="tabular-nums">รวม {formatMoney(visibleTotal)}</span>
              </div>
              <ul className="divide-y divide-border">
                {visible.map((q) => (
                  <li key={q.id}>
                    <QuotationRow quotation={q} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty
              title={query ? 'ไม่พบใบเสนอราคาที่ค้นหา' : 'ยังไม่มีใบเสนอราคาในช่วงนี้'}
              action={
                <Link to="/quotations/new" className="text-sm font-medium text-primary underline">
                  สร้างใบเสนอราคาใหม่
                </Link>
              }
            />
          )}
        </Card>
      )}
    </div>
  );
}
