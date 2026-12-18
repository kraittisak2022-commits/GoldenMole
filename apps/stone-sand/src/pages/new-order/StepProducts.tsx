import { useState, type ReactNode } from 'react';
import { ChevronDown, Minus, Package, Plus, Truck } from 'lucide-react';
import { lineAmount, unitPriceFor } from '../../calc/pricing';
import { isBulkLoad, isTripLoad, loadQuantity, totalTrips, truckForLoads, type Load } from '../../calc/trips';
import { formatMoney, formatNumber } from '../../lib/format';
import { deriveLoadsFromItems } from '../../lib/quotationLink';
import { PRODUCT_CATEGORY_LABEL, type Fulfillment, type Product, type ProductCategory } from '../../types';
import StepTitle from './StepTitle';
import { quantitiesOf, totalQuantity } from './wizardState';

interface Props {
  products: Product[];
  loads: Record<string, Load>;
  /** Chosen on a later step; until then the delivery price is used. */
  fulfillment: Fulfillment | null;
  onChange: (loads: Record<string, Load>) => void;
}

type InputMode = 'trips' | 'bulk';

const PER_TRIP = [3, 5];
const BULK_PRESETS = [3, 5, 10, 20, 50];
/** The biggest truck carries 5 คิว, so a larger custom per-trip load could never be delivered in one trip. */
const MAX_PER_TRIP = 5;
const CATEGORIES: ProductCategory[] = ['sand', 'stone'];

function detectInitialMode(loads: Record<string, Load>): InputMode {
  const vals = Object.values(loads);
  return vals.some(isBulkLoad) && !vals.some(isTripLoad) ? 'bulk' : 'trips';
}

export default function StepProducts({ products, loads, fulfillment, onChange }: Props) {
  const active = products.filter((p) => p.active);
  const price = (p: Product) => unitPriceFor(p, fulfillment);
  const quantities = quantitiesOf(loads);
  const [mode, setMode] = useState<InputMode>(() => detectInitialMode(loads));
  const [open, setOpen] = useState<Set<ProductCategory>>(
    () => new Set(active.filter((p) => quantities[p.id] > 0).map((p) => p.category)),
  );

  const switchMode = (nextMode: InputMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    if (nextMode === 'bulk') {
      const converted: Record<string, Load> = {};
      for (const [id, l] of Object.entries(loads)) {
        const q = loadQuantity(l);
        if (q > 0) converted[id] = { perTrip: 0, trips: 0, quantity: q };
      }
      onChange(converted);
      if (open.size === 0) setOpen(new Set(CATEGORIES));
      return;
    }
    const items = Object.entries(loads)
      .map(([productId, l]) => ({ productId, quantity: loadQuantity(l) }))
      .filter((it) => it.quantity > 0);
    onChange(deriveLoadsFromItems(items, 5, false));
  };

  const setLoad = (id: string, load: Load | null) => {
    const next = { ...loads };
    if (load && (load.perTrip > 0 || (load.quantity ?? 0) > 0)) next[id] = load;
    else delete next[id];
    onChange(next);
  };

  const setPerTrip = (id: string, perTrip: number | null) => {
    const cur = loads[id];
    setLoad(id, perTrip ? { perTrip, trips: Math.max(1, cur?.trips ?? 0) } : null);
  };

  const setTrips = (id: string, trips: number) => {
    const cur = loads[id];
    if (!cur) return;
    setLoad(id, { perTrip: cur.perTrip, trips: Math.max(0, Math.floor(trips || 0)) });
  };

  const setBulkQuantity = (id: string, rawQty: number) => {
    const qty = Math.round(Math.max(0, rawQty || 0) * 10) / 10;
    setLoad(id, qty > 0 ? { perTrip: 0, trips: 0, quantity: qty } : null);
  };

  const toggle = (c: ProductCategory) => {
    const next = new Set(open);
    if (next.has(c)) next.delete(c);
    else next.add(c);
    setOpen(next);
  };

  const sum = active.reduce((s, p) => s + lineAmount(price(p), quantities[p.id] || 0), 0);
  const count = totalQuantity(quantities);
  const tripCount = totalTrips(Object.values(loads));
  const truck = truckForLoads(Object.values(loads));

  return (
    <div className="step-enter flex flex-col gap-5">
      <StepTitle
        title="เลือกสินค้า"
        subtitle={
          mode === 'bulk'
            ? 'ซื้อขายแบบเหมา · กรอกเฉพาะจำนวนคิวได้เลย ไม่ต้องระบุเที่ยวรถ'
            : 'เลือกหมวด ทราย หรือ หิน แล้วเลือกคิวต่อเที่ยวและจำนวนเที่ยว'
        }
      />

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="รูปแบบการระบุจำนวน">
        <ModeCard
          active={mode === 'trips'}
          onClick={() => switchMode('trips')}
          icon={<Truck size={20} aria-hidden />}
          title="ตามเที่ยวรถ"
          hint="ระบุคิวต่อเที่ยว × เที่ยว"
        />
        <ModeCard
          active={mode === 'bulk'}
          onClick={() => switchMode('bulk')}
          icon={<Package size={20} aria-hidden />}
          title="กรอกจำนวนคิว (เหมา)"
          hint="ไม่ต้องกรอกเที่ยวรถ"
        />
      </div>

      <div className="flex flex-col gap-3">
        {CATEGORIES.map((c) => {
          const list = active.filter((p) => p.category === c);
          if (!list.length) return null;
          const isOpen = open.has(c);
          const picked = list.filter((p) => quantities[p.id] > 0);
          const pickedQty = picked.reduce((s, p) => s + quantities[p.id], 0);
          const pickedSum = picked.reduce((s, p) => s + lineAmount(price(p), quantities[p.id]), 0);
          return (
            <section
              key={c}
              className={['overflow-hidden rounded border transition-colors', picked.length ? 'border-ink' : 'border-border'].join(' ')}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`cat-${c}`}
                onClick={() => toggle(c)}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle cursor-pointer sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{PRODUCT_CATEGORY_LABEL[c]}</span>
                  <span className="block text-sm text-muted">
                    {picked.length
                      ? `เลือก ${picked.length} รายการ · ${formatNumber(pickedQty)} คิว`
                      : list.map((p) => p.name).join(' · ')}
                  </span>
                </span>
                {picked.length ? <span className="shrink-0 font-semibold tabular-nums">{formatMoney(pickedSum)}</span> : null}
                <ChevronDown
                  size={22}
                  aria-hidden
                  className={['shrink-0 text-muted transition-transform duration-200', isOpen ? 'rotate-180' : ''].join(' ')}
                />
              </button>
              {isOpen ? (
                <div id={`cat-${c}`} className="divide-y divide-border border-t border-border">
                  {list.map((p) =>
                    mode === 'bulk' ? (
                      <BulkProductCard
                        key={p.id}
                        product={p}
                        fulfillment={fulfillment}
                        qty={quantities[p.id] || 0}
                        onQuantity={(n) => setBulkQuantity(p.id, n)}
                      />
                    ) : (
                      <ProductCard
                        key={p.id}
                        product={p}
                        fulfillment={fulfillment}
                        load={loads[p.id]}
                        qty={quantities[p.id] || 0}
                        onPerTrip={(n) => setPerTrip(p.id, n)}
                        onTrips={(n) => setTrips(p.id, n)}
                      />
                    ),
                  )}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
      {count > 0 ? (
        <div className="flex items-baseline justify-between px-1">
          <span className="text-muted">
            {tripCount > 0
              ? `รวม ${formatNumber(count)} คิว · ${tripCount} เที่ยว · รถ ${truck} คิว`
              : `รวม ${formatNumber(count)} คิว · ซื้อขายแบบเหมา (ไม่ระบุเที่ยวรถ)`}
          </span>
          <span className="text-lg font-semibold tabular-nums">{formatMoney(sum)} บาท</span>
        </div>
      ) : null}
    </div>
  );
}

function ModeCard({
  active,
  onClick,
  icon,
  title,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={[
        'flex min-h-16 items-center gap-2.5 rounded border-2 px-3 py-2.5 text-left transition-colors cursor-pointer',
        active ? 'border-primary bg-primary-soft/50 text-primary' : 'border-border bg-surface text-ink hover:bg-subtle',
      ].join(' ')}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-ink">{title}</span>
        <span className="block truncate text-xs text-muted">{hint}</span>
      </span>
    </button>
  );
}

function BulkProductCard({
  product: p,
  fulfillment,
  qty,
  onQuantity,
}: {
  product: Product;
  fulfillment: Fulfillment | null;
  qty: number;
  onQuantity: (qty: number) => void;
}) {
  const [text, setText] = useState(() => (qty > 0 ? String(qty) : ''));
  const displayValue = qty > 0 && Number(text) !== qty ? String(qty) : qty === 0 && Number(text) > 0 ? '' : text;

  const handleType = (val: string) => {
    setText(val);
    const n = Number(val);
    onQuantity(val.trim() !== '' && Number.isFinite(n) && n > 0 ? n : 0);
  };

  const stepBy = (delta: number) => {
    const next = Math.max(0, Math.round((qty + delta) * 10) / 10);
    setText(next > 0 ? String(next) : '');
    onQuantity(next);
  };

  const pickPreset = (preset: number) => {
    const next = qty === preset ? 0 : preset;
    setText(next > 0 ? String(next) : '');
    onQuantity(next);
  };

  return (
    <div className={['px-4 py-4 transition-colors sm:px-5', qty > 0 ? 'bg-primary-soft/40' : ''].join(' ')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-medium leading-snug sm:text-lg">{p.name}</p>
          <p className="text-sm text-muted">{priceLabel(p, fulfillment)}</p>
          <p className="mt-1 text-sm tabular-nums" aria-live="polite">
            {qty > 0 ? (
              <>
                รวม {formatNumber(qty)} {p.unit}
                <span className="font-semibold"> · {formatMoney(lineAmount(unitPriceFor(p, fulfillment), qty))}</span>
              </>
            ) : (
              <span className="text-muted">กรอกจำนวน{p.unit}ที่ต้องการ (แบบเหมา)</span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <p className="text-xs text-muted">จำนวน ({p.unit})</p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`ลดจำนวนคิว ${p.name}`}
              onClick={() => stepBy(-1)}
              disabled={qty <= 0}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-subtle text-ink transition-colors hover:bg-border disabled:opacity-30 cursor-pointer disabled:cursor-default"
            >
              <Minus size={20} aria-hidden />
            </button>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              aria-label={`จำนวนคิว ${p.name}`}
              value={displayValue}
              placeholder="0"
              onChange={(e) => handleType(e.target.value)}
              className="h-11 w-20 rounded border border-border bg-surface px-2 text-center text-xl font-semibold tabular-nums placeholder:text-muted/50"
            />
            <button
              type="button"
              aria-label={`เพิ่มจำนวนคิว ${p.name}`}
              onClick={() => stepBy(1)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-ink text-white transition-colors hover:bg-black cursor-pointer"
            >
              <Plus size={20} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {BULK_PRESETS.map((n) => {
          const active = qty === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => pickPreset(n)}
              className={[
                'min-h-9 rounded-full px-3 text-xs font-medium transition-colors cursor-pointer',
                active ? 'bg-ink text-white' : 'bg-subtle text-ink hover:bg-border',
              ].join(' ')}
            >
              {n} {p.unit}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ProductCard({
  product: p,
  fulfillment,
  load,
  qty,
  onPerTrip,
  onTrips,
}: {
  product: Product;
  fulfillment: Fulfillment | null;
  load: Load | undefined;
  qty: number;
  onPerTrip: (perTrip: number | null) => void;
  onTrips: (trips: number) => void;
}) {
  const [custom, setCustom] = useState(() => !!load && load.perTrip > 0 && !PER_TRIP.includes(load.perTrip));
  const [customText, setCustomText] = useState(() => (custom && load ? String(load.perTrip) : ''));
  const customValue = Number(customText);
  const customInvalid = customText.trim() !== '' && !(customValue > 0 && customValue <= MAX_PER_TRIP);

  const pickQuick = (n: number) => {
    setCustom(false);
    setCustomText('');
    onPerTrip(load?.perTrip === n && !custom ? null : n);
  };

  const toggleCustom = () => {
    if (custom) {
      setCustom(false);
      setCustomText('');
      if (load && !PER_TRIP.includes(load.perTrip)) onPerTrip(null);
      return;
    }
    setCustom(true);
    if (load) onPerTrip(null);
  };

  const typeCustom = (text: string) => {
    setCustomText(text);
    const n = Number(text);
    onPerTrip(text.trim() !== '' && n > 0 && n <= MAX_PER_TRIP ? n : null);
  };

  return (
    <div className={['px-4 py-4 transition-colors sm:px-5', qty > 0 ? 'bg-primary-soft/40' : ''].join(' ')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-base font-medium leading-snug sm:text-lg">{p.name}</p>
          <p className="text-sm text-muted">
            {priceLabel(p, fulfillment)}
          </p>
          <p className="mt-1 text-sm tabular-nums" aria-live="polite">
            {load && load.perTrip > 0 ? (
              <>
                รวม {formatNumber(qty)} คิว
                {qty > 0 ? <span className="font-semibold"> · {formatMoney(lineAmount(unitPriceFor(p, fulfillment), qty))}</span> : null}
              </>
            ) : (
              <span className="text-muted">เลือกคิวต่อเที่ยวก่อน</span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <p className="text-xs text-muted">จำนวนเที่ยว</p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={`ลดเที่ยว ${p.name}`}
              onClick={() => onTrips((load?.trips ?? 0) - 1)}
              disabled={!load || load.perTrip <= 0 || load.trips <= 0}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-subtle text-ink transition-colors hover:bg-border disabled:opacity-30 cursor-pointer disabled:cursor-default"
            >
              <Minus size={20} aria-hidden />
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              aria-label={`จำนวนเที่ยว ${p.name}`}
              value={load?.trips || ''}
              placeholder="0"
              disabled={!load || load.perTrip <= 0}
              onChange={(e) => onTrips(Number(e.target.value))}
              className="h-11 w-10 bg-transparent text-center text-xl font-semibold tabular-nums placeholder:text-muted/50 disabled:opacity-30"
            />
            <button
              type="button"
              aria-label={`เพิ่มเที่ยว ${p.name}`}
              onClick={() => onTrips((load?.trips ?? 0) + 1)}
              disabled={!load || load.perTrip <= 0}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-ink text-white transition-colors hover:bg-black disabled:opacity-30 cursor-pointer disabled:cursor-default"
            >
              <Plus size={20} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <p className="mt-4 text-sm text-muted">คิวต่อเที่ยว</p>
      <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label={`คิวต่อเที่ยว ${p.name}`}>
        {PER_TRIP.map((n) => (
          <PerTripChip key={n} active={!custom && load?.perTrip === n} onClick={() => pickQuick(n)}>
            {n} คิว
          </PerTripChip>
        ))}
        <PerTripChip active={custom} onClick={toggleCustom}>
          อื่นๆ
        </PerTripChip>
      </div>
      {custom ? (
        <div className="mt-2">
          <div className="flex items-center gap-2">
            <input
              type="number"
              inputMode="decimal"
              min={0.5}
              max={MAX_PER_TRIP}
              step={0.5}
              autoFocus
              aria-label={`ระบุคิวต่อเที่ยว ${p.name}`}
              aria-invalid={customInvalid}
              value={customText}
              placeholder="เช่น 2 หรือ 2.5"
              onChange={(e) => typeCustom(e.target.value)}
              className={[
                'h-11 w-full min-w-0 flex-1 rounded border bg-surface px-3 text-base tabular-nums',
                customInvalid ? 'border-destructive' : 'border-border',
              ].join(' ')}
            />
            <span className="shrink-0 text-sm text-muted">คิว / เที่ยว</span>
          </div>
          {customInvalid ? (
            <p className="mt-1 text-xs text-destructive">ใส่ได้ไม่เกิน {MAX_PER_TRIP} คิวต่อเที่ยว (รถใหญ่สุด 5 คิว)</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function priceLabel(p: Product, fulfillment: Fulfillment | null): string {
  const unit = `บาท / ${p.unit}`;
  if (fulfillment === 'pickup') return `มารับเอง ${formatNumber(p.pickupPricePerUnit)} ${unit}`;
  if (p.pickupPricePerUnit === p.pricePerUnit) return `${formatNumber(p.pricePerUnit)} ${unit}`;
  if (fulfillment === 'delivery') return `จัดส่ง ${formatNumber(p.pricePerUnit)} ${unit}`;
  return `จัดส่ง ${formatNumber(p.pricePerUnit)} · มารับเอง ${formatNumber(p.pickupPricePerUnit)} ${unit}`;
}

function PerTripChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={[
        'min-h-11 rounded-full text-sm transition-colors cursor-pointer',
        active ? 'bg-ink font-semibold text-white' : 'bg-subtle text-ink hover:bg-border',
      ].join(' ')}
    >
      {children}
    </button>
  );
}
