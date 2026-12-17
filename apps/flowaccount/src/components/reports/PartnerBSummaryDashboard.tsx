import { FormEvent, useMemo, useState } from 'react';
import { ChevronRight, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { localTodayIso } from '../../lib/ledgerMonth';
import {
  buildPartnerBSettlementTable,
  formatGoldSaleLabels,
  formatSettlementMoney,
  formatSettlementTitles,
  type PartnerBReportData,
  type PartnerBSettlementConfig,
  type PartnerBSettlementIncomeItem,
} from '../../lib/partnerBReport';
import { newId } from '../../types';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';

export type PartnerBDetailTab = 'categories' | 'payroll' | 'fleet' | 'fuel' | 'print';

interface Props {
  report: PartnerBReportData;
  settlement?: PartnerBSettlementConfig;
  previewAsB?: boolean;
  saving?: boolean;
  onSelectTab: (tab: PartnerBDetailTab) => void;
  onSaveSettlement?: (next: PartnerBSettlementConfig) => Promise<void> | void;
}

interface IncomeDraft {
  id: string;
  date: string;
  labelTh: string;
  labelZh: string;
  amount: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export default function PartnerBSummaryDashboard({
  report,
  settlement,
  previewAsB = false,
  saving = false,
  onSelectTab,
  onSaveSettlement,
}: Props) {
  const table = useMemo(
    () => buildPartnerBSettlementTable(report, settlement),
    [report, settlement],
  );

  const [editOpen, setEditOpen] = useState(false);
  const [draftMeetingDate, setDraftMeetingDate] = useState(table.meetingDate);
  const [draftOpeningReserve, setDraftOpeningReserve] = useState('0');
  const [draftTeamBAdvance, setDraftTeamBAdvance] = useState('0');
  const [draftIncomes, setDraftIncomes] = useState<IncomeDraft[]>([]);

  const openEditor = () => {
    setDraftMeetingDate(table.meetingDate);
    setDraftOpeningReserve(
      settlement?.openingReserve != null ? String(settlement.openingReserve) : '0',
    );
    setDraftTeamBAdvance(
      settlement?.teamBAdvance != null ? String(settlement.teamBAdvance) : '0',
    );
    setDraftIncomes(
      (settlement?.incomes ?? []).map((item) => ({
        id: item.id,
        date: item.date ?? '',
        labelTh: item.labelTh,
        labelZh: item.labelZh,
        amount: String(item.amount),
      })),
    );
    setEditOpen(true);
  };

  const addIncomeRow = () => {
    const defaultDate = draftMeetingDate || localTodayIso();
    const labels = formatGoldSaleLabels(defaultDate);
    setDraftIncomes((prev) => [
      ...prev,
      {
        id: newId('pb-inc'),
        date: defaultDate,
        labelTh: labels.labelTh,
        labelZh: labels.labelZh,
        amount: '',
      },
    ]);
  };

  const updateIncomeDate = (index: number, nextDate: string) => {
    setDraftIncomes((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const isGoldDefault =
          !row.labelTh.trim() ||
          row.labelTh.trim().startsWith('ขายทอง') ||
          !row.labelZh.trim() ||
          row.labelZh.trim().startsWith('黄金销售');
        if (isGoldDefault && /^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
          const labels = formatGoldSaleLabels(nextDate);
          return { ...row, date: nextDate, labelTh: labels.labelTh, labelZh: labels.labelZh };
        }
        return { ...row, date: nextDate };
      }),
    );
  };

  const updateIncomeField = (
    index: number,
    field: 'labelTh' | 'labelZh' | 'amount',
    value: string,
  ) => {
    setDraftIncomes((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
  };

  const removeIncomeRow = (index: number) => {
    setDraftIncomes((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveSettlement) return;

    const parsedReserve = Number(draftOpeningReserve);
    const parsedAdvance = Number(draftTeamBAdvance);
    const cleanIncomes: PartnerBSettlementIncomeItem[] = [];

    for (const row of draftIncomes) {
      const amount = Number(row.amount);
      if (!Number.isFinite(amount) || amount < 0) continue;
      const fallbackLabels = formatGoldSaleLabels(row.date);
      const labelTh = row.labelTh.trim() || fallbackLabels.labelTh;
      const labelZh = row.labelZh.trim() || fallbackLabels.labelZh;
      cleanIncomes.push({
        id: row.id || newId('pb-inc'),
        ...(row.date && /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? { date: row.date } : {}),
        labelTh,
        labelZh,
        amount: round2(amount),
      });
    }

    const nextConfig: PartnerBSettlementConfig = {
      meetingDate: /^\d{4}-\d{2}-\d{2}$/.test(draftMeetingDate)
        ? draftMeetingDate
        : table.meetingDate,
      openingReserve: Number.isFinite(parsedReserve) ? round2(parsedReserve) : 0,
      incomes: cleanIncomes,
      teamBAdvance: Number.isFinite(parsedAdvance) && parsedAdvance >= 0 ? round2(parsedAdvance) : 0,
    };

    await onSaveSettlement(nextConfig);
    setEditOpen(false);
  };

  const previewTitles = useMemo(
    () => formatSettlementTitles(report.monthKey, report.daysCount, draftMeetingDate),
    [report.monthKey, report.daysCount, draftMeetingDate],
  );

  return (
    <section aria-label="แดชบอร์ดสรุปค่าใช้จ่ายร่วม" className="space-y-4 print:hidden">
      {!previewAsB ? (
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {onSaveSettlement ? (
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={openEditor}
              className="border-slate-300 bg-white text-slate-800 shadow-xs hover:border-slate-400 hover:bg-slate-50"
            >
              <Pencil size={15} aria-hidden />
              แก้ไขข้อมูลตารางสรุป
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            onClick={() => onSelectTab('print')}
            className="border-slate-300 bg-white text-slate-800 shadow-xs hover:border-slate-400 hover:bg-slate-50"
          >
            <FileText size={15} aria-hidden />
            เปิดใบรายงาน PDF
          </Button>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-300/90 bg-white shadow-md ring-1 ring-slate-900/5">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#B88928] via-[#DFB958] to-[#B88928]" aria-hidden />
        <div className="overflow-x-auto">
          <table
            aria-label="ตารางสรุปหัวข้อการประชุม"
            className="w-full min-w-[800px] border-collapse bg-white text-base text-slate-900 sm:text-[17px]"
          >
            <thead>
              <tr className="bg-[#16263E] text-white">
                <th
                  colSpan={5}
                  className="px-6 pt-5 pb-1.5 text-center text-xl font-bold tracking-tight text-white sm:text-2xl"
                >
                  {table.titleTh}
                </th>
              </tr>
              <tr className="bg-[#16263E] text-slate-200">
                <th
                  colSpan={5}
                  className="border-b-2 border-[#C69B38]/80 px-6 pt-1 pb-5 text-center text-base font-medium tracking-wide text-slate-200 sm:text-lg"
                >
                  {table.titleZh}
                </th>
              </tr>
              <tr className="border-b-2 border-[#16263E]/25 bg-slate-100/95 text-slate-900">
                <th
                  scope="col"
                  className="w-[27%] border-r border-slate-200 px-5 py-3.5 text-left font-bold"
                >
                  <span className="block text-base text-slate-900">รายการ</span>{' '}
                  <span className="mt-0.5 block whitespace-nowrap text-xs font-medium text-slate-500 sm:text-sm">
                    (泰文 / 项目)
                  </span>
                </th>
                <th
                  scope="col"
                  className="w-[25%] border-r border-slate-200 px-5 py-3.5 text-left font-bold"
                >
                  <span className="block text-base text-slate-900">清单</span>{' '}
                  <span className="mt-0.5 block whitespace-nowrap text-xs font-medium text-slate-500 sm:text-sm">
                    (中文 / 项目清单)
                  </span>
                </th>
                <th
                  scope="col"
                  className="w-[16%] border-r border-slate-200 px-4 py-3.5 text-right font-bold"
                >
                  <span className="block whitespace-nowrap text-base text-emerald-800">
                    รับ (บาท)
                  </span>{' '}
                  <span className="mt-0.5 block whitespace-nowrap text-xs font-medium text-emerald-700/80 sm:text-sm">
                    (收入/泰铢)
                  </span>
                </th>
                <th
                  scope="col"
                  className="w-[16%] border-r border-slate-200 px-4 py-3.5 text-right font-bold"
                >
                  <span className="block whitespace-nowrap text-base text-rose-800">
                    จ่าย (บาท)
                  </span>{' '}
                  <span className="mt-0.5 block whitespace-nowrap text-xs font-medium text-rose-700/80 sm:text-sm">
                    (支出/泰铢)
                  </span>
                </th>
                <th
                  scope="col"
                  className="w-[16%] bg-slate-200/55 px-5 py-3.5 text-right font-bold"
                >
                  <span className="block whitespace-nowrap text-base text-[#16263E]">
                    คงเหลือ (บาท)
                  </span>{' '}
                  <span className="mt-0.5 block whitespace-nowrap text-xs font-medium text-slate-600 sm:text-sm">
                    (余额/泰铢)
                  </span>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200/90">
              {table.rows.map((row, idx) => {
                const isOpening = row.kind === 'opening';
                const isIncome = row.kind === 'income';
                const isClickable = Boolean(row.targetTab);

                const rowBgClass = isOpening
                  ? 'bg-[#FBF7EC]/90'
                  : isIncome
                    ? 'bg-emerald-50/55'
                    : isClickable
                      ? idx % 2 === 0
                        ? 'bg-white hover:bg-sky-50/60 transition-colors'
                        : 'bg-slate-50/50 hover:bg-sky-50/60 transition-colors'
                      : 'bg-white';

                const balanceColorClass =
                  row.balance < 0
                    ? 'text-rose-700'
                    : isIncome
                      ? 'text-emerald-800'
                      : 'text-[#16263E]';

                return (
                  <tr key={row.id} className={rowBgClass}>
                    <td className="border-r border-slate-200/80 px-5 py-3.5 text-left text-slate-900">
                      {row.targetTab ? (
                        <button
                          type="button"
                          onClick={() => onSelectTab(row.targetTab!)}
                          className="group flex w-full cursor-pointer items-center justify-between gap-2 text-left font-medium text-slate-900 transition-colors hover:text-[#16263E] focus-visible:outline-none focus-visible:underline"
                        >
                          <span className="group-hover:underline">{row.labelTh}</span>
                          <ChevronRight
                            size={16}
                            aria-hidden
                            className="shrink-0 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-[#16263E]"
                          />
                        </button>
                      ) : (
                        <span className={isOpening || isIncome ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}>
                          {row.labelTh}
                        </span>
                      )}
                    </td>
                    <td className="border-r border-slate-200/80 px-5 py-3.5 text-left font-normal text-slate-600">
                      {row.labelZh}
                    </td>
                    <td className="border-r border-slate-200/80 px-4 py-3.5 text-right font-semibold tabular-nums text-emerald-700">
                      {row.income != null ? formatSettlementMoney(row.income) : ''}
                    </td>
                    <td className="border-r border-slate-200/80 px-4 py-3.5 text-right font-medium tabular-nums text-slate-800">
                      {row.expense != null ? formatSettlementMoney(row.expense) : ''}
                    </td>
                    <td
                      className={`bg-slate-50/50 px-5 py-3.5 text-right font-semibold tabular-nums ${balanceColorClass}`}
                    >
                      {formatSettlementMoney(row.balance)}
                    </td>
                  </tr>
                );
              })}
            </tbody>

            <tfoot>
              <tr className="border-t-2 border-[#16263E] bg-[#F3F6FA] text-slate-950">
                <td className="border-r border-slate-300/80 px-5 py-4 text-left text-lg font-extrabold text-[#16263E]">
                  รวมทั้งสิ้น (合计)
                </td>
                <td className="border-r border-slate-300/80 px-5 py-4 text-left text-base font-bold text-slate-700 sm:text-lg">
                  合计 (总计)
                </td>
                <td className="border-r border-slate-300/80 px-4 py-4 text-right text-lg font-extrabold tabular-nums text-emerald-800 sm:text-xl">
                  {formatSettlementMoney(table.totalIncome)}
                </td>
                <td className="border-r border-slate-300/80 px-4 py-4 text-right text-lg font-extrabold tabular-nums text-rose-800 sm:text-xl">
                  {formatSettlementMoney(table.totalExpense)}
                </td>
                <td
                  className={`px-5 py-4 text-right text-lg font-extrabold tabular-nums sm:text-xl ${
                    table.endingBalance < 0
                      ? 'bg-rose-50 text-rose-800'
                      : 'bg-[#FBF7EC] text-[#16263E]'
                  }`}
                >
                  {formatSettlementMoney(table.endingBalance)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <Modal
        open={editOpen}
        title="แก้ไขข้อมูลตารางสรุปการประชุม"
        onClose={() => setEditOpen(false)}
        size="lg"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" form="partner-b-settlement-form" disabled={saving}>
              บันทึกข้อมูลตารางสรุป
            </Button>
          </>
        }
      >
        <form id="partner-b-settlement-form" onSubmit={handleSubmit} className="space-y-5">
          <div className="rounded-lg border border-border bg-slate-50 p-3 text-sm text-ink">
            <p className="font-semibold">{previewTitles.titleTh}</p>
            <p className="mt-0.5 text-muted">{previewTitles.titleZh}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="วันที่ประชุม" id="pb-settlement-meeting-date">
              <Input
                id="pb-settlement-meeting-date"
                type="date"
                value={draftMeetingDate}
                onChange={(e) => setDraftMeetingDate(e.target.value)}
              />
            </Field>
            <Field label="เงินที่กันส่วนกลางไว้ (บาท)" id="pb-settlement-opening-reserve">
              <Input
                id="pb-settlement-opening-reserve"
                type="number"
                step="0.01"
                value={draftOpeningReserve}
                onChange={(e) => setDraftOpeningReserve(e.target.value)}
              />
            </Field>
            <Field label="ทีมบีสำรองจ่าย (บาท)" id="pb-settlement-team-b-advance">
              <Input
                id="pb-settlement-team-b-advance"
                type="number"
                step="0.01"
                min="0"
                value={draftTeamBAdvance}
                onChange={(e) => setDraftTeamBAdvance(e.target.value)}
              />
            </Field>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink">รายการรับ (เช่น ขายทอง)</h3>
                <p className="text-xs text-muted">
                  ระบุวันที่และยอดรับ ระบบจะสร้างข้อความภาษาไทยและจีนให้อัตโนมัติ
                </p>
              </div>
              <Button type="button" variant="secondary" onClick={addIncomeRow}>
                <Plus size={15} aria-hidden />
                เพิ่มรายรับ
              </Button>
            </div>

            {draftIncomes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-3 text-center text-sm text-muted">
                ยังไม่มีรายการรับ กดปุ่ม &ldquo;เพิ่มรายรับ&rdquo; เพื่อเพิ่มรายการขายทองหรือรายรับอื่น
              </p>
            ) : (
              <div className="space-y-3">
                {draftIncomes.map((row, idx) => (
                  <div
                    key={row.id}
                    className="space-y-3 rounded-lg border border-border bg-white p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-muted">
                        รายรับรายการที่ {idx + 1}
                      </span>
                      <button
                        type="button"
                        aria-label={`ลบรายรับ #${idx + 1}`}
                        onClick={() => removeIncomeRow(idx)}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-destructive hover:underline"
                      >
                        <Trash2 size={14} aria-hidden />
                        ลบ
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label={`วันที่รายรับ #${idx + 1}`} id={`pb-inc-date-${idx}`}>
                        <Input
                          id={`pb-inc-date-${idx}`}
                          type="date"
                          value={row.date}
                          onChange={(e) => updateIncomeDate(idx, e.target.value)}
                        />
                      </Field>
                      <Field
                        label={`จำนวนเงินรายรับ #${idx + 1} (บาท)`}
                        id={`pb-inc-amount-${idx}`}
                      >
                        <Input
                          id={`pb-inc-amount-${idx}`}
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.amount}
                          onChange={(e) => updateIncomeField(idx, 'amount', e.target.value)}
                        />
                      </Field>
                      <Field label={`รายการ (ไทย) #${idx + 1}`} id={`pb-inc-th-${idx}`}>
                        <Input
                          id={`pb-inc-th-${idx}`}
                          type="text"
                          value={row.labelTh}
                          onChange={(e) => updateIncomeField(idx, 'labelTh', e.target.value)}
                        />
                      </Field>
                      <Field label={`รายการ (จีน) #${idx + 1}`} id={`pb-inc-zh-${idx}`}>
                        <Input
                          id={`pb-inc-zh-${idx}`}
                          type="text"
                          value={row.labelZh}
                          onChange={(e) => updateIncomeField(idx, 'labelZh', e.target.value)}
                        />
                      </Field>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </Modal>
    </section>
  );
}
