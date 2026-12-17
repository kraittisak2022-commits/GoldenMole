import { useMemo, useState, type ReactNode } from 'react';
import { FileText, Printer, Truck, Users } from 'lucide-react';
import { useAutoChineseTranslations } from '../../data/partnerBTranslate';
import { formatMonthLabel, formatThaiShortDate } from '../../lib/ledgerMonth';
import type { PartnerBCategoryGroup, PartnerBReportData } from '../../lib/partnerBReport';
import { formatChineseMonthLabel, resolvePartnerBZh } from '../../lib/partnerBTranslate';
import { daysInMonth } from '../../lib/workSchedule';
import { formatMoney } from '../../types';
import Button from '../ui/Button';
import Card from '../ui/Card';
import PartnerBDailyPayrollScheduleTable from './PartnerBDailyPayrollScheduleTable';
import PartnerBFleetWorkScheduleTable from './PartnerBFleetWorkScheduleTable';

export type PartnerBPrintSheetMode = 'main' | 'payroll-landscape' | 'fleet-landscape';
export type PartnerBPrintOrientation = 'portrait' | 'landscape';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Bilingual table header cell content: bold Chinese on top, Thai caption slightly smaller below.
 */
function ThZhLabel({ zh, th }: { zh: string; th: string }) {
  return (
    <>
      <span
        data-lang="zh"
        className="block text-xl font-extrabold leading-tight text-black sm:text-2xl print:text-xl"
      >
        {zh}
      </span>
      <span
        data-lang="th"
        className="mt-0.5 block text-base font-normal leading-tight text-black sm:text-lg print:text-base"
      >
        {th}
      </span>
    </>
  );
}

/**
 * Bilingual body/footer cell content: Chinese on top, Thai caption slightly smaller below.
 * Uses `font-medium` / `font-normal` so body text respects strict report weight rules.
 */
function CellZhTh({ zh, th }: { zh?: string; th: string }) {
  if (!zh) {
    return (
      <span
        data-lang="th"
        className="block text-base font-normal leading-tight text-black sm:text-lg print:text-base"
      >
        {th}
      </span>
    );
  }
  return (
    <>
      <span
        data-lang="zh"
        className="block text-xl font-medium leading-snug text-black sm:text-2xl print:text-xl"
      >
        {zh}
      </span>
      <span
        data-lang="th"
        className="mt-0.5 block text-base font-normal leading-tight text-black sm:text-lg print:text-base"
      >
        {th}
      </span>
    </>
  );
}

function A4PageSheet({
  pageNumber,
  dense = false,
  children,
}: {
  pageNumber: number;
  dense?: boolean;
  children: ReactNode;
}) {
  const breakCls = pageNumber > 1 ? ' report-page-break' : '';
  const denseCls = dense ? ' report-a4-page-dense' : '';
  return (
    <div
      data-a4-page={pageNumber}
      className={`report-a4-page${breakCls}${denseCls} bg-white text-black`}
    >
      {children}
    </div>
  );
}

interface Props {
  report: PartnerBReportData;
  printedAtLabel?: string;
  printedBy?: string;
  onPrint?: () => void;
}

export default function PartnerBReportSheet({ report, onPrint }: Props) {
  const [sheetMode, setSheetMode] = useState<PartnerBPrintSheetMode>('main');
  const [orientation, setOrientation] = useState<PartnerBPrintOrientation>('landscape');
  const { monthKey, payroll, fleet, fuel, general, totals } = report;
  const lastDay = daysInMonth(monthKey) || 30;
  const monthLabel = formatMonthLabel(monthKey);
  const monthLabelZh = formatChineseMonthLabel(monthKey);

  const activeMonthlyStaff = payroll.monthlyStaff.filter((r) => r.included);
  const monthlyStaffTotal = round2(
    activeMonthlyStaff.reduce((sum, emp) => sum + emp.reportedAmount, 0),
  );
  const activeDailyWorkers = payroll.dailyWorkers.filter((r) => r.included);
  const half1Daily = activeDailyWorkers.filter((w) => w.half === '1-15');
  const half2Daily = activeDailyWorkers.filter((w) => w.half === '16-end');
  const customDaily = activeDailyWorkers.filter((w) => w.half === 'custom');
  const half1DailyTotal = round2(half1Daily.reduce((sum, w) => sum + w.reportedAmount, 0));
  const half2DailyTotal = round2(half2Daily.reduce((sum, w) => sum + w.reportedAmount, 0));
  const customDailyTotal = round2(customDaily.reduce((sum, w) => sum + w.reportedAmount, 0));
  const dailyWorkersTotal = round2(half1DailyTotal + half2DailyTotal + customDailyTotal);

  const activeExcavators = fleet.excavators.filter((r) => r.included);
  const excavatorsTotal = round2(activeExcavators.reduce((sum, m) => sum + m.reportedAmount, 0));
  const activeTrucks = fleet.trucks.filter((r) => r.included);
  const trucksTotal = round2(activeTrucks.reduce((sum, t) => sum + t.reportedAmount, 0));
  const scheduleVehicleCount =
    fleet.excavators.filter((m) => m.included && !m.custom && Object.keys(m.workDayCells).length > 0)
      .length +
    fleet.trucks.filter((t) => t.included && Object.keys(t.workDayCells).length > 0).length;

  const activeFuel = fuel.items.filter((r) => r.included);
  const activeCategoryGroups = general.categoryGroups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => i.included),
    }))
    .filter((g) => g.items.length > 0);

  const translatableTexts = useMemo(() => {
    const items: string[] = [];
    for (const emp of report.payroll.monthlyStaff) {
      if (emp.included && emp.position) items.push(emp.position);
    }
    for (const w of report.payroll.dailyWorkers) {
      if (w.included && w.half === 'custom' && w.name) items.push(w.name);
    }
    for (const m of report.fleet.excavators) {
      if (m.included && m.machineName) items.push(m.machineName);
    }
    for (const t of report.fleet.trucks) {
      if (t.included && t.truckName) items.push(t.truckName);
      if (t.included && t.truckType) items.push(t.truckType);
    }
    for (const f of report.fuel.items) {
      if (f.included && f.description) items.push(f.description);
    }
    for (const g of report.general.categoryGroups) {
      const includedItems = g.items.filter((i) => i.included);
      if (includedItems.length === 0) continue;
      if (g.categoryName) items.push(g.categoryName);
      for (const it of includedItems) {
        if (it.reportedDescription) items.push(it.reportedDescription);
      }
    }
    return items;
  }, [report]);

  const zhCache = useAutoChineseTranslations(translatableTexts);
  const zhOf = (raw: string) => resolvePartnerBZh(raw, zhCache);

  const isPortrait = orientation === 'portrait';
  const pageMargin = sheetMode === 'main' ? '8mm 10mm' : '6mm';
  const pageCss = `@media print { @page { size: A4 ${orientation}; margin: ${pageMargin}; } }`;

  // Smart A4 pagination plan so every table stays intact on a single A4 page when printed
  const paginationPlan = useMemo(() => {
    const maxRowUnits = isPortrait ? 18 : 10;
    const denseRowThreshold = isPortrait ? 15 : 9;

    const monthlyRows = report.payroll.monthlyStaff.filter((r) => r.included);
    const dailyRows = report.payroll.dailyWorkers.filter((r) => r.included);
    const dailySummaryRows =
      (dailyRows.some((w) => w.half === '1-15') ? 1 : 0) +
      (dailyRows.some((w) => w.half === '16-end') ? 1 : 0) +
      (dailyRows.some((w) => w.half === 'custom') ? 1 : 0);

    const s1MonthlyCost = monthlyRows.length > 0 ? monthlyRows.length + 2.5 : 0;
    const s1DailyCost = dailyRows.length > 0 ? dailySummaryRows + 2.5 : 0;
    const splitSection1 =
      monthlyRows.length > 0 &&
      dailyRows.length > 0 &&
      s1MonthlyCost + s1DailyCost + 1.5 > maxRowUnits;

    const excRows = report.fleet.excavators.filter((r) => r.included);
    const trkRows = report.fleet.trucks.filter((r) => r.included);
    const s2ExcCost = excRows.length > 0 ? excRows.length + 2.5 : 0;
    const s2TrkCost = trkRows.length > 0 ? trkRows.length + 2.5 : 0;
    const splitSection2 =
      excRows.length > 0 && trkRows.length > 0 && s2ExcCost + s2TrkCost + 1.5 > maxRowUnits;

    const fuelRows = report.fuel.items.filter((r) => r.included);

    const catGroups = report.general.categoryGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.included),
      }))
      .filter((g) => g.items.length > 0);

    const section4Buckets: Array<{
      entries: Array<{ group: PartnerBCategoryGroup; gIdx: number }>;
      usedUnits: number;
      dense: boolean;
    }> = [];

    if (catGroups.length === 0) {
      section4Buckets.push({ entries: [], usedUnits: 2.5, dense: false });
    } else {
      let currentEntries: Array<{ group: PartnerBCategoryGroup; gIdx: number }> = [];
      let currentUsed = 1.2; // Section 4 heading on first bucket

      catGroups.forEach((group, gIdx) => {
        const groupCost = group.items.length + 2.6;
        if (currentEntries.length > 0 && currentUsed + groupCost > maxRowUnits) {
          const totalRowsInBucket = currentEntries.reduce((s, e) => s + e.group.items.length, 0);
          section4Buckets.push({
            entries: currentEntries,
            usedUnits: currentUsed,
            dense: totalRowsInBucket > denseRowThreshold,
          });
          currentEntries = [{ group, gIdx }];
          currentUsed = groupCost;
        } else {
          currentEntries.push({ group, gIdx });
          currentUsed += groupCost;
        }
      });

      if (currentEntries.length > 0) {
        const totalRowsInBucket = currentEntries.reduce((s, e) => s + e.group.items.length, 0);
        section4Buckets.push({
          entries: currentEntries,
          usedUnits: currentUsed,
          dense: totalRowsInBucket > denseRowThreshold,
        });
      }
    }

    let cursor = 1;
    const execPage = cursor++;
    const s1PageA = cursor++;
    const s1PageB = splitSection1 ? cursor++ : s1PageA;
    const s2PageA = cursor++;
    const s2PageB = splitSection2 ? cursor++ : s2PageA;
    const s3Page = cursor++;
    const s4PageNumbers = section4Buckets.map(() => cursor++);
    const totalPages = cursor - 1;

    return {
      denseRowThreshold,
      execPage,
      splitSection1,
      s1PageA,
      s1PageB,
      s1DenseA: monthlyRows.length > denseRowThreshold,
      splitSection2,
      s2PageA,
      s2PageB,
      s2DenseA: excRows.length > denseRowThreshold,
      s2DenseB: trkRows.length > denseRowThreshold,
      s3Page,
      s3Dense: fuelRows.length > denseRowThreshold,
      section4Buckets,
      s4PageNumbers,
      totalPages,
    };
  }, [report, isPortrait]);

  const handlePrint = () => {
    if (onPrint) {
      onPrint();
    } else {
      window.print();
    }
  };

  const renderMonthlyStaffBlock = () => (
    <div className="report-table-block space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
        <p
          data-lang="zh"
          className="text-2xl font-extrabold leading-tight text-black sm:text-3xl print:text-2xl"
        >
          1.1 月薪正式员工（{activeMonthlyStaff.length} 人）
        </p>
        <h4
          data-lang="th"
          className="text-lg font-normal leading-tight text-black sm:text-xl print:text-lg"
        >
          1.1 พนักงานประจำรายเดือน ({activeMonthlyStaff.length} คน)
        </h4>
      </div>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-full border-collapse border-2 border-black bg-white text-left text-lg text-black print:text-base">
          <thead className="border-b-2 border-black bg-white font-bold text-black">
            <tr>
              <th className="border border-black px-3.5 py-3">
                <ThZhLabel zh="员工姓名" th="ชื่อพนักงาน" />
              </th>
              <th className="border border-black px-3.5 py-3">
                <ThZhLabel zh="职位" th="ตำแหน่ง" />
              </th>
              <th className="border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="薪资合计 (泰铢)" th="รวมเงินได้ (บาท)" />
              </th>
            </tr>
          </thead>
          <tbody>
            {activeMonthlyStaff.map((emp) => (
              <tr key={emp.itemKey} className="bg-white">
                <td className="border border-black px-3.5 py-3 text-black">
                  <span
                    data-lang="th"
                    className="block text-base font-normal text-black sm:text-lg print:text-base"
                  >
                    {emp.name}
                  </span>
                </td>
                <td className="border border-black px-3.5 py-3 text-black">
                  <CellZhTh zh={zhOf(emp.position)} th={emp.position} />
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(emp.reportedAmount)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-black bg-white text-black">
              <td className="border border-black px-3.5 py-3 text-black" colSpan={2}>
                <CellZhTh
                  zh={`月薪正式员工小计（${activeMonthlyStaff.length} 人）`}
                  th={`รวมพนักงานประจำรายเดือน (${activeMonthlyStaff.length} คน)`}
                />
              </td>
              <td
                data-report-total="true"
                className="border border-black px-3.5 py-3 text-right text-lg font-bold tabular-nums text-red-600 sm:text-xl print:text-lg"
              >
                {formatMoney(monthlyStaffTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  const renderDailySummaryBlock = () => (
    <div className="report-table-block space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
        <p
          data-lang="zh"
          className="text-2xl font-extrabold leading-tight text-black sm:text-3xl print:text-2xl"
        >
          1.2 日薪劳务汇总
        </p>
        <h4
          data-lang="th"
          className="text-lg font-normal leading-tight text-black sm:text-xl print:text-lg"
        >
          1.2 สรุปค่าแรง
        </h4>
      </div>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-full border-collapse border-2 border-black bg-white text-left text-lg text-black print:text-base">
          <thead className="border-b-2 border-black bg-white font-bold text-black">
            <tr>
              <th className="border border-black px-3.5 py-3">
                <ThZhLabel zh="期间 / 项目" th="งวด / รายการ" />
              </th>
              <th className="w-52 border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="合计 (泰铢)" th="ยอดรวม (บาท)" />
              </th>
            </tr>
          </thead>
          <tbody>
            {half1Daily.length > 0 ? (
              <tr className="bg-white">
                <td className="border border-black px-3.5 py-3 text-black">
                  <CellZhTh zh="第1期 (1–15日)" th="งวด 1 (วันที่ 1–15)" />
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(half1DailyTotal)}
                </td>
              </tr>
            ) : null}
            {half2Daily.length > 0 ? (
              <tr className="bg-white">
                <td className="border border-black px-3.5 py-3 text-black">
                  <CellZhTh
                    zh={`第2期 (16–${lastDay}日)`}
                    th={`งวด 2 (วันที่ 16–${lastDay})`}
                  />
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(half2DailyTotal)}
                </td>
              </tr>
            ) : null}
            {customDaily.length > 0 ? (
              <tr className="bg-white">
                <td className="border border-black px-3.5 py-3 text-black">
                  <CellZhTh zh="其他人工项目" th="รายการคนงานเพิ่มเติม" />
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(customDailyTotal)}
                </td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-black bg-white text-black">
              <td className="border border-black px-3.5 py-3 text-black">
                <CellZhTh zh="合计" th="รวม" />
              </td>
              <td
                data-report-total="true"
                className="border border-black px-3.5 py-3 text-right text-lg font-bold tabular-nums text-red-600 sm:text-xl print:text-lg"
              >
                {formatMoney(dailyWorkersTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  const renderPayrollBottomTotal = () => (
    <div
      data-testid="section-bottom-total-1"
      className="print-avoid-break flex flex-wrap items-baseline justify-end gap-3 bg-white pt-1 text-black"
    >
      <div className="flex flex-wrap items-baseline justify-end gap-x-3 gap-y-1 text-right tabular-nums text-black">
        <span className="text-2xl text-black sm:text-3xl print:text-2xl">
          <span data-lang="zh" className="text-2xl sm:text-3xl print:text-2xl">
            合计
          </span>{' '}
          <span data-report-total="true" className="font-bold text-red-600">
            {formatMoney(payroll.reportedTotal)}
          </span>{' '}
          <span data-lang="zh" className="text-2xl sm:text-3xl print:text-2xl">
            泰铢
          </span>
        </span>
        <span data-lang="th" className="text-lg font-normal text-black sm:text-xl print:text-lg">
          ยอดรวม {formatMoney(payroll.reportedTotal)} บาท
        </span>
      </div>
    </div>
  );

  const renderExcavatorsBlock = () => (
    <div className="report-table-block space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
        <p
          data-lang="zh"
          className="text-2xl font-extrabold leading-tight text-black sm:text-3xl print:text-2xl"
        >
          2.1 挖掘机
        </p>
        <h4
          data-lang="th"
          className="text-lg font-normal leading-tight text-black sm:text-xl print:text-lg"
        >
          2.1 รถแมคโคร
        </h4>
      </div>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-full border-collapse border-2 border-black bg-white text-left text-lg text-black print:text-base">
          <thead className="border-b-2 border-black bg-white font-bold text-black">
            <tr>
              <th className="border border-black px-3.5 py-3">
                <ThZhLabel zh="机械 / 项目" th="เครื่องจักร / รายการ" />
              </th>
              <th className="border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="出勤天数" th="วันทำงาน" />
              </th>
              <th className="border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="日租金" th="เรท/วัน" />
              </th>
              <th className="border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="合计 (泰铢)" th="ยอดรวม (บาท)" />
              </th>
            </tr>
          </thead>
          <tbody>
            {activeExcavators.map((m) => (
              <tr key={m.itemKey} className="bg-white">
                <td className="border border-black px-3.5 py-3 text-black">
                  <CellZhTh zh={zhOf(m.machineName)} th={m.machineName} />
                </td>
                <td className="border border-black px-3.5 py-3 text-right tabular-nums text-black">
                  <CellZhTh
                    zh={`${formatMoney(m.reportedDays)} 天`}
                    th={`${formatMoney(m.reportedDays)} วัน`}
                  />
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(m.reportedUnitRate)}
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(m.reportedAmount)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-black bg-white text-black">
              <td className="border border-black px-3.5 py-3 text-black" colSpan={3}>
                <CellZhTh
                  zh={`挖掘机小计（${activeExcavators.length} 项）`}
                  th={`รวมรถแมคโคร (${activeExcavators.length} รายการ)`}
                />
              </td>
              <td
                data-report-total="true"
                className="border border-black px-3.5 py-3 text-right text-lg font-bold tabular-nums text-red-600 sm:text-xl print:text-lg"
              >
                {formatMoney(excavatorsTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  const renderTrucksBlock = () => (
    <div className="report-table-block space-y-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
        <p
          data-lang="zh"
          className="text-2xl font-extrabold leading-tight text-black sm:text-3xl print:text-2xl"
        >
          2.2 卡车
        </p>
        <h4
          data-lang="th"
          className="text-lg font-normal leading-tight text-black sm:text-xl print:text-lg"
        >
          2.2 รถบรรทุก
        </h4>
      </div>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-full border-collapse border-2 border-black bg-white text-left text-lg text-black print:text-base">
          <thead className="border-b-2 border-black bg-white font-bold text-black">
            <tr>
              <th className="border border-black px-3.5 py-3">
                <ThZhLabel zh="车辆名称" th="ชื่อรถ" />
              </th>
              <th className="border border-black px-3.5 py-3">
                <ThZhLabel zh="车型" th="ประเภท" />
              </th>
              <th className="border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="出勤天数" th="วันทำงาน" />
              </th>
              <th className="border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="日租金" th="เรท/วัน" />
              </th>
              <th className="border border-black px-3.5 py-3 text-right">
                <ThZhLabel zh="合计 (泰铢)" th="ยอดรวม (บาท)" />
              </th>
            </tr>
          </thead>
          <tbody>
            {activeTrucks.map((t) => (
              <tr key={t.itemKey} className="bg-white">
                <td className="border border-black px-3.5 py-3 text-black">
                  <CellZhTh zh={zhOf(t.truckName)} th={t.truckName} />
                </td>
                <td className="border border-black px-3.5 py-3 text-black">
                  <CellZhTh zh={zhOf(t.truckType)} th={t.truckType} />
                </td>
                <td className="border border-black px-3.5 py-3 text-right tabular-nums text-black">
                  <CellZhTh
                    zh={`${formatMoney(t.reportedDays)} 天`}
                    th={`${formatMoney(t.reportedDays)} วัน`}
                  />
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(t.reportedUnitRate)}
                </td>
                <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                  {formatMoney(t.reportedAmount)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-black bg-white text-black">
              <td className="border border-black px-3.5 py-3 text-black" colSpan={4}>
                <CellZhTh
                  zh={`卡车小计（${activeTrucks.length} 项）`}
                  th={`รวมรถบรรทุก (${activeTrucks.length} รายการ)`}
                />
              </td>
              <td
                data-report-total="true"
                className="border border-black px-3.5 py-3 text-right text-lg font-bold tabular-nums text-red-600 sm:text-xl print:text-lg"
              >
                {formatMoney(trucksTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  const renderFleetBottomTotal = () => (
    <div
      data-testid="section-bottom-total-2"
      className="print-avoid-break flex flex-wrap items-baseline justify-end gap-3 bg-white pt-1 text-black"
    >
      <div className="flex flex-wrap items-baseline justify-end gap-x-3 gap-y-1 text-right tabular-nums text-black">
        <span className="text-2xl text-black sm:text-3xl print:text-2xl">
          <span data-lang="zh" className="text-2xl sm:text-3xl print:text-2xl">
            合计
          </span>{' '}
          <span data-report-total="true" className="font-bold text-red-600">
            {formatMoney(fleet.reportedTotal)}
          </span>{' '}
          <span data-lang="zh" className="text-2xl sm:text-3xl print:text-2xl">
            泰铢
          </span>
        </span>
        <span data-lang="th" className="text-lg font-normal text-black sm:text-xl print:text-lg">
          ยอดรวม {formatMoney(fleet.reportedTotal)} บาท
        </span>
      </div>
    </div>
  );

  const renderCategoryGroupBlock = (group: PartnerBCategoryGroup, gIdx: number) => {
    const categoryZh = zhOf(group.categoryName);
    return (
      <div key={group.categoryId} className="report-table-block space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
          <p
            data-lang="zh"
            className="text-xl font-extrabold leading-tight text-black sm:text-2xl print:text-xl"
          >
            4.{gIdx + 1} 类别：{categoryZh || group.categoryName}（{group.items.length} 项）
          </p>
          <h4
            data-lang="th"
            className="text-lg font-normal leading-tight text-black sm:text-xl print:text-lg"
          >
            4.{gIdx + 1} หมวด: {group.categoryName} ({group.items.length} รายการ)
          </h4>
        </div>

        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-full border-collapse border-2 border-black bg-white text-left text-lg text-black print:text-base">
            <thead className="border-b-2 border-black bg-white font-bold text-black">
              <tr>
                <th className="w-32 border border-black px-3.5 py-3">
                  <ThZhLabel zh="日期" th="วันที่" />
                </th>
                <th className="border border-black px-3.5 py-3">
                  <ThZhLabel zh="项目明细" th="รายการ" />
                </th>
                <th className="w-32 border border-black px-3.5 py-3 text-right">
                  <ThZhLabel zh="数量" th="จำนวน" />
                </th>
                <th className="w-48 border border-black px-3.5 py-3 text-right">
                  <ThZhLabel zh="合计 (泰铢)" th="ยอดรวม (บาท)" />
                </th>
              </tr>
            </thead>
            <tbody>
              {group.items.map((item) => (
                <tr key={item.itemKey} className="bg-white">
                  <td className="whitespace-nowrap border border-black px-3.5 py-3 text-base tabular-nums text-black sm:text-lg print:text-base">
                    {formatThaiShortDate(item.date)}
                  </td>
                  <td className="border border-black px-3.5 py-3 text-black">
                    <CellZhTh zh={zhOf(item.reportedDescription)} th={item.reportedDescription} />
                  </td>
                  <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                    {formatMoney(item.reportedQuantity)}
                  </td>
                  <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                    {formatMoney(item.reportedAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-black bg-white text-black">
                <td className="border border-black px-3.5 py-3 text-black" colSpan={3}>
                  <CellZhTh zh="合计" th="รวม" />
                </td>
                <td
                  data-report-total="true"
                  className="border border-black px-3.5 py-3 text-right text-lg font-bold tabular-nums text-red-600 sm:text-xl print:text-lg"
                >
                  {formatMoney(group.reportedTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 print:space-y-0">
      <style data-partner-b-page-size={orientation}>{pageCss}</style>

      {/* Print Sheet Mode Selector (Hidden in Print) */}
      <Card className="space-y-3 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="เลือกชุดเอกสารสำหรับพิมพ์ PDF"
            className="flex flex-wrap items-center gap-2"
          >
            <Button
              type="button"
              variant={sheetMode === 'main' ? 'primary' : 'secondary'}
              aria-pressed={sheetMode === 'main'}
              onClick={() => setSheetMode('main')}
            >
              <FileText size={15} aria-hidden />
              รายงานหลัก
            </Button>
            <Button
              type="button"
              variant={sheetMode === 'payroll-landscape' ? 'primary' : 'secondary'}
              aria-pressed={sheetMode === 'payroll-landscape'}
              onClick={() => setSheetMode('payroll-landscape')}
            >
              <Users size={15} aria-hidden />
              ตารางคนงานรายวัน
              {activeDailyWorkers.length > 0 ? ` (${activeDailyWorkers.length})` : ''}
            </Button>
            <Button
              type="button"
              variant={sheetMode === 'fleet-landscape' ? 'primary' : 'secondary'}
              aria-pressed={sheetMode === 'fleet-landscape'}
              onClick={() => setSheetMode('fleet-landscape')}
            >
              <Truck size={15} aria-hidden />
              ตารางการทำงานของรถ
              {scheduleVehicleCount > 0 ? ` (${scheduleVehicleCount})` : ''}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="เลือกแนวกระดาษสำหรับพิมพ์"
              className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                aria-pressed={isPortrait}
                onClick={() => setOrientation('portrait')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isPortrait ? 'bg-accent text-white shadow-sm' : 'text-slate-700 hover:text-ink'
                }`}
              >
                <span
                  className="inline-block h-3.5 w-2.5 rounded-[2px] border-[1.5px] border-current"
                  aria-hidden
                />
                แนวตั้ง (A4)
              </button>
              <button
                type="button"
                aria-pressed={!isPortrait}
                onClick={() => setOrientation('landscape')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  !isPortrait ? 'bg-accent text-white shadow-sm' : 'text-slate-700 hover:text-ink'
                }`}
              >
                <span
                  className="inline-block h-2.5 w-3.5 rounded-[2px] border-[1.5px] border-current"
                  aria-hidden
                />
                แนวนอน (A4)
              </button>
            </div>
            <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">
              2 ภาษา จีน + ไทย (แปลอัตโนมัติ)
            </span>
            {sheetMode === 'main' ? (
              <span className="rounded-full border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-900">
                แบ่งหน้า A4: {paginationPlan.totalPages} แผ่น
              </span>
            ) : null}
            <span className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-800">
              ขนาดพิมพ์: {isPortrait ? 'A4 แนวตั้ง' : 'A4 แนวนอน'}
            </span>
            <Button type="button" onClick={handlePrint}>
              <Printer size={15} aria-hidden />
              พิมพ์ชุดนี้ / บันทึก PDF
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted">
          จัดแบ่งเป็นแผ่นกระดาษ A4 แยกหน้าอัตโนมัติเพื่อให้แต่ละตารางอยู่ครบในหน้าเดียวไม่ถูกตัดกลางตารางเวลาพิมพ์ · เลือกได้ทั้งแนวตั้ง (A4) และแนวนอน (A4)
        </p>
      </Card>

      {/* SHEET 1: MAIN REPORT PAGINATED INTO DISTINCT A4 PAGES */}
      {sheetMode === 'main' ? (
        <article
          aria-label="รายงานสรุปค่าใช้จ่ายร่วมสำหรับฝั่ง B"
          className={
            isPortrait
              ? 'report-sheet report-sheet-bw report-sheet-main-portrait mx-auto w-full bg-white text-lg leading-relaxed text-black print:w-full print:max-w-none print:border-0 print:p-0 print:text-base'
              : 'report-sheet report-sheet-bw report-sheet-main-landscape mx-auto w-full bg-white text-lg leading-relaxed text-black print:w-full print:max-w-none print:border-0 print:p-0 print:text-lg'
          }
        >
          {/* A4 PAGE 1: Document Title + Executive Summary */}
          <A4PageSheet pageNumber={paginationPlan.execPage}>
            <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white text-black">
              <p
                data-lang="zh"
                className="text-4xl font-extrabold leading-tight tracking-tight text-black sm:text-[42px] print:text-4xl"
              >
                费用汇总报告
              </p>
              <h2
                data-lang="th"
                className="text-2xl font-normal leading-tight text-black sm:text-3xl print:text-2xl"
              >
                รายงานสรุปค่าใช้จ่าย
              </h2>
            </header>

            <section className="mt-5 space-y-4">
              <div className="print-avoid-break flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
                <h3
                  data-lang="zh"
                  className="text-3xl font-extrabold leading-tight text-black sm:text-4xl print:text-3xl"
                >
                  共同费用总额
                </h3>
                <p
                  data-lang="th"
                  className="text-xl font-normal leading-tight text-black sm:text-2xl print:text-xl"
                >
                  ยอดค่าใช้จ่ายรวม
                </p>
                <p className="text-4xl tabular-nums leading-tight text-black sm:text-5xl print:text-4xl">
                  <span data-report-total="true" className="font-bold text-red-600">
                    {formatMoney(totals.reportedTotal)}
                  </span>{' '}
                  <span data-lang="zh" className="text-3xl text-black sm:text-4xl print:text-3xl">
                    泰铢
                  </span>{' '}
                  <span
                    data-lang="th"
                    className="text-xl font-normal text-black sm:text-2xl print:text-xl"
                  >
                    บาท
                  </span>
                </p>
              </div>

              <div className="report-table-block space-y-3 bg-white pt-1">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
                  <p
                    data-lang="zh"
                    className="text-3xl font-extrabold leading-tight text-black sm:text-4xl print:text-3xl"
                  >
                    四大类共同费用汇总
                  </p>
                  <h3
                    data-lang="th"
                    className="text-xl font-normal leading-tight text-black sm:text-2xl print:text-xl"
                  >
                    สรุปภาพรวมค่าใช้จ่ายร่วม 4 หมวดหลัก
                  </h3>
                </div>

                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full min-w-full border-collapse border-2 border-black bg-white text-left text-lg text-black print:text-base">
                    <thead className="border-b-2 border-black bg-white text-lg font-bold text-black print:text-base">
                      <tr>
                        <th className="w-24 border border-black px-3 py-3 text-center">
                          <ThZhLabel zh="类别" th="หมวด" />
                        </th>
                        <th className="border border-black px-4 py-3">
                          <ThZhLabel zh="费用类别" th="ประเภทค่าใช้จ่าย" />
                        </th>
                        <th className="border border-black px-4 py-3 text-right">
                          <ThZhLabel zh="合计 (泰铢)" th="ยอดรวม (บาท)" />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="bg-white">
                        <td className="border border-black px-3 py-3 text-center text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          1
                        </td>
                        <td className="border border-black px-4 py-3 text-black">
                          <CellZhTh zh="人工及员工薪资" th="ค่าแรงและเงินเดือนบุคลากร" />
                        </td>
                        <td className="border border-black px-4 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          {formatMoney(payroll.reportedTotal)}
                        </td>
                      </tr>
                      <tr className="bg-white">
                        <td className="border border-black px-3 py-3 text-center text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          2
                        </td>
                        <td className="border border-black px-4 py-3 text-black">
                          <CellZhTh zh="挖掘机及卡车成本" th="ต้นทุนรถแม็คโครและรถบรรทุก" />
                        </td>
                        <td className="border border-black px-4 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          {formatMoney(fleet.reportedTotal)}
                        </td>
                      </tr>
                      <tr className="bg-white">
                        <td className="border border-black px-3 py-3 text-center text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          3
                        </td>
                        <td className="border border-black px-4 py-3 text-black">
                          <CellZhTh zh="燃油费" th="ค่าน้ำมันเชื้อเพลิง" />
                        </td>
                        <td className="border border-black px-4 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          {formatMoney(fuel.reportedTotal)}
                        </td>
                      </tr>
                      <tr className="bg-white">
                        <td className="border border-black px-3 py-3 text-center text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          4
                        </td>
                        <td className="border border-black px-4 py-3 text-black">
                          <CellZhTh zh="日常开支及分类明细" th="ค่าใช้จ่ายทั่วไปแยกตามหมวดหมู่" />
                        </td>
                        <td className="border border-black px-4 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                          {formatMoney(general.reportedTotal)}
                        </td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr className="border-t-[3px] border-black bg-white text-black">
                        <td className="border border-black px-4 py-3.5 text-black" colSpan={2}>
                          <span
                            data-lang="zh"
                            className="block text-2xl font-medium leading-tight text-black sm:text-3xl print:text-2xl"
                          >
                            合计
                          </span>{' '}
                          <span
                            data-lang="th"
                            className="mt-0.5 block text-lg font-normal leading-tight text-black sm:text-xl print:text-lg"
                          >
                            รวม
                          </span>
                        </td>
                        <td
                          data-report-total="true"
                          className="border border-black px-4 py-3.5 text-right text-2xl font-bold tabular-nums text-red-600 sm:text-3xl print:text-2xl"
                        >
                          {formatMoney(totals.reportedTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </section>
          </A4PageSheet>

          {/* Section 1: Payroll (Paginated onto 1 or 2 A4 sheets) */}
          <section className="bg-white text-black">
            <A4PageSheet
              pageNumber={paginationPlan.s1PageA}
              dense={paginationPlan.s1DenseA}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
                  <p
                    data-lang="zh"
                    className="text-3xl font-extrabold leading-tight text-black sm:text-4xl print:text-3xl"
                  >
                    第一部分：人工及员工薪资明细
                  </p>
                  <h3
                    data-lang="th"
                    className="text-xl font-normal leading-tight text-black sm:text-2xl print:text-xl"
                  >
                    หมวดที่ 1: รายละเอียดค่าแรงและเงินเดือนบุคลากร
                  </h3>
                </div>

                {activeMonthlyStaff.length === 0 && activeDailyWorkers.length === 0 ? (
                  <div className="border border-black bg-white px-4 py-3 text-black">
                    <CellZhTh
                      zh="本月无人工及薪资记录"
                      th="ไม่มีรายการค่าแรงและเงินเดือนในเดือนนี้"
                    />
                  </div>
                ) : (
                  <>
                    {activeMonthlyStaff.length > 0 ? renderMonthlyStaffBlock() : null}
                    {!paginationPlan.splitSection1 && activeDailyWorkers.length > 0
                      ? renderDailySummaryBlock()
                      : null}
                  </>
                )}

                {!paginationPlan.splitSection1 ? renderPayrollBottomTotal() : null}
              </div>
            </A4PageSheet>

            {paginationPlan.splitSection1 ? (
              <A4PageSheet pageNumber={paginationPlan.s1PageB}>
                <div className="space-y-4">
                  {renderDailySummaryBlock()}
                  {renderPayrollBottomTotal()}
                </div>
              </A4PageSheet>
            ) : null}
          </section>

          {/* Section 2: Fleet (Paginated onto 1 or 2 A4 sheets so 2.1 and 2.2 never split mid-table) */}
          <section className="bg-white text-black">
            <A4PageSheet
              pageNumber={paginationPlan.s2PageA}
              dense={paginationPlan.s2DenseA}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
                  <p
                    data-lang="zh"
                    className="text-3xl font-extrabold leading-tight text-black sm:text-4xl print:text-3xl"
                  >
                    第二部分：挖掘机及卡车成本明细
                  </p>
                  <h3
                    data-lang="th"
                    className="text-xl font-normal leading-tight text-black sm:text-2xl print:text-xl"
                  >
                    หมวดที่ 2: รายละเอียดต้นทุนรถแม็คโครและรถบรรทุก
                  </h3>
                </div>

                {activeExcavators.length === 0 && activeTrucks.length === 0 ? (
                  <div className="border border-black bg-white px-4 py-3 text-black">
                    <CellZhTh
                      zh="本月无车辆及机械费用记录"
                      th="ไม่มีรายการต้นทุนรถในเดือนนี้"
                    />
                  </div>
                ) : (
                  <>
                    {activeExcavators.length > 0 ? renderExcavatorsBlock() : null}
                    {!paginationPlan.splitSection2 && activeTrucks.length > 0
                      ? renderTrucksBlock()
                      : null}
                  </>
                )}

                {!paginationPlan.splitSection2 ? renderFleetBottomTotal() : null}
              </div>
            </A4PageSheet>

            {paginationPlan.splitSection2 ? (
              <A4PageSheet
                pageNumber={paginationPlan.s2PageB}
                dense={paginationPlan.s2DenseB}
              >
                <div className="space-y-4">
                  {renderTrucksBlock()}
                  {renderFleetBottomTotal()}
                </div>
              </A4PageSheet>
            ) : null}
          </section>

          {/* Section 3: Fuel (Dedicated A4 sheet) */}
          <section className="bg-white text-black">
            <A4PageSheet
              pageNumber={paginationPlan.s3Page}
              dense={paginationPlan.s3Dense}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
                  <p
                    data-lang="zh"
                    className="text-3xl font-extrabold leading-tight text-black sm:text-4xl print:text-3xl"
                  >
                    第三部分：燃油费明细
                  </p>
                  <h3
                    data-lang="th"
                    className="text-xl font-normal leading-tight text-black sm:text-2xl print:text-xl"
                  >
                    หมวดที่ 3: รายละเอียดค่าน้ำมันเชื้อเพลิง
                  </h3>
                </div>

                {activeFuel.length === 0 ? (
                  <div className="border border-black bg-white px-4 py-3 text-black">
                    <CellZhTh zh="本月无燃油费用记录" th="ไม่มีรายการค่าน้ำมันในเดือนนี้" />
                  </div>
                ) : (
                  <div className="report-table-block overflow-x-auto print:overflow-visible">
                    <table className="w-full min-w-full border-collapse border-2 border-black bg-white text-left text-lg text-black print:text-base">
                      <thead className="border-b-2 border-black bg-white font-bold text-black">
                        <tr>
                          <th className="w-32 border border-black px-3.5 py-3">
                            <ThZhLabel zh="日期" th="วันที่" />
                          </th>
                          <th className="border border-black px-3.5 py-3">
                            <ThZhLabel zh="项目" th="รายการ" />
                          </th>
                          <th className="border border-black px-3.5 py-3 text-right">
                            <ThZhLabel zh="数量 (升)" th="ปริมาณ (ลิตร)" />
                          </th>
                          <th className="border border-black px-3.5 py-3 text-right">
                            <ThZhLabel zh="合计 (泰铢)" th="ยอดรวม (บาท)" />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeFuel.map((f) => (
                          <tr key={f.itemKey} className="bg-white">
                            <td className="whitespace-nowrap border border-black px-3.5 py-3 text-base tabular-nums text-black sm:text-lg print:text-base">
                              {formatThaiShortDate(f.date)}
                            </td>
                            <td className="border border-black px-3.5 py-3 text-black">
                              <CellZhTh zh={zhOf(f.description)} th={f.description} />
                            </td>
                            <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                              {f.reportedLiters != null ? formatMoney(f.reportedLiters) : '—'}
                            </td>
                            <td className="border border-black px-3.5 py-3 text-right text-lg tabular-nums text-black sm:text-xl print:text-lg">
                              {formatMoney(f.reportedAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-black bg-white text-black">
                          <td className="border border-black px-3.5 py-3.5 text-black" colSpan={2}>
                            <CellZhTh zh="合计" th="รวม" />
                          </td>
                          <td className="border border-black px-3.5 py-3.5 text-right tabular-nums text-black">
                            {fuel.totalLiters > 0 ? (
                              <CellZhTh
                                zh={`${formatMoney(fuel.totalLiters)} 升`}
                                th={`${formatMoney(fuel.totalLiters)} ลิตร`}
                              />
                            ) : (
                              '—'
                            )}
                          </td>
                          <td
                            data-report-total="true"
                            className="border border-black px-3.5 py-3.5 text-right text-lg font-bold tabular-nums text-red-600 sm:text-xl print:text-lg"
                          >
                            {formatMoney(fuel.reportedTotal)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </A4PageSheet>
          </section>

          {/* Section 4: General Expenses Grouped by Category (Bin-packed into A4 sheets so no category table splits) */}
          <section className="bg-white text-black">
            {paginationPlan.section4Buckets.map((bucket, bucketIdx) => {
              const isFirstBucket = bucketIdx === 0;
              const isLastBucket = bucketIdx === paginationPlan.section4Buckets.length - 1;
              return (
                <A4PageSheet
                  key={`s4-page-${bucketIdx}`}
                  pageNumber={paginationPlan.s4PageNumbers[bucketIdx]!}
                  dense={bucket.dense}
                >
                  <div className="space-y-5">
                    {isFirstBucket ? (
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-white">
                        <p
                          data-lang="zh"
                          className="text-3xl font-extrabold leading-tight text-black sm:text-4xl print:text-3xl"
                        >
                          第四部分：日常开支分类明细
                        </p>
                        <h3
                          data-lang="th"
                          className="text-xl font-normal leading-tight text-black sm:text-2xl print:text-xl"
                        >
                          หมวดที่ 4: รายละเอียดค่าใช้จ่ายทั่วไปแยกตามหมวดหมู่
                        </h3>
                      </div>
                    ) : null}

                    {activeCategoryGroups.length === 0 ? (
                      <div className="border border-black bg-white px-4 py-3 text-black">
                        <CellZhTh
                          zh="本月无日常开支记录"
                          th="ไม่มีรายการค่าใช้จ่ายทั่วไปในเดือนนี้"
                        />
                      </div>
                    ) : (
                      <div className="space-y-5">
                        {bucket.entries.map(({ group, gIdx }) =>
                          renderCategoryGroupBlock(group, gIdx),
                        )}
                      </div>
                    )}

                    {isLastBucket ? (
                      <div
                        data-testid="section-bottom-total-4"
                        className="print-avoid-break flex flex-wrap items-baseline justify-end gap-3 bg-white pt-1 text-black"
                      >
                        <div className="flex flex-wrap items-baseline justify-end gap-x-3 gap-y-1 text-right tabular-nums text-black">
                          <span className="text-2xl text-black sm:text-3xl print:text-2xl">
                            <span data-lang="zh" className="text-2xl sm:text-3xl print:text-2xl">
                              合计
                            </span>{' '}
                            <span data-report-total="true" className="font-bold text-red-600">
                              {formatMoney(general.reportedTotal)}
                            </span>{' '}
                            <span data-lang="zh" className="text-2xl sm:text-3xl print:text-2xl">
                              泰铢
                            </span>
                          </span>
                          <span
                            data-lang="th"
                            className="text-lg font-normal text-black sm:text-xl print:text-lg"
                          >
                            ยอดรวม {formatMoney(general.reportedTotal)} บาท
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </A4PageSheet>
              );
            })}
          </section>
        </article>
      ) : null}

      {/* SHEET 2: SEPARATE DAILY PAYROLL SCHEDULE (A4 แนวตั้ง / แนวนอน) */}
      {sheetMode === 'payroll-landscape' ? (
        <article
          aria-label={
            isPortrait
              ? 'ตารางคนงานรายวันและคนนอนเฝ้าท่า (แนวตั้ง)'
              : 'ตารางคนงานรายวันและคนนอนเฝ้าท่า (แนวนอน)'
          }
          className={
            isPortrait
              ? 'report-sheet report-sheet-bw report-sheet-portrait mx-auto w-full max-w-[900px] border-2 border-black bg-white p-4 text-sm leading-tight text-black sm:p-5 print:max-w-none print:border-0 print:p-0'
              : 'report-sheet report-sheet-bw report-sheet-landscape mx-auto w-full border-2 border-black bg-white p-4 text-sm leading-tight text-black sm:p-5 print:max-w-none print:border-0 print:p-0'
          }
        >
          <header className="flex flex-wrap items-baseline justify-between gap-2 bg-white text-black">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 bg-white text-black">
              <p className="text-xl font-extrabold tracking-tight text-black print:text-lg">
                日薪工人及夜间值守排班表
              </p>
              <h2 className="text-base font-normal text-black print:text-sm">
                ตารางคนงานรายวันและคนนอนเฝ้าท่า
              </h2>
            </div>
            <div className="flex flex-wrap items-baseline justify-end gap-x-2.5 gap-y-1 text-right tabular-nums text-black">
              <p className="text-base font-bold text-black print:text-sm">
                {monthLabelZh} · {activeDailyWorkers.length} 项 · 合计{' '}
                <span data-report-total="true" className="font-bold text-red-600">
                  {formatMoney(dailyWorkersTotal)}
                </span>{' '}
                泰铢
              </p>
              <p className="text-sm font-normal text-black print:text-xs">
                {monthLabel} · {activeDailyWorkers.length} รายการ · ยอดรวม{' '}
                {formatMoney(dailyWorkersTotal)} บาท
              </p>
            </div>
          </header>

          {activeDailyWorkers.length === 0 ? (
            <p className="mt-4 border border-black bg-white px-4 py-3 text-base text-black">
              本月无日薪工人及夜间值守记录 / ไม่มีรายการคนงานรายวันและคนนอนเฝ้าท่าในเดือนนี้
            </p>
          ) : (
            <div className="mt-3 space-y-5 print:mt-2 print:space-y-3">
              {half1Daily.length > 0 ? (
                <PartnerBDailyPayrollScheduleTable
                  monthKey={monthKey}
                  half="1-15"
                  rows={half1Daily}
                  mode="print"
                />
              ) : null}

              {half2Daily.length > 0 ? (
                <div className={half1Daily.length > 0 ? 'report-page-break' : undefined}>
                  <PartnerBDailyPayrollScheduleTable
                    monthKey={monthKey}
                    half="16-end"
                    rows={half2Daily}
                    mode="print"
                  />
                </div>
              ) : null}

              {customDaily.length > 0 ? (
                <div className="report-table-block space-y-2">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 bg-white">
                    <p className="text-lg font-extrabold text-black">其他人工项目</p>
                    <h3 className="text-base font-normal text-black">รายการคนงานเพิ่มเติม</h3>
                  </div>
                  <div className="w-full">
                    <table className="min-w-full border-collapse border-2 border-black bg-white text-left text-base text-black print:text-[12px]">
                      <thead className="border-b-2 border-black bg-white font-bold text-black">
                        <tr>
                          <th className="border border-black px-3 py-2">
                            <ThZhLabel zh="项目" th="รายการ" />
                          </th>
                          <th className="border border-black px-3 py-2 text-right">
                            <ThZhLabel zh="数量" th="จำนวน" />
                          </th>
                          <th className="border border-black px-3 py-2 text-right">
                            <ThZhLabel zh="合计 (泰铢)" th="ยอดรวม (บาท)" />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {customDaily.map((w) => (
                          <tr key={w.itemKey} className="bg-white">
                            <td className="border border-black px-3 py-2 text-black">
                              <CellZhTh zh={zhOf(w.name)} th={w.name} />
                            </td>
                            <td className="border border-black px-3 py-2 text-right text-lg tabular-nums text-black">
                              {formatMoney(w.reportedDays)}
                            </td>
                            <td
                              data-report-total="true"
                              className="border border-black px-3 py-2 text-right text-lg font-bold tabular-nums text-red-600"
                            >
                              {formatMoney(w.reportedAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </article>
      ) : null}

      {/* SHEET 3: SEPARATE FLEET WORK SCHEDULE (A4 แนวตั้ง / แนวนอน) */}
      {sheetMode === 'fleet-landscape' ? (
        <article
          aria-label={
            isPortrait
              ? 'ตารางบันทึกการทำงานของรถ (แนวตั้ง)'
              : 'ตารางบันทึกการทำงานของรถ (แนวนอน)'
          }
          className={
            isPortrait
              ? 'report-sheet report-sheet-bw report-sheet-portrait mx-auto w-full max-w-[900px] border-2 border-black bg-white p-4 text-sm leading-tight text-black sm:p-5 print:max-w-none print:border-0 print:p-0'
              : 'report-sheet report-sheet-bw report-sheet-landscape mx-auto w-full border-2 border-black bg-white p-4 text-sm leading-tight text-black sm:p-5 print:max-w-none print:border-0 print:p-0'
          }
        >
          <header className="flex flex-wrap items-baseline justify-between gap-2 bg-white text-black">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 bg-white text-black">
              <p className="text-xl font-extrabold tracking-tight text-black print:text-lg">
                车辆及机械出勤记录表
              </p>
              <h2 className="text-base font-normal text-black print:text-sm">
                ตารางบันทึกการทำงานของรถ
              </h2>
            </div>
            <div className="flex flex-wrap items-baseline justify-end gap-x-2.5 gap-y-1 text-right tabular-nums text-black">
              <p className="text-base font-bold text-black print:text-sm">
                {monthLabelZh} · {scheduleVehicleCount} 台 · 合计{' '}
                <span data-report-total="true" className="font-bold text-red-600">
                  {formatMoney(fleet.reportedTotal)}
                </span>{' '}
                泰铢
              </p>
              <p className="text-sm font-normal text-black print:text-xs">
                {monthLabel} · {scheduleVehicleCount} คัน · ยอดรวม{' '}
                {formatMoney(fleet.reportedTotal)} บาท
              </p>
            </div>
          </header>

          {scheduleVehicleCount === 0 ? (
            <p className="mt-4 border border-black bg-white px-4 py-3 text-base text-black">
              本月无车辆出勤记录 / ไม่มีตารางบันทึกการทำงานของรถในเดือนนี้
            </p>
          ) : (
            <div className="mt-3 print:mt-2">
              <PartnerBFleetWorkScheduleTable
                monthKey={monthKey}
                excavators={fleet.excavators}
                trucks={fleet.trucks}
                mode="print"
              />
            </div>
          )}
        </article>
      ) : null}
    </div>
  );
}
