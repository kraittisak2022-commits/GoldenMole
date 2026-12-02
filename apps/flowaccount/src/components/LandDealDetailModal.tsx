import { ExternalLink, MapPin } from 'lucide-react';
import type { GoldenMoleLandItem, LandDealOrigin } from '../lib/goldenMoleLand';
import { formatThaiShortDate } from '../lib/ledgerMonth';
import {
  calcLandSaleProfit,
  calcRemainingBalance,
  formatLandArea,
  getDealDisplayTitle,
  normalizeMapUrl,
} from '../lib/landDeals';
import type { FaLandAttachment, FaLandDeal, LandDealStatus } from '../types';
import {
  formatMoney,
  LAND_DEAL_STATUS_LABEL,
  LAND_DEAL_STATUS_ORDER,
  LAND_PROJECT_ZONES,
} from '../types';
import LandDealDocumentsPanel from './LandDealDocumentsPanel';
import LandDealStatusBadge from './LandDealStatusBadge';
import Button from './ui/Button';
import Modal from './ui/Modal';

interface LandDealDetailModalProps {
  deal: FaLandDeal | null;
  origin?: LandDealOrigin;
  gmItem?: GoldenMoleLandItem | null;
  adminId?: string | null;
  uploadedBy?: string | null;
  busy: boolean;
  onClose: () => void;
  onEdit: (deal: FaLandDeal) => void;
  onSell?: (deal: FaLandDeal) => void;
  onStatusChange: (deal: FaLandDeal, nextStatus: LandDealStatus) => Promise<void>;
  onProjectZoneChange?: (deal: FaLandDeal, nextZone: string) => Promise<void>;
  onAttachmentsChange?: (deal: FaLandDeal, nextAttachments: FaLandAttachment[]) => Promise<void>;
}

const PROGRESS_STAGES: LandDealStatus[] = ['negotiating', 'deposited', 'transferred'];

export default function LandDealDetailModal({
  deal,
  origin = 'flowaccount',
  gmItem = null,
  adminId,
  uploadedBy,
  busy,
  onClose,
  onEdit,
  onSell,
  onStatusChange,
  onProjectZoneChange,
  onAttachmentsChange,
}: LandDealDetailModalProps) {
  if (!deal) return null;

  const safeMapUrl = normalizeMapUrl(deal.mapUrl);
  const saleProfit = calcLandSaleProfit(deal);
  const remaining = calcRemainingBalance(
    deal.purchasePrice,
    deal.depositAmount,
    deal.paymentCash + deal.paymentTransfer,
  );
  const currentStageIndex = PROGRESS_STAGES.indexOf(deal.status);
  const parcels =
    deal.parcels.length > 0
      ? deal.parcels
      : [
          {
            titleDeedNo: deal.titleDeedNo,
            previousOwner: deal.previousOwner,
            areaRai: deal.areaRai,
            areaNgan: deal.areaNgan,
            areaSqWah: deal.areaSqWah,
            transferFeeTax: deal.transferFeeTax,
          },
        ];

  return (
    <Modal
      open={Boolean(deal)}
      size="2xl"
      title="รายละเอียดทรัพย์สินและเอกสารที่ดิน"
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            ปิด
          </Button>
          {onSell && deal.status !== 'cancelled' ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                onClose();
                onSell(deal);
              }}
            >
              {deal.sale ? 'แก้ไขการขาย' : 'ขายที่ดิน'}
            </Button>
          ) : null}
          <Button
            disabled={busy}
            onClick={() => {
              onClose();
              onEdit(deal);
            }}
          >
            {origin === 'goldenmole_live' ? 'บันทึกเข้าบัญชี / แก้ไขข้อมูล' : 'แก้ไขข้อมูล'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Top Deal Identity Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold text-ink">{getDealDisplayTitle(deal)}</h3>
              {deal.projectZone ? (
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-ink">
                  โครงการ {deal.projectZone}
                </span>
              ) : null}
              {origin !== 'flowaccount' ? (
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                  จากเว็บหลัก
                </span>
              ) : null}
              {deal.sale ? (
                <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                  ขายแล้ว
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs tabular-nums text-muted">
              บันทึกเมื่อ {formatThaiShortDate(deal.dealDate)} · พื้นที่รวม{' '}
              {formatLandArea(deal.areaRai, deal.areaNgan, deal.areaSqWah)}
              {parcels.length > 1 ? ` (${parcels.length} โฉนด)` : ''}
            </p>
          </div>
          <LandDealStatusBadge status={deal.status} />
        </div>

        {/* Responsive 2-Column Workspace: Left = Deal & Financials, Right = Google Drive Vault */}
        <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-start">
          {/* LEFT COLUMN */}
          <div className="min-w-0 space-y-4">
            {/* Status step switcher + Quick project zone switcher */}
            <div className="space-y-3 rounded-lg border border-border bg-slate-50/70 p-3.5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted">ปรับสถานะขั้นตอนการซื้อขาย</p>
                <div
                  className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
                  role="group"
                  aria-label="เลือกสถานะขั้นตอนการซื้อขาย"
                >
                  {LAND_DEAL_STATUS_ORDER.map((stage) => {
                    const isCurrent = deal.status === stage;
                    const stageIdx = PROGRESS_STAGES.indexOf(stage);
                    const isCompletedStep =
                      deal.status !== 'cancelled' && stageIdx !== -1 && stageIdx < currentStageIndex;
                    return (
                      <button
                        key={stage}
                        type="button"
                        disabled={busy || isCurrent}
                        aria-pressed={isCurrent}
                        onClick={() => void onStatusChange(deal, stage)}
                        className={[
                          'min-h-9 rounded-DEFAULT border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-default',
                          isCurrent
                            ? stage === 'cancelled'
                              ? 'border-red-300 bg-red-50 text-red-800'
                              : 'border-accent bg-accent text-accent-foreground'
                            : isCompletedStep
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/80'
                              : 'border-border bg-surface text-ink hover:bg-slate-100',
                        ].join(' ')}
                      >
                        {LAND_DEAL_STATUS_LABEL[stage]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {onProjectZoneChange ? (
                <div className="space-y-1.5 border-t border-border/80 pt-3">
                  <p className="text-xs font-medium text-muted">จัดกลุ่มโครงการ / สถานที่</p>
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label="เลือกโครงการสถานที่ที่ดิน"
                  >
                    {LAND_PROJECT_ZONES.map((zone) => {
                      const isCurrent = deal.projectZone === zone;
                      return (
                        <button
                          key={zone}
                          type="button"
                          disabled={busy || isCurrent}
                          aria-pressed={isCurrent}
                          onClick={() => void onProjectZoneChange(deal, zone)}
                          className={[
                            'min-h-8 rounded-DEFAULT border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:cursor-default',
                            isCurrent
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-border bg-surface text-ink hover:bg-slate-100',
                          ].join(' ')}
                        >
                          {zone}
                        </button>
                      );
                    })}
                    {deal.projectZone ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onProjectZoneChange(deal, '')}
                        className="min-h-8 rounded-DEFAULT border border-border bg-surface px-2.5 py-1 text-xs text-muted transition-colors hover:bg-slate-100 hover:text-ink cursor-pointer"
                      >
                        ล้างโครงการ
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Sale info banner when sold */}
            {deal.sale ? (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-emerald-900">ข้อมูลการขายที่ดิน</p>
                  {deal.sale.saleDate ? (
                    <span className="text-xs tabular-nums text-emerald-800">
                      ขายเมื่อ {formatThaiShortDate(deal.sale.saleDate)}
                    </span>
                  ) : null}
                </div>
                <div className="grid gap-2 sm:grid-cols-3 text-xs">
                  <div>
                    <p className="text-emerald-800/80">ขายให้</p>
                    <p className="mt-0.5 text-sm font-semibold text-ink">{deal.sale.soldTo}</p>
                  </div>
                  <div>
                    <p className="text-emerald-800/80">ราคาขาย</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                      {formatMoney(deal.sale.salePrice)} บาท
                    </p>
                  </div>
                  <div>
                    <p className="text-emerald-800/80">
                      {saleProfit !== null && saleProfit < 0 ? 'ขาดทุนสุทธิ' : 'กำไรสุทธิ'}
                    </p>
                    <p
                      className={[
                        'mt-0.5 text-sm font-semibold tabular-nums',
                        saleProfit !== null && saleProfit < 0 ? 'text-destructive' : 'text-emerald-800',
                      ].join(' ')}
                    >
                      {saleProfit !== null
                        ? `${saleProfit > 0 ? '+' : ''}${formatMoney(saleProfit)} บาท`
                        : '—'}
                    </p>
                  </div>
                </div>
                {deal.sale.saleNotes ? (
                  <p className="border-t border-emerald-200/80 pt-2 text-xs text-emerald-950">
                    หมายเหตุการขาย: {deal.sale.saleNotes}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Financial totals */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">ราคาซื้อ-ขาย</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-ink">
                  {formatMoney(deal.purchasePrice)}{' '}
                  <span className="text-xs font-normal text-muted">บาท</span>
                </p>
              </div>
              <div className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted">ภาษี + ค่าธรรมเนียมโอน</p>
                <p className="mt-1 text-base font-semibold tabular-nums text-ink">
                  {formatMoney(deal.transferFeeTax)}{' '}
                  <span className="text-xs font-normal text-muted">บาท</span>
                </p>
              </div>
              <div className="rounded-lg border border-slate-900/15 bg-slate-900 p-3 text-white">
                <p className="text-xs text-slate-300">รวมค่าใช้จ่าย</p>
                <p className="mt-1 text-base font-semibold tabular-nums">
                  {formatMoney(deal.totalExpense)}{' '}
                  <span className="text-xs font-normal text-slate-300">บาท</span>
                </p>
              </div>
            </div>

            {/* Payment & Deposit breakdown */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="space-y-1 rounded-lg border border-border p-3 text-xs">
                <p className="font-medium text-ink">ช่องทางชำระเงิน</p>
                <div className="flex justify-between text-muted">
                  <span>เงินสด</span>
                  <span className="tabular-nums text-ink">{formatMoney(deal.paymentCash)} บาท</span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>โอน</span>
                  <span className="tabular-nums text-ink">{formatMoney(deal.paymentTransfer)} บาท</span>
                </div>
                {deal.paymentDate ? (
                  <div className="flex justify-between border-t border-border pt-1 text-muted">
                    <span>วันที่ชำระเงิน</span>
                    <span className="tabular-nums text-ink">
                      {formatThaiShortDate(deal.paymentDate)}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="space-y-1 rounded-lg border border-border p-3 text-xs">
                <p className="font-medium text-ink">เงินมัดจำ &amp; ยอดคงเหลือ</p>
                <div className="flex justify-between text-muted">
                  <span>มัดจำเงินสด / โอน</span>
                  <span className="tabular-nums text-ink">
                    {formatMoney(deal.depositCash)} / {formatMoney(deal.depositTransfer)}
                  </span>
                </div>
                <div className="flex justify-between text-muted">
                  <span>รวมเงินมัดจำ</span>
                  <span className="font-medium tabular-nums text-ink">
                    {formatMoney(deal.depositAmount)} บาท
                  </span>
                </div>
                <div className="flex justify-between border-t border-border pt-1 text-muted">
                  <span>ยอดคงเหลือวันโอน</span>
                  <span className="font-medium tabular-nums text-ink">
                    {deal.status === 'cancelled'
                      ? '—'
                      : deal.status === 'transferred'
                        ? 'ชำระครบแล้ว'
                        : `${formatMoney(remaining)} บาท`}
                  </span>
                </div>
              </div>
            </div>

            {/* Deeds / Parcels Table */}
            <div className="overflow-hidden rounded-lg border border-border">
              <div className="border-b border-border bg-slate-50 px-3 py-2 text-xs font-semibold text-ink">
                รายการโฉนด ({parcels.length} โฉนด)
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-xs">
                  <thead className="border-b border-border text-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">เลขที่โฉนด</th>
                      <th className="px-3 py-2 font-medium">เจ้าของเดิม</th>
                      <th className="px-3 py-2 font-medium">พื้นที่ตามโฉนด</th>
                      <th className="px-3 py-2 text-right font-medium">ภาษี+ค่าโอน</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parcels.map((p, idx) => (
                      <tr key={`${p.titleDeedNo}-${idx}`} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 font-medium tabular-nums text-ink">
                          {p.titleDeedNo || '—'}
                        </td>
                        <td className="px-3 py-2 text-ink">
                          <span>{p.previousOwner || '—'}</span>
                          {p.previousOwnerNickname ? (
                            <span className="ml-1 text-muted">({p.previousOwnerNickname})</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-ink">
                          {formatLandArea(p.areaRai, p.areaNgan, p.areaSqWah)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-ink">
                          {formatMoney(p.transferFeeTax)}
                        </td>
                      </tr>
                    ))}
                    {parcels.length > 1 ? (
                      <tr className="bg-slate-50 font-semibold text-ink">
                        <td className="px-3 py-2" colSpan={2}>
                          รวมทั้งชุด ({parcels.length} โฉนด)
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {formatLandArea(deal.areaRai, deal.areaNgan, deal.areaSqWah)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatMoney(deal.transferFeeTax)}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Linked extra expenses from main GoldenMole web app */}
            {gmItem && gmItem.extraTransactions.length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-teal-200">
                <div className="border-b border-teal-200 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-900">
                  ค่าใช้จ่ายเพิ่มเติมจากเว็บหลัก ({gmItem.extraTransactions.length} รายการ)
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-xs">
                    <thead className="border-b border-border text-muted">
                      <tr>
                        <th className="px-3 py-2 font-medium">วันที่</th>
                        <th className="px-3 py-2 font-medium">รายการ</th>
                        <th className="px-3 py-2 text-right font-medium">จำนวนเงิน</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gmItem.extraTransactions.map((tx) => (
                        <tr key={tx.id} className="border-b border-border last:border-0">
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                            {formatThaiShortDate(tx.date)}
                          </td>
                          <td className="px-3 py-2 text-ink">{tx.description}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums text-ink">
                            {formatMoney(tx.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {/* Additional metadata */}
            <dl className="divide-y divide-border rounded-lg border border-border text-sm">
              <div className="grid grid-cols-1 gap-0.5 px-3 py-2.5 sm:grid-cols-[8.5rem_1fr] sm:gap-2">
                <dt className="text-muted">ตำแหน่งที่ดิน</dt>
                <dd className="min-w-0 space-y-1 text-ink">
                  <p className="break-words">{deal.location || gmItem?.deal.location || 'ยังไม่ระบุ'}</p>
                  {safeMapUrl ? (
                    <a
                      href={safeMapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      <MapPin size={13} aria-hidden />
                      เปิดพิกัดใน Google Maps
                      <ExternalLink size={12} aria-hidden />
                    </a>
                  ) : null}
                </dd>
              </div>
              <div className="grid grid-cols-1 gap-0.5 px-3 py-2.5 sm:grid-cols-[8.5rem_1fr] sm:gap-2">
                <dt className="text-muted">ซื้อเป็นชื่อของใคร</dt>
                <dd className="min-w-0 break-words font-medium text-ink">{deal.buyerName || 'ยังไม่ระบุ'}</dd>
              </div>
              <div className="grid grid-cols-1 gap-0.5 px-3 py-2.5 sm:grid-cols-[8.5rem_1fr] sm:gap-2">
                <dt className="text-muted">วันที่นัดโอน</dt>
                <dd className="tabular-nums text-ink">
                  {deal.transferDate ? formatThaiShortDate(deal.transferDate) : '—'}
                </dd>
              </div>
              {deal.notes ? (
                <div className="grid grid-cols-1 gap-0.5 px-3 py-2.5 sm:grid-cols-[8.5rem_1fr] sm:gap-2">
                  <dt className="text-muted">หมายเหตุ</dt>
                  <dd className="min-w-0 break-words whitespace-pre-wrap text-ink">{deal.notes}</dd>
                </div>
              ) : null}
            </dl>
          </div>

          {/* RIGHT COLUMN: Google Drive Document Vault */}
          <div className="min-w-0 rounded-xl border border-border bg-slate-50/40 p-4">
            <LandDealDocumentsPanel
              deal={deal}
              attachments={deal.attachments || []}
              adminId={adminId}
              uploadedBy={uploadedBy}
              disabled={busy || !onAttachmentsChange}
              onChange={(next) => (onAttachmentsChange ? onAttachmentsChange(deal, next) : undefined)}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
