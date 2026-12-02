import { FormEvent, useEffect, useState } from 'react';
import {
  calcTotalExpense,
  formatLandArea,
  getDealDisplayTitle,
  validateLandSaleInput,
} from '../lib/landDeals';
import type { FaLandDeal, FaLandSaleInfo } from '../types';
import { formatMoney } from '../types';
import Button from './ui/Button';
import Field from './ui/Field';
import Input from './ui/Input';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';

interface LandDealSellModalProps {
  deal: FaLandDeal | null;
  saving: boolean;
  onClose: () => void;
  onSaveSale: (deal: FaLandDeal, sale: FaLandSaleInfo) => Promise<void>;
  onCancelSale?: (deal: FaLandDeal) => Promise<void>;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function LandDealSellModal({
  deal,
  saving,
  onClose,
  onSaveSale,
  onCancelSale,
}: LandDealSellModalProps) {
  const [soldTo, setSoldTo] = useState('');
  const [salePrice, setSalePrice] = useState<number | ''>('');
  const [saleDate, setSaleDate] = useState(todayIso);
  const [saleNotes, setSaleNotes] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!deal) return;
    setValidationError('');
    if (deal.sale) {
      setSoldTo(deal.sale.soldTo || '');
      setSalePrice(deal.sale.salePrice > 0 ? deal.sale.salePrice : '');
      setSaleDate(deal.sale.saleDate || todayIso());
      setSaleNotes(deal.sale.saleNotes || '');
    } else {
      setSoldTo('');
      setSalePrice('');
      setSaleDate(todayIso());
      setSaleNotes('');
    }
  }, [deal]);

  if (!deal) return null;

  const costBasis =
    deal.totalExpense > 0
      ? deal.totalExpense
      : calcTotalExpense(deal.purchasePrice, deal.transferFeeTax);
  const salePriceNum = salePrice === '' ? 0 : Number(salePrice);
  const profit = salePrice !== '' && salePriceNum > 0 ? Math.round((salePriceNum - costBasis) * 100) / 100 : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateLandSaleInput({ soldTo, salePrice: salePriceNum });
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError('');
    await onSaveSale(deal, {
      soldTo: soldTo.trim(),
      salePrice: salePriceNum,
      saleDate: saleDate.trim() || null,
      saleNotes: saleNotes.trim() || undefined,
    });
  };

  const handleUndoSale = async () => {
    if (!onCancelSale) return;
    if (!window.confirm(`ยกเลิกข้อมูลการขายของ "${getDealDisplayTitle(deal)}"?`)) return;
    await onCancelSale(deal);
  };

  return (
    <Modal
      open={Boolean(deal)}
      title={deal.sale ? 'แก้ไขข้อมูลการขายที่ดิน' : 'บันทึกการขายที่ดิน'}
      onClose={() => !saving && onClose()}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {deal.sale && onCancelSale ? (
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={saving}
                onClick={() => void handleUndoSale()}
              >
                ยกเลิกการขาย
              </Button>
            ) : null}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={saving} onClick={onClose}>
              ปิด
            </Button>
            <Button type="submit" form="land-sell-form" disabled={saving}>
              {saving ? 'กำลังบันทึก…' : deal.sale ? 'บันทึกการขาย' : 'ยืนยันขายที่ดิน'}
            </Button>
          </div>
        </div>
      }
    >
      <form id="land-sell-form" className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        {/* Land context summary */}
        <div className="rounded-DEFAULT border border-border bg-slate-50 p-3 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-ink">{getDealDisplayTitle(deal)}</span>
            {deal.projectZone ? (
              <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-ink">
                โครงการ {deal.projectZone}
              </span>
            ) : null}
          </div>
          <p className="text-muted">
            พื้นที่ {formatLandArea(deal.areaRai, deal.areaNgan, deal.areaSqWah)} · เจ้าของเดิม:{' '}
            {deal.previousOwner || '—'}
          </p>
          <p className="tabular-nums text-muted">
            ต้นทุนรวม (ซื้อ + ภาษี/ค่าโอน):{' '}
            <strong className="text-ink">{formatMoney(costBasis)}</strong> บาท
          </p>
        </div>

        {validationError ? (
          <p
            role="alert"
            className="rounded-DEFAULT border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive"
          >
            {validationError}
          </p>
        ) : null}

        <Field id="land-sell-to" label="ขายให้ใคร">
          <Input
            id="land-sell-to"
            placeholder="เช่น นายสมชาย ใจดี หรือ ชื่อบริษัทผู้ซื้อ"
            value={soldTo}
            onChange={(e) => setSoldTo(e.target.value)}
            required
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="land-sell-price" label="ราคาขาย (บาท)">
            <MoneyInput
              id="land-sell-price"
              placeholder="0"
              value={salePrice}
              onValueChange={setSalePrice}
              required
            />
          </Field>
          <Field id="land-sell-date" label="วันที่ขาย">
            <Input
              id="land-sell-date"
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
            />
          </Field>
        </div>

        {profit !== null ? (
          <div
            className={[
              'flex items-center justify-between rounded-DEFAULT border px-3 py-2.5 text-sm',
              profit >= 0
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : 'border-red-200 bg-red-50/70 text-destructive',
            ].join(' ')}
          >
            <span>{profit >= 0 ? 'กำไรสุทธิ (ราคาขาย − ต้นทุนรวม)' : 'ขาดทุนสุทธิ (ราคาขาย − ต้นทุนรวม)'}</span>
            <span className="font-semibold tabular-nums">
              {profit > 0 ? '+' : ''}
              {formatMoney(profit)} บาท
            </span>
          </div>
        ) : null}

        <Field id="land-sell-notes" label="หมายเหตุการขาย (ไม่บังคับ)">
          <textarea
            id="land-sell-notes"
            rows={2}
            placeholder="เช่น เงื่อนไขการชำระเงิน หรือรายละเอียดการโอนให้ผู้ซื้อ"
            value={saleNotes}
            onChange={(e) => setSaleNotes(e.target.value)}
            className="w-full rounded-DEFAULT border border-border bg-surface px-3 py-2.5 text-base sm:text-sm text-ink placeholder:text-muted transition-colors duration-200 focus:border-accent"
          />
        </Field>
      </form>
    </Modal>
  );
}
