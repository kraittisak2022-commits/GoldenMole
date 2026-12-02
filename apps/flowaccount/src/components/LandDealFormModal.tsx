import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { SaveLandDealInput } from '../data/landDeals';
import {
  calcRemainingBalance,
  calcTotalExpense,
  formatLandArea,
  sumParcelAreas,
  sumParcelTransferFees,
  validateLandDealInput,
} from '../lib/landDeals';
import type { FaLandAttachment, FaLandDeal, FaLandParcel, LandDealStatus } from '../types';
import {
  formatMoney,
  LAND_DEAL_STATUS_LABEL,
  LAND_DEAL_STATUS_ORDER,
  LAND_PROJECT_ZONES,
} from '../types';
import LandDealDocumentsPanel from './LandDealDocumentsPanel';
import Button from './ui/Button';
import Field from './ui/Field';
import Input from './ui/Input';
import Modal from './ui/Modal';
import MoneyInput from './ui/MoneyInput';
import Select from './ui/Select';

interface LandDealFormModalProps {
  open: boolean;
  initialDeal: FaLandDeal | null;
  defaultProjectZone?: string;
  adminId?: string | null;
  uploadedBy?: string | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (input: Omit<SaveLandDealInput, 'createdBy'>) => Promise<void>;
}

interface ParcelDraft {
  titleDeedNo: string;
  previousOwner: string;
  previousOwnerNickname: string;
  areaRai: number | '';
  areaNgan: number | '';
  areaSqWah: number | '';
  transferFeeTax: number | '';
}

const todayIso = () => new Date().toISOString().slice(0, 10);

const emptyParcel = (): ParcelDraft => ({
  titleDeedNo: '',
  previousOwner: '',
  previousOwnerNickname: '',
  areaRai: '',
  areaNgan: '',
  areaSqWah: '',
  transferFeeTax: '',
});

function parcelToDraft(p: FaLandParcel): ParcelDraft {
  return {
    titleDeedNo: p.titleDeedNo || '',
    previousOwner: p.previousOwner || '',
    previousOwnerNickname: p.previousOwnerNickname || '',
    areaRai: p.areaRai > 0 ? p.areaRai : '',
    areaNgan: p.areaNgan > 0 ? p.areaNgan : '',
    areaSqWah: p.areaSqWah > 0 ? p.areaSqWah : '',
    transferFeeTax: p.transferFeeTax > 0 ? p.transferFeeTax : '',
  };
}

function draftToParcel(d: ParcelDraft): FaLandParcel {
  const nickname = d.previousOwnerNickname.trim();
  return {
    titleDeedNo: d.titleDeedNo.trim(),
    previousOwner: d.previousOwner.trim(),
    ...(nickname ? { previousOwnerNickname: nickname } : {}),
    areaRai: d.areaRai === '' ? 0 : Number(d.areaRai),
    areaNgan: d.areaNgan === '' ? 0 : Number(d.areaNgan),
    areaSqWah: d.areaSqWah === '' ? 0 : Number(d.areaSqWah),
    transferFeeTax: d.transferFeeTax === '' ? 0 : Number(d.transferFeeTax),
  };
}

export default function LandDealFormModal({
  open,
  initialDeal,
  defaultProjectZone = '',
  adminId,
  uploadedBy,
  saving,
  onClose,
  onSubmit,
}: LandDealFormModalProps) {
  const [dealDate, setDealDate] = useState(todayIso);
  const [parcels, setParcels] = useState<ParcelDraft[]>([emptyParcel()]);
  const [projectZone, setProjectZone] = useState('');
  const [location, setLocation] = useState('');
  const [mapUrl, setMapUrl] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [purchasePrice, setPurchasePrice] = useState<number | ''>('');
  const [paymentCash, setPaymentCash] = useState<number | ''>('');
  const [paymentTransfer, setPaymentTransfer] = useState<number | ''>('');
  const [depositCash, setDepositCash] = useState<number | ''>('');
  const [depositTransfer, setDepositTransfer] = useState<number | ''>('');
  const [paymentDate, setPaymentDate] = useState('');
  const [status, setStatus] = useState<LandDealStatus>('negotiating');
  const [transferDate, setTransferDate] = useState('');
  const [attachments, setAttachments] = useState<FaLandAttachment[]>([]);
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!open) return;
    setValidationError('');
    if (initialDeal) {
      setDealDate(initialDeal.dealDate || todayIso());
      const sourceParcels =
        initialDeal.parcels.length > 0
          ? initialDeal.parcels
          : [
              {
                titleDeedNo: initialDeal.titleDeedNo,
                previousOwner: initialDeal.previousOwner,
                areaRai: initialDeal.areaRai,
                areaNgan: initialDeal.areaNgan,
                areaSqWah: initialDeal.areaSqWah,
                transferFeeTax: initialDeal.transferFeeTax,
              },
            ];
      setParcels(sourceParcels.map(parcelToDraft));
      setProjectZone(initialDeal.projectZone || '');
      setLocation(initialDeal.location);
      setMapUrl(initialDeal.mapUrl || '');
      setBuyerName(initialDeal.buyerName);
      setPurchasePrice(initialDeal.purchasePrice > 0 ? initialDeal.purchasePrice : 0);
      setPaymentCash(initialDeal.paymentCash > 0 ? initialDeal.paymentCash : '');
      setPaymentTransfer(initialDeal.paymentTransfer > 0 ? initialDeal.paymentTransfer : '');
      const hasSplitDeposit = initialDeal.depositCash > 0 || initialDeal.depositTransfer > 0;
      setDepositCash(
        hasSplitDeposit
          ? initialDeal.depositCash > 0
            ? initialDeal.depositCash
            : ''
          : initialDeal.depositAmount > 0
            ? initialDeal.depositAmount
            : '',
      );
      setDepositTransfer(initialDeal.depositTransfer > 0 ? initialDeal.depositTransfer : '');
      setPaymentDate(initialDeal.paymentDate || '');
      setStatus(initialDeal.status);
      setTransferDate(initialDeal.transferDate || '');
      setAttachments(initialDeal.attachments || []);
      setNotes(initialDeal.notes);
    } else {
      setDealDate(todayIso());
      setParcels([emptyParcel()]);
      setProjectZone(defaultProjectZone);
      setLocation('');
      setMapUrl('');
      setBuyerName('');
      setPurchasePrice('');
      setPaymentCash('');
      setPaymentTransfer('');
      setDepositCash('');
      setDepositTransfer('');
      setPaymentDate('');
      setStatus('negotiating');
      setTransferDate('');
      setAttachments([]);
      setNotes('');
    }
  }, [open, initialDeal, defaultProjectZone]);

  const normalizedParcels = useMemo(() => parcels.map(draftToParcel), [parcels]);
  const totalArea = useMemo(() => sumParcelAreas(normalizedParcels), [normalizedParcels]);
  const totalTransferFeeTax = useMemo(
    () => sumParcelTransferFees(normalizedParcels),
    [normalizedParcels],
  );

  const priceNum = purchasePrice === '' ? 0 : Number(purchasePrice);
  const payCashNum = paymentCash === '' ? 0 : Number(paymentCash);
  const payTransferNum = paymentTransfer === '' ? 0 : Number(paymentTransfer);
  const depCashNum = depositCash === '' ? 0 : Number(depositCash);
  const depTransferNum = depositTransfer === '' ? 0 : Number(depositTransfer);
  const totalDeposit = depCashNum + depTransferNum;
  const totalExpense = calcTotalExpense(priceNum, totalTransferFeeTax);
  const remaining = calcRemainingBalance(priceNum, totalDeposit, payCashNum + payTransferNum);
  const depositExceedsPrice = priceNum > 0 && totalDeposit > priceNum;

  const updateParcel = (index: number, patch: Partial<ParcelDraft>) => {
    setParcels((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateLandDealInput({
      projectZone,
      location,
      parcels: normalizedParcels,
      purchasePrice: priceNum,
      depositAmount: totalDeposit,
      mapUrl,
    });
    if (err) {
      setValidationError(err);
      return;
    }

    setValidationError('');
    await onSubmit({
      id: initialDeal?.id,
      dealDate: dealDate || todayIso(),
      projectZone,
      location,
      mapUrl,
      parcels: normalizedParcels,
      purchasePrice: priceNum,
      paymentCash: payCashNum,
      paymentTransfer: payTransferNum,
      depositCash: depCashNum,
      depositTransfer: depTransferNum,
      paymentDate: paymentDate || null,
      buyerName,
      status,
      transferDate: transferDate || null,
      sale: initialDeal?.sale ?? null,
      attachments,
      notes,
    });
  };

  return (
    <Modal
      open={open}
      size="xl"
      title={initialDeal ? 'แก้ไขรายการซื้อขายที่ดิน' : 'เพิ่มรายการซื้อขายที่ดิน'}
      onClose={() => !saving && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            ยกเลิก
          </Button>
          <Button type="submit" form="land-deal-form" disabled={saving}>
            {saving ? 'กำลังบันทึก…' : 'บันทึก'}
          </Button>
        </>
      }
    >
      <form id="land-deal-form" className="space-y-5" onSubmit={(e) => void handleSubmit(e)}>
        {validationError ? (
          <p
            role="alert"
            className="rounded-DEFAULT border border-red-200 bg-red-50 px-3 py-2 text-sm text-destructive"
          >
            {validationError}
          </p>
        ) : null}

        {/* Section 1: Parcels / Deeds */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                รายการโฉนดและเจ้าของเดิม
              </h3>
              <p className="text-xs text-muted">เพิ่มได้หลายโฉนดกรณีซื้อรวมราคาเดียวกัน</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              className="min-h-9 px-3 text-xs"
              onClick={() => setParcels((prev) => [...prev, emptyParcel()])}
            >
              + เพิ่มโฉนดรวมราคา
            </Button>
          </div>

          <div className="space-y-3">
            {parcels.map((parcel, index) => (
              <div
                key={index}
                className="space-y-3 rounded-DEFAULT border border-border bg-slate-50/40 p-3"
              >
                {parcels.length > 1 ? (
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink">โฉนดที่ {index + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-8 px-2 text-xs text-destructive"
                      onClick={() => setParcels((prev) => prev.filter((_, i) => i !== index))}
                    >
                      ลบโฉนดนี้
                    </Button>
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id={`parcel-deed-${index}`} label="เลขที่โฉนด">
                    <Input
                      id={`parcel-deed-${index}`}
                      placeholder="เช่น 4303"
                      value={parcel.titleDeedNo}
                      onChange={(e) => updateParcel(index, { titleDeedNo: e.target.value })}
                    />
                  </Field>
                  <Field id={`parcel-tax-${index}`} label="ภาษี + ค่าธรรมเนียมการโอน (บาท)">
                    <MoneyInput
                      id={`parcel-tax-${index}`}
                      placeholder="0"
                      value={parcel.transferFeeTax}
                      onValueChange={(v) => updateParcel(index, { transferFeeTax: v })}
                    />
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-[1.5fr_1fr]">
                  <Field id={`parcel-owner-${index}`} label="ชื่อเจ้าของเดิม">
                    <Input
                      id={`parcel-owner-${index}`}
                      placeholder="เช่น นายพล มาดี"
                      value={parcel.previousOwner}
                      onChange={(e) => updateParcel(index, { previousOwner: e.target.value })}
                      required
                    />
                  </Field>
                  <Field id={`parcel-nickname-${index}`} label="ชื่อเล่น">
                    <Input
                      id={`parcel-nickname-${index}`}
                      placeholder="เช่น ลุงพล / ป้ากุล"
                      value={parcel.previousOwnerNickname}
                      onChange={(e) =>
                        updateParcel(index, { previousOwnerNickname: e.target.value })
                      }
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <Field id={`parcel-rai-${index}`} label="ไร่">
                    <MoneyInput
                      id={`parcel-rai-${index}`}
                      placeholder="0"
                      step="1"
                      className="min-w-0 px-2 sm:px-3"
                      value={parcel.areaRai}
                      onValueChange={(v) => updateParcel(index, { areaRai: v })}
                    />
                  </Field>
                  <Field id={`parcel-ngan-${index}`} label="งาน">
                    <MoneyInput
                      id={`parcel-ngan-${index}`}
                      placeholder="0"
                      step="1"
                      className="min-w-0 px-2 sm:px-3"
                      value={parcel.areaNgan}
                      onValueChange={(v) => updateParcel(index, { areaNgan: v })}
                    />
                  </Field>
                  <Field id={`parcel-sqwah-${index}`} label="ตารางวา">
                    <MoneyInput
                      id={`parcel-sqwah-${index}`}
                      placeholder="0"
                      className="min-w-0 px-2 sm:px-3"
                      value={parcel.areaSqWah}
                      onValueChange={(v) => updateParcel(index, { areaSqWah: v })}
                    />
                  </Field>
                </div>
              </div>
            ))}
          </div>

          {parcels.length > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-DEFAULT border border-sky-200 bg-sky-50/60 px-3 py-2 text-xs text-sky-900">
              <span>
                รวม {parcels.length} โฉนด · พื้นที่รวม{' '}
                <strong className="tabular-nums">
                  {formatLandArea(totalArea.areaRai, totalArea.areaNgan, totalArea.areaSqWah)}
                </strong>
              </span>
              <span className="tabular-nums">
                ภาษี+ค่าโอนรวม <strong>{formatMoney(totalTransferFeeTax)}</strong> บาท
              </span>
            </div>
          ) : null}
        </div>

        {/* Section 2: Project Zone, Location & Buyer */}
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            โครงการ ตำแหน่งที่ดิน และชื่อผู้ซื้อ
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="land-project-zone" label="โครงการ / สถานที่">
              <Select
                id="land-project-zone"
                value={projectZone}
                onChange={(e) => setProjectZone(e.target.value)}
              >
                <option value="">— ยังไม่ระบุโครงการ —</option>
                {LAND_PROJECT_ZONES.map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
                {projectZone && !(LAND_PROJECT_ZONES as readonly string[]).includes(projectZone) ? (
                  <option value={projectZone}>{projectZone}</option>
                ) : null}
              </Select>
            </Field>
            <Field id="land-buyer" label="ซื้อเป็นชื่อของใคร">
              <Input
                id="land-buyer"
                placeholder="เช่น บริษัท โกลเด้นโมล จำกัด"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="land-location"
              label="รายละเอียดตำแหน่งที่ดิน"
              hint="เช่น หมู่บ้าน/ซอย/จุดสังเกต (เว้นว่างได้)"
            >
              <Input
                id="land-location"
                placeholder="เช่น ติดถนนใหญ่ ใกล้วัด"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </Field>
            <Field id="land-map-url" label="ลิงก์พิกัด Google Maps" hint="วางลิงก์จาก Google Maps ได้เลย">
              <Input
                id="land-map-url"
                type="text"
                inputMode="url"
                placeholder="https://maps.app.goo.gl/..."
                value={mapUrl}
                onChange={(e) => setMapUrl(e.target.value)}
              />
            </Field>
          </div>
        </div>

        {/* Section 3: Price, Payment Channels & Deposit */}
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            ราคาซื้อ-ขาย ช่องทางชำระเงิน และเงินมัดจำ
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="land-price"
              label={parcels.length > 1 ? 'ราคาซื้อ-ขายรวม (บาท)' : 'ราคาซื้อ-ขาย (บาท)'}
            >
              <MoneyInput
                id="land-price"
                placeholder="0"
                value={purchasePrice}
                onValueChange={setPurchasePrice}
                required
              />
            </Field>
            <Field id="land-payment-date" label="วันที่ชำระเงิน">
              <Input
                id="land-payment-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="land-pay-cash" label="ชำระเงิน — เงินสด (บาท)">
              <MoneyInput
                id="land-pay-cash"
                placeholder="0"
                value={paymentCash}
                onValueChange={setPaymentCash}
              />
            </Field>
            <Field id="land-pay-transfer" label="ชำระเงิน — โอน (บาท)">
              <MoneyInput
                id="land-pay-transfer"
                placeholder="0"
                value={paymentTransfer}
                onValueChange={setPaymentTransfer}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="land-dep-cash"
              label="เงินมัดจำ — เงินสด (บาท)"
              error={depositExceedsPrice ? 'ราคามัดจำรวมต้องไม่เกินราคาซื้อขาย' : undefined}
            >
              <MoneyInput
                id="land-dep-cash"
                placeholder="0"
                value={depositCash}
                invalid={depositExceedsPrice}
                onValueChange={setDepositCash}
              />
            </Field>
            <Field id="land-dep-transfer" label="เงินมัดจำ — โอน (บาท)">
              <MoneyInput
                id="land-dep-transfer"
                placeholder="0"
                value={depositTransfer}
                invalid={depositExceedsPrice}
                onValueChange={setDepositTransfer}
              />
            </Field>
          </div>

          <div className="space-y-1.5 rounded-DEFAULT border border-border bg-slate-50 px-3 py-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted">รวมค่าใช้จ่าย (ราคาซื้อ-ขาย + ภาษี/ค่าโอน)</span>
              <span className="font-semibold tabular-nums text-ink">{formatMoney(totalExpense)} บาท</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>เงินมัดจำรวม {formatMoney(totalDeposit)} บาท</span>
              <span className="tabular-nums">
                ยอดคงเหลือวันโอน <strong className="text-ink">{formatMoney(remaining)}</strong> บาท
              </span>
            </div>
          </div>
        </div>

        {/* Section 4: Status & Schedule */}
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            สถานะขั้นตอนและหมายเหตุ
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="land-status" label="สถานะขั้นตอน">
              <Select
                id="land-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as LandDealStatus)}
              >
                {LAND_DEAL_STATUS_ORDER.map((st) => (
                  <option key={st} value={st}>
                    {LAND_DEAL_STATUS_LABEL[st]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="land-transfer-date" label="วันที่นัดโอน">
              <Input
                id="land-transfer-date"
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
              />
            </Field>
            <Field id="land-date" label="วันที่บันทึก">
              <Input
                id="land-date"
                type="date"
                value={dealDate}
                onChange={(e) => setDealDate(e.target.value)}
                required
              />
            </Field>
          </div>

          <Field id="land-notes" label="หมายเหตุ">
            <textarea
              id="land-notes"
              rows={2}
              placeholder="เช่น ราคาสองเจ้ารวมกัน หรือรายละเอียดเงื่อนไขเพิ่มเติม"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-DEFAULT border border-border bg-surface px-3 py-2.5 text-base sm:text-sm text-ink placeholder:text-muted transition-colors duration-200 focus:border-accent"
            />
          </Field>
        </div>

        {/* Section 5: Google Drive Documents */}
        <div className="border-t border-border pt-4">
          <LandDealDocumentsPanel
            deal={{
              projectZone,
              location,
              titleDeedNo: normalizedParcels.map((p) => p.titleDeedNo).filter(Boolean).join(', '),
              previousOwner: normalizedParcels.map((p) => p.previousOwner).filter(Boolean).join(', '),
            }}
            attachments={attachments}
            adminId={adminId}
            uploadedBy={uploadedBy}
            disabled={saving}
            onChange={(next) => setAttachments(next)}
          />
        </div>
      </form>
    </Modal>
  );
}
