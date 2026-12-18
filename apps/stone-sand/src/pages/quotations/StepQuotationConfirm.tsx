import type { ReactNode } from 'react';
import { lineDiscount } from '../../calc/pricing';
import { draftTotals } from '../../data/orders';
import { deliveryFeeFormula, formatDateLongTh, formatMoney, formatNumber, formatPhone, toIsoDate } from '../../lib/format';
import { PAYMENT_METHOD_LABEL, type Driver, type OrderItem, type Zone } from '../../types';
import StepTitle from '../new-order/StepTitle';
import type { StepKey } from '../new-order/wizardState';
import { quotationStepIndex, type QuotationWizardState } from './quotationWizardState';

interface Props {
  state: QuotationWizardState;
  items: OrderItem[];
  zone: Zone | undefined;
  driver: Driver | undefined;
  onEdit: (step: number) => void;
  onToggleLinkOrder: (link: boolean) => void;
}

export default function StepQuotationConfirm({
  state: s,
  items,
  zone,
  driver,
  onEdit,
  onToggleLinkOrder,
}: Props) {
  const totals = draftTotals({ ...s, fulfillment: s.fulfillment ?? 'pickup', items });
  const c = s.customer;
  const delivery = s.fulfillment === 'delivery';
  const edit = (key: StepKey) => () => onEdit(quotationStepIndex(key, s.fulfillment));

  return (
    <div className="step-enter flex flex-col gap-6">
      <StepTitle title="ตรวจสอบใบเสนอราคา" subtitle="แตะ 'แก้ไข' เพื่อกลับไปแก้ขั้นตอนนั้น" />

      <div className="divide-y divide-border border-y border-border">
        <Block title="วันที่ & ยืนราคาถึง" onEdit={edit('source')}>
          <p className={s.orderDate ? 'font-medium text-warning' : 'font-medium'}>
            {formatDateLongTh(s.orderDate || toIsoDate())}
            {s.orderDate ? '' : ' (วันนี้)'}
          </p>
          <p className="text-sm text-muted">
            ยืนราคาถึง: {s.validUntil ? formatDateLongTh(s.validUntil) : 'ไม่กำหนด'}
          </p>
        </Block>

        <Block title="สินค้า" onEdit={edit('products')}>
          <ul className="flex flex-col gap-1">
            {items.map((it, idx) => (
              <li key={`${it.productId ?? 'extra'}-${it.name}-${idx}`} className="flex justify-between gap-3">
                <span>
                  {it.name} <span className="text-muted">× {formatNumber(it.quantity)} {it.unit}</span>
                  {it.discountPerUnit ? (
                    <span className="block text-xs text-success">ลดคิวละ {formatNumber(it.discountPerUnit)} บาท</span>
                  ) : null}
                </span>
                <span className="text-right tabular-nums">
                  {it.discountPerUnit ? (
                    <span className="block text-xs text-muted line-through">{formatMoney(it.amount)}</span>
                  ) : null}
                  {formatMoney(it.amount - lineDiscount(it.unitPrice, it.quantity, it.discountPerUnit))}
                </span>
              </li>
            ))}
          </ul>
        </Block>

        <Block title="ลูกค้า" onEdit={edit('customer')}>
          <p className="font-medium">{c?.name}</p>
          <p className="text-muted">{[c?.phone && formatPhone(c.phone), c?.address].filter(Boolean).join(' · ') || '—'}</p>
        </Block>

        <Block title="การรับสินค้า" onEdit={edit(delivery ? 'delivery' : 'fulfillment')}>
          {delivery ? (
            <div className="flex flex-col gap-0.5">
              <p className="font-medium">
                {s.trips > 0
                  ? `จัดส่ง · ต.${zone?.name ?? '—'} · รถ ${s.truckSize} คิว × ${s.trips} เที่ยว`
                  : `จัดส่ง · ต.${zone?.name ?? '—'} · เหมา ${formatNumber(totals.totalQuantity)} คิว (ไม่ระบุเที่ยวรถ)`}
              </p>
              {s.deliveryAddress ? <p className="text-muted">{s.deliveryAddress}</p> : null}
              <p className="text-muted">
                ค่าส่ง {deliveryFeeFormula({ ...s, cubic: totals.totalQuantity })} = {formatMoney(totals.deliveryTotal)}
                {s.roadDistanceKm != null
                  ? ` · ${s.roadDistanceByRoad ? 'ระยะตามถนนจากถนนใหญ่' : 'ห่างถนนใหญ่ (เส้นตรง)'} ${formatNumber(s.roadDistanceKm)} กม.`
                  : ''}
              </p>
              <p className="text-muted">
                คนขับ: {driver ? driver.name : 'ยังไม่ระบุ (เลือกภายหลังตอนเปิดออเดอร์)'}
              </p>
            </div>
          ) : (
            <p className="font-medium">มารับเองที่ท่าทราย</p>
          )}
        </Block>

        <Block title="เงื่อนไขชำระเงิน & หมายเหตุ" onEdit={edit('summary')}>
          <p className="font-medium">{s.paymentMethod ? PAYMENT_METHOD_LABEL[s.paymentMethod] : 'ตามตกลง'}</p>
          {s.note ? <p className="mt-1 text-muted">หมายเหตุ: {s.note}</p> : null}
        </Block>
      </div>

      {s.fromOrderId && s.fromOrderNo ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded border border-primary/30 bg-primary-soft/40 p-3 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[var(--color-primary)]"
            checked={s.linkOrderOnSave}
            onChange={(e) => onToggleLinkOrder(e.target.checked)}
          />
          <span>เชื่อมใบเสนอราคานี้กับออเดอร์ {s.fromOrderNo} ทันที</span>
        </label>
      ) : null}

      <dl className="flex flex-col gap-1.5">
        <div className="flex justify-between text-muted">
          <dt>ค่าสินค้า</dt>
          <dd className="tabular-nums">{formatMoney(totals.subtotal)}</dd>
        </div>
        {delivery ? (
          <div className="flex justify-between text-muted">
            <dt>ค่าจัดส่ง</dt>
            <dd className="tabular-nums">{formatMoney(totals.deliveryTotal)}</dd>
          </div>
        ) : null}
        {totals.itemDiscount ? (
          <div className="flex justify-between text-muted">
            <dt>ส่วนลดต่อคิว</dt>
            <dd className="tabular-nums text-success">-{formatMoney(totals.itemDiscount)}</dd>
          </div>
        ) : null}
        {totals.deliveryDiscount ? (
          <div className="flex justify-between text-muted">
            <dt>ส่วนลดค่าส่ง</dt>
            <dd className="tabular-nums text-success">-{formatMoney(totals.deliveryDiscount)}</dd>
          </div>
        ) : null}
        {totals.billDiscount > 0 ? (
          <div className="flex justify-between text-muted">
            <dt>ส่วนลดท้ายบิล</dt>
            <dd className="tabular-nums text-success">-{formatMoney(totals.billDiscount)}</dd>
          </div>
        ) : null}
        <div className="mt-2 flex items-baseline justify-between">
          <dt className="font-semibold">ยอดสุทธิ</dt>
          <dd className="text-3xl font-semibold tabular-nums text-ink">{formatMoney(totals.total)} บาท</dd>
        </div>
      </dl>
    </div>
  );
}

function Block({ title, onEdit, children }: { title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <section className="py-4">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-sm text-muted">{title}</h3>
        <button
          type="button"
          onClick={onEdit}
          className="-mr-2 min-h-11 px-2 text-sm font-medium text-primary cursor-pointer"
        >
          แก้ไข
        </button>
      </div>
      {children}
    </section>
  );
}
