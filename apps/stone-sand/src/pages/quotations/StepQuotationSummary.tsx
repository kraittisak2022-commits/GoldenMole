import type { ReactNode } from 'react';
import { Banknote, CalendarClock, Landmark, MessageSquare, Wallet } from 'lucide-react';
import { lineDiscount } from '../../calc/pricing';
import { isBulkLoad, isTripLoad } from '../../calc/trips';
import Field from '../../components/ui/Field';
import NumberInput from '../../components/ui/NumberInput';
import Textarea from '../../components/ui/Textarea';
import { draftTotals } from '../../data/orders';
import { deliveryFeeFormula, formatMoney, formatNumber } from '../../lib/format';
import { ORDER_SOURCE_LABEL, PAYMENT_METHOD_LABEL, type OrderItem, type PaymentMethod } from '../../types';
import StepTitle from '../new-order/StepTitle';
import type { QuotationWizardState } from './quotationWizardState';

interface Props {
  state: QuotationWizardState;
  patch: (p: Partial<QuotationWizardState>) => void;
  items: OrderItem[];
}

const METHODS: { id: PaymentMethod | null; label: string; icon: ReactNode; hint: string }[] = [
  { id: null, label: 'ตามตกลง', icon: <MessageSquare size={22} aria-hidden />, hint: 'ระบุตอนเปิดออเดอร์' },
  { id: 'cash', label: PAYMENT_METHOD_LABEL.cash, icon: <Banknote size={22} aria-hidden />, hint: 'ชำระเงินสด' },
  { id: 'transfer', label: PAYMENT_METHOD_LABEL.transfer, icon: <Landmark size={22} aria-hidden />, hint: 'โอน / พร้อมเพย์' },
  { id: 'cod', label: PAYMENT_METHOD_LABEL.cod, icon: <Wallet size={22} aria-hidden />, hint: 'เก็บเงินตอนส่งของ' },
  { id: 'credit', label: PAYMENT_METHOD_LABEL.credit, icon: <CalendarClock size={22} aria-hidden />, hint: 'รวมบิลเคลียร์สิ้นเดือน' },
];

export default function StepQuotationSummary({ state: s, patch, items }: Props) {
  const totals = draftTotals({ ...s, fulfillment: s.fulfillment ?? 'pickup', items });
  const delivery = s.fulfillment === 'delivery';

  const chooseMethod = (m: PaymentMethod | null) => patch({ paymentMethod: m, paidNow: false });

  return (
    <div className="step-enter flex flex-col gap-5">
      <StepTitle
        title="สรุปยอดและเงื่อนไข"
        subtitle={s.source ? `ใบเสนอราคา${ORDER_SOURCE_LABEL[s.source]}` : undefined}
      />

      <section className="rounded border border-border bg-surface">
        <ul className="divide-y divide-border">
          {items.map((it, idx) => {
            const load = it.productId ? s.loads[it.productId] : undefined;
            const off = lineDiscount(it.unitPrice, it.quantity, it.discountPerUnit);
            const isCatalogLoad = !!it.productId && !!load;
            return (
              <li key={`${it.productId ?? 'extra'}-${it.name}-${idx}`} className="flex flex-col gap-2 px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{it.name}</p>
                    {load && isTripLoad(load) ? (
                      <p className="text-muted">
                        {formatNumber(load.perTrip)} {it.unit} × {load.trips} เที่ยว = {formatNumber(it.quantity)} {it.unit}
                      </p>
                    ) : isBulkLoad(load) ? (
                      <p className="text-muted">ซื้อขายแบบเหมา (ไม่ระบุเที่ยวรถ)</p>
                    ) : null}
                    <p className="text-muted">
                      {formatNumber(it.quantity)} {it.unit} × {formatNumber(it.unitPrice)} บาท
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={['tabular-nums', off ? 'text-muted line-through' : ''].join(' ')}>
                      {formatMoney(it.amount)}
                    </p>
                    {off ? <p className="font-medium tabular-nums">{formatMoney(it.amount - off)}</p> : null}
                  </div>
                </div>
                {isCatalogLoad ? (
                  <label className="flex items-center gap-2">
                    <span className="shrink-0 text-muted">ลดคิวละ</span>
                    <span className="w-28">
                      <NumberInput
                        aria-label={`ส่วนลดต่อ${it.unit} ${it.name}`}
                        value={s.unitDiscounts[it.productId!] || 0}
                        placeholder="0"
                        className="min-h-10 px-3 text-right tabular-nums"
                        onValueChange={(v) =>
                          patch({
                            unitDiscounts: { ...s.unitDiscounts, [it.productId as string]: Math.min(it.unitPrice, v) },
                          })
                        }
                      />
                    </span>
                    <span className="text-muted">บาท</span>
                    {off ? (
                      <span className="ml-auto text-right text-success tabular-nums">
                        เหลือคิวละ {formatNumber(it.unitPrice - (it.discountPerUnit || 0))} · ลด {formatMoney(off)}
                      </span>
                    ) : null}
                  </label>
                ) : null}
              </li>
            );
          })}
          {delivery ? (
            <li className="flex flex-col gap-2 px-4 py-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">ค่าจัดส่ง</p>
                  <p className="text-muted">
                    {s.trips === 0 && s.feePerCubic === 0 && s.remoteSurcharge > 0
                      ? `ค่าส่งเหมา ${formatNumber(s.remoteSurcharge)} บาท`
                      : `${deliveryFeeFormula({ ...s, cubic: totals.totalQuantity, remoteSurcharge: 0 })}${
                          s.remoteSurcharge
                            ? ` + ${s.trips === 0 ? 'ค่าส่งเหมา/บวกเพิ่ม' : 'ที่กันดาร'} ${formatNumber(s.remoteSurcharge)}`
                            : ''
                        }`}
                  </p>
                </div>
                <div className="text-right">
                  <p className={['tabular-nums', totals.deliveryDiscount ? 'text-muted line-through' : ''].join(' ')}>
                    {formatMoney(totals.deliveryTotal)}
                  </p>
                  {totals.deliveryDiscount ? (
                    <p className="font-medium tabular-nums">{formatMoney(totals.deliveryTotal - totals.deliveryDiscount)}</p>
                  ) : null}
                </div>
              </div>
              <label className="flex items-center gap-2">
                <span className="shrink-0 text-muted">ลดค่าส่ง</span>
                <span className="w-28">
                  <NumberInput
                    aria-label="ส่วนลดค่าส่ง (บาท)"
                    value={s.deliveryDiscount}
                    placeholder="0"
                    className="min-h-10 px-3 text-right tabular-nums"
                    onValueChange={(v) => patch({ deliveryDiscount: Math.min(totals.deliveryTotal, v) })}
                  />
                </span>
                <span className="text-muted">บาท</span>
                {totals.deliveryDiscount ? (
                  <span className="ml-auto text-right text-success tabular-nums">
                    เหลือ {formatMoney(totals.deliveryTotal - totals.deliveryDiscount)}
                  </span>
                ) : null}
              </label>
            </li>
          ) : null}
        </ul>

        <div className="border-t border-border px-4 py-3">
          <p className="mb-2 text-sm font-medium">ส่วนลดท้ายบิล</p>
          <div className="flex gap-2">
            <div className="flex shrink-0 rounded border border-border p-0.5" role="radiogroup" aria-label="ประเภทส่วนลด">
              {(['baht', 'percent'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={s.discountType === t}
                  onClick={() => t !== s.discountType && patch({ discountType: t, discountValue: 0 })}
                  className={[
                    'min-h-10 min-w-12 rounded px-3 text-sm font-medium cursor-pointer',
                    s.discountType === t ? 'bg-primary text-primary-foreground' : 'text-muted hover:text-ink',
                  ].join(' ')}
                >
                  {t === 'baht' ? 'บาท' : '%'}
                </button>
              ))}
            </div>
            <NumberInput
              aria-label="ส่วนลด"
              value={s.discountValue}
              placeholder="0"
              onValueChange={(v) => patch({ discountValue: s.discountType === 'percent' ? Math.min(100, v) : v })}
            />
          </div>
          {s.discountType === 'percent' ? (
            <p className="mt-1 text-xs text-muted">% คิดจากค่าสินค้าเท่านั้น ไม่รวมค่าส่ง</p>
          ) : null}
        </div>

        <dl className="flex flex-col gap-1.5 border-t border-border px-4 py-3 text-sm">
          <SummaryRow label="ค่าสินค้า" value={formatMoney(totals.subtotal)} />
          {delivery ? <SummaryRow label="ค่าจัดส่ง" value={formatMoney(totals.deliveryTotal)} /> : null}
          {totals.itemDiscount ? (
            <SummaryRow label="ส่วนลดต่อคิว" value={`-${formatMoney(totals.itemDiscount)}`} tone="text-success" />
          ) : null}
          {totals.deliveryDiscount ? (
            <SummaryRow label="ส่วนลดค่าส่ง" value={`-${formatMoney(totals.deliveryDiscount)}`} tone="text-success" />
          ) : null}
          {totals.billDiscount > 0 ? (
            <SummaryRow label="ส่วนลดท้ายบิล" value={`-${formatMoney(totals.billDiscount)}`} tone="text-success" />
          ) : null}
          <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2">
            <dt className="font-semibold">ยอดสุทธิ</dt>
            <dd className="text-2xl font-bold tabular-nums text-primary">{formatMoney(totals.total)}</dd>
          </div>
        </dl>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="font-medium">วิธีชำระเงิน (ไม่บังคับ)</h3>
        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="วิธีชำระเงิน">
          {METHODS.map((m) => {
            const active = s.paymentMethod === m.id;
            return (
              <button
                key={m.id ?? 'negotiable'}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => chooseMethod(m.id)}
                className={[
                  'flex min-h-20 flex-col items-start gap-1 rounded border-2 p-3 text-left transition-colors cursor-pointer',
                  active ? 'border-primary bg-primary-soft/50' : 'border-border bg-surface hover:bg-subtle',
                ].join(' ')}
              >
                <span className={active ? 'text-primary' : 'text-muted'}>{m.icon}</span>
                <span className="font-semibold">{m.label}</span>
                <span className="text-xs text-muted">{m.hint}</span>
              </button>
            );
          })}
        </div>
      </section>

      <Field id="q-note" label="หมายเหตุ / เงื่อนไขการเสนอราคา">
        <Textarea
          id="q-note"
          rows={2}
          doneOnEnter
          value={s.note}
          onChange={(e) => patch({ note: e.target.value })}
          placeholder="เช่น ราคานี้ยืนยัน 30 วัน จัดส่งตามคิวรถ"
        />
      </Field>
    </div>
  );
}

function SummaryRow({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className={`tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}
