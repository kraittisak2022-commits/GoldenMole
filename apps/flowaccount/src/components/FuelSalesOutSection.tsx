import { FormEvent, useMemo, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { recordAuditLog } from '../data/auditLogs';
import { diffFields } from '../lib/auditLog';
import {
  GOLDENMOLE_FUEL_CATEGORY_LABEL,
  summarizeFuelSales,
  type FuelSaleItem,
} from '../lib/goldenMoleFuel';
import { formatMonthLabel, formatThaiShortDate } from '../lib/ledgerMonth';
import { formatMoney } from '../types';
import Button from './ui/Button';
import Card from './ui/Card';
import DataTable, { Column } from './ui/DataTable';
import Field from './ui/Field';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';

type SaleFilterTab = 'all' | 'mayor_withdraw' | 'mayor_truck';

const BUYER_BADGE_STYLE: Record<'mayor_withdraw' | 'mayor_truck', string> = {
  mayor_withdraw: 'border-sky-200 bg-sky-50 text-sky-800',
  mayor_truck: 'border-amber-200 bg-amber-50 text-amber-900',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface FuelSalesOutSectionProps {
  monthKey: string;
  sales: FuelSaleItem[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onSaveOverride: (txId: string, pricePerLiter: number | null, amount: number | null) => Promise<void>;
  onResetOverride: (txId: string) => Promise<void>;
}

export default function FuelSalesOutSection({
  monthKey,
  sales,
  loading,
  error,
  onRetry,
  onSaveOverride,
  onResetOverride,
}: FuelSalesOutSectionProps) {
  const [activeTab, setActiveTab] = useState<SaleFilterTab>('all');
  const [editing, setEditing] = useState<FuelSaleItem | null>(null);
  const [priceInput, setPriceInput] = useState<number | ''>('');
  const [amountInput, setAmountInput] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const summary = useMemo(() => summarizeFuelSales(sales), [sales]);

  const filtered = useMemo(
    () => (activeTab === 'all' ? sales : sales.filter((s) => s.record.category === activeTab)),
    [sales, activeTab],
  );

  const openEdit = (item: FuelSaleItem) => {
    setEditing(item);
    setPriceInput(item.pricePerLiter != null ? item.pricePerLiter : '');
    setAmountInput(item.amount > 0 ? item.amount : '');
    setSaveError('');
  };

  const closeModal = () => {
    setEditing(null);
    setSaveError('');
  };

  const handlePriceChange = (val: number | '') => {
    setPriceInput(val);
    if (!editing) return;
    if (val === '') {
      setAmountInput('');
    } else if (editing.record.liters > 0) {
      setAmountInput(round2(Number(val) * editing.record.liters));
    }
  };

  const handleAmountChange = (val: number | '') => {
    setAmountInput(val);
    if (!editing) return;
    if (val === '') {
      setPriceInput('');
    } else if (editing.record.liters > 0) {
      setPriceInput(round2(Number(val) / editing.record.liters));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (priceInput === '' && amountInput === '') {
      setSaveError('กรุณาระบุราคา/ลิตร หรือยอดเงินอย่างน้อยหนึ่งช่อง');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const nextPrice = priceInput === '' ? null : Number(priceInput);
      const nextAmount = amountInput === '' ? null : Number(amountInput);
      await onSaveOverride(editing.record.id, nextPrice, nextAmount);
      void recordAuditLog({
        module: 'fuel',
        operation: 'update',
        entityLabel: `ขายน้ำมันออก ${editing.record.subjectLabel} (${editing.record.date} · ${formatMoney(editing.record.liters)} ลิตร)`,
        entityId: editing.record.id,
        changes: diffFields([
          { label: 'ราคา/ลิตร (บาท)', before: editing.pricePerLiter, after: nextPrice },
          { label: 'ยอดเงิน (บาท)', before: editing.amount > 0 ? editing.amount : null, after: nextAmount },
        ]),
      });
      setEditing(null);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'บันทึกราคาไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!editing) return;
    setSaving(true);
    setSaveError('');
    try {
      await onResetOverride(editing.record.id);
      void recordAuditLog({
        module: 'fuel',
        operation: 'update',
        entityLabel: `ขายน้ำมันออก ${editing.record.subjectLabel} (${editing.record.date})`,
        entityId: editing.record.id,
        changes: [
          {
            field: 'การคำนวณราคา',
            before: editing.pricePerLiter != null ? `กำหนดเอง (${formatMoney(editing.pricePerLiter)} บาท/ลิตร)` : 'กำหนดเอง',
            after: 'คืนค่าอัตโนมัติตามบิลซื้อล่าสุด',
          },
        ],
      });
      setEditing(null);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'คืนค่าอัตโนมัติไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: SaleFilterTab; label: string; count: number }> = [
    { id: 'all', label: 'ทั้งหมด', count: summary.count },
    {
      id: 'mayor_withdraw',
      label: GOLDENMOLE_FUEL_CATEGORY_LABEL.mayor_withdraw,
      count: summary.mayorWithdrawCount,
    },
    {
      id: 'mayor_truck',
      label: GOLDENMOLE_FUEL_CATEGORY_LABEL.mayor_truck,
      count: summary.mayorTruckCount,
    },
  ];

  const columns: Column<FuelSaleItem>[] = [
    {
      key: 'date',
      header: 'วันที่',
      className: 'whitespace-nowrap tabular-nums',
      render: (s) => (
        <div>
          <span className="text-ink">{formatThaiShortDate(s.record.date)}</span>
          {s.record.time ? <span className="ml-1.5 text-xs text-muted">{s.record.time}</span> : null}
        </div>
      ),
    },
    {
      key: 'buyer',
      header: 'ผู้เบิก / รถ',
      className: 'whitespace-nowrap',
      render: (s) => {
        const cat = s.record.category === 'mayor_truck' ? 'mayor_truck' : 'mayor_withdraw';
        return (
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${BUYER_BADGE_STYLE[cat]}`}
          >
            {s.record.subjectLabel}
          </span>
        );
      },
    },
    {
      key: 'saleType',
      header: 'ประเภท',
      className: 'whitespace-nowrap',
      render: (s) => (
        <div className="flex items-center gap-1.5">
          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            ขายน้ำมันออก
          </span>
          <span className="text-xs text-muted">{s.record.fuelTypeLabel}</span>
        </div>
      ),
    },
    {
      key: 'liters',
      header: 'จำนวน (ลิตร)',
      className: 'text-right tabular-nums whitespace-nowrap font-medium',
      render: (s) => formatMoney(s.record.liters),
    },
    {
      key: 'pricePerLiter',
      header: 'ราคา/ลิตร (บาท)',
      className: 'text-right tabular-nums whitespace-nowrap',
      render: (s) => (
        <div>
          <span className="text-ink">
            {s.pricePerLiter != null ? formatMoney(s.pricePerLiter) : '—'}
          </span>
          {s.priceSource === 'manual' ? (
            <p className="text-[11px] text-accent">กำหนดเอง</p>
          ) : s.priceSource === 'auto' && s.referenceDate ? (
            <p className="text-[11px] text-muted">อิงบิล {formatThaiShortDate(s.referenceDate)}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'ยอดเงิน (บาท)',
      className: 'text-right tabular-nums whitespace-nowrap font-semibold',
      render: (s) => (
        <span className={s.amount > 0 ? 'text-emerald-700' : 'text-muted'}>
          {s.amount > 0 ? formatMoney(s.amount) : '—'}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'รายละเอียด',
      render: (s) => <span className="text-muted">{s.record.description || '—'}</span>,
    },
    {
      key: 'actions',
      header: '',
      className: 'w-[1%] whitespace-nowrap text-right',
      render: (s) => (
        <Button
          type="button"
          variant="ghost"
          className="min-h-9 px-2 text-accent"
          onClick={() => openEdit(s)}
        >
          แก้ราคา
        </Button>
      ),
    },
  ];

  const monthLabel = formatMonthLabel(monthKey);

  return (
    <Card className="overflow-hidden p-0">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
        <div>
          <h3 className="text-base font-semibold text-ink">
            รายการขายน้ำมันออก (นายกเบิก · รถสิบล้อ(นายก)) · {monthLabel}
          </h3>
          <p className="mt-1 text-xs text-muted">
            ดึงจากเว็บหลัก goldenmole.pro · อิงราคาซื้อล่าสุด ณ วันที่เบิกและแก้ราคา/ยอดเงินรายรายการได้ (แสดงเฉพาะหน้านี้ ไม่บันทึกลงสมุดรายรับ-รายจ่าย)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-10 px-3 text-xs"
            onClick={onRetry}
            disabled={loading}
          >
            <RefreshCw size={14} aria-hidden className={loading ? 'animate-spin' : ''} />
            รีเฟรช
          </Button>
          <a
            href="https://www.goldenmole.pro/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-DEFAULT border border-border bg-white px-3 text-xs font-medium text-ink transition-colors hover:bg-slate-50"
          >
            เปิดเว็บหลัก
            <ExternalLink size={14} aria-hidden />
          </a>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-DEFAULT border border-red-200 bg-red-50 px-4 py-3 text-sm text-destructive"
          >
            <span>โหลดข้อมูลน้ำมันจากเว็บหลักไม่สำเร็จ: {error}</span>
            <Button type="button" variant="secondary" className="min-h-9 px-3 text-xs" onClick={onRetry}>
              ลองใหม่
            </Button>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-DEFAULT border border-sky-200 bg-sky-50/50 p-3.5">
            <p className="text-xs font-medium text-sky-900">นายกเบิก (ขายออก)</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
              {formatMoney(summary.mayorWithdrawAmount)}
              <span className="ml-1 text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-0.5 text-xs text-muted tabular-nums">
              {formatMoney(summary.mayorWithdrawLiters)} ลิตร · {summary.mayorWithdrawCount} รายการ
            </p>
          </div>

          <div className="rounded-DEFAULT border border-amber-200 bg-amber-50/50 p-3.5">
            <p className="text-xs font-medium text-amber-900">รถสิบล้อ(นายก) (ขายออก)</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">
              {formatMoney(summary.mayorTruckAmount)}
              <span className="ml-1 text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-0.5 text-xs text-muted tabular-nums">
              {formatMoney(summary.mayorTruckLiters)} ลิตร · {summary.mayorTruckCount} รายการ
            </p>
          </div>

          <div className="rounded-DEFAULT border border-emerald-200 bg-emerald-50/50 p-3.5">
            <p className="text-xs font-medium text-emerald-900">รวมขายน้ำมันออก</p>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-emerald-800">
              {formatMoney(summary.totalAmount)}
              <span className="ml-1 text-xs font-normal text-muted">บาท</span>
            </p>
            <p className="mt-0.5 text-xs text-muted tabular-nums">
              {formatMoney(summary.totalLiters)} ลิตร · {summary.count} รายการ
              {summary.avgPricePerLiter > 0 ? ` · เฉลี่ย ${formatMoney(summary.avgPricePerLiter)} บ./ลิตร` : ''}
            </p>
          </div>
        </div>

        <div
          className="flex flex-wrap gap-2 border-b border-border pb-3"
          role="tablist"
          aria-label="กรองรายการขายน้ำมันออก"
        >
          {tabs.map((tab) => (
            <Button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              variant={activeTab === tab.id ? 'primary' : 'ghost'}
              className="min-h-10 px-3 text-sm"
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              <span className="ml-1.5 text-xs opacity-80">({tab.count})</span>
            </Button>
          ))}
        </div>

        {loading ? (
          <p className="py-4 text-sm text-muted">กำลังโหลดข้อมูลขายน้ำมันออก…</p>
        ) : (
          <DataTable
            columns={columns}
            rows={filtered}
            rowKey={(s) => s.record.id}
            emptyText={`ไม่มีรายการขายน้ำมันออก (นายกเบิก / รถสิบล้อ(นายก)) ในเดือน${monthLabel}`}
          />
        )}
      </div>

      <Modal
        open={editing !== null}
        title="แก้ไขราคาขายน้ำมันออก"
        onClose={closeModal}
        footer={
          <>
            {editing?.priceSource === 'manual' ? (
              <Button type="button" variant="secondary" onClick={() => void handleReset()} disabled={saving}>
                คืนค่าอัตโนมัติ
              </Button>
            ) : null}
            <Button type="button" variant="secondary" onClick={closeModal} disabled={saving}>
              ยกเลิก
            </Button>
            <Button type="submit" form="fuel-sale-price-form" disabled={saving}>
              {saving ? 'กำลังบันทึก…' : 'บันทึก'}
            </Button>
          </>
        }
      >
        {editing ? (
          <form id="fuel-sale-price-form" className="space-y-4" onSubmit={handleSubmit}>
            <div className="rounded-DEFAULT border border-border bg-slate-50 px-3.5 py-2.5 text-sm">
              <p className="font-medium text-ink">
                {editing.record.subjectLabel} · {formatThaiShortDate(editing.record.date)}
                {editing.record.time ? ` ${editing.record.time}` : ''}
              </p>
              <p className="mt-1 text-xs text-muted tabular-nums">
                ปริมาณ {formatMoney(editing.record.liters)} ลิตร ({editing.record.fuelTypeLabel})
                {editing.autoPricePerLiter != null
                  ? ` · ราคาซื้อล่าสุดอ้างอิง ${formatMoney(editing.autoPricePerLiter)} บาท/ลิตร${editing.autoReferenceDate ? ` (บิล ${formatThaiShortDate(editing.autoReferenceDate)})` : ''}`
                  : ' · ยังไม่มีบิลซื้ออ้างอิงก่อนหน้า'}
              </p>
            </div>

            {saveError ? (
              <p role="alert" className="text-sm text-destructive">
                {saveError}
              </p>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="sale-price-per-liter" label="ราคาขาย/ลิตร (บาท)">
                <MoneyInput
                  id="sale-price-per-liter"
                  placeholder="เช่น 40.69"
                  value={priceInput}
                  onValueChange={handlePriceChange}
                />
              </Field>
              <Field id="sale-amount" label="ยอดเงินขาย (บาท)">
                <MoneyInput
                  id="sale-amount"
                  placeholder="0"
                  value={amountInput}
                  onValueChange={handleAmountChange}
                />
              </Field>
            </div>
          </form>
        ) : null}
      </Modal>
    </Card>
  );
}
