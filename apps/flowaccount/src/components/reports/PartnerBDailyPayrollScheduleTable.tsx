import { useMemo } from 'react';
import { Moon, Pencil } from 'lucide-react';
import type { PartnerBPayrollDailyRow } from '../../lib/partnerBReport';
import { translatePersonWithRoleToZh, translateThaiToChineseSync } from '../../lib/partnerBTranslate';
import { daysForHalf, daysInMonth, type PayHalf } from '../../lib/workSchedule';
import { formatMoney } from '../../types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface Props {
  monthKey: string;
  half: PayHalf;
  rows: PartnerBPayrollDailyRow[];
  mode: 'workspace' | 'print';
  previewAsB?: boolean;
  onToggleIncluded?: (row: PartnerBPayrollDailyRow, next: boolean) => void;
  onEditRow?: (row: PartnerBPayrollDailyRow) => void;
}

export default function PartnerBDailyPayrollScheduleTable({
  monthKey,
  half,
  rows,
  mode,
  previewAsB = false,
  onToggleIncluded,
  onEditRow,
}: Props) {
  const isAdminEdit = mode === 'workspace' && !previewAsB;
  const isPrint = mode === 'print';
  const lastDay = daysInMonth(monthKey) || 30;
  const dayNums = useMemo(() => daysForHalf(monthKey, half), [monthKey, half]);
  const periodTitle =
    half === '1-15' ? 'งวด 1 (วันที่ 1–15)' : `งวด 2 (วันที่ 16–${lastDay})`;

  const visibleRows = useMemo(
    () => (isAdminEdit ? rows : rows.filter((r) => r.included)),
    [isAdminEdit, rows],
  );

  const totals = useMemo(() => {
    const perDay: Record<number, number> = {};
    for (const d of dayNums) perDay[d] = 0;

    let includedCount = 0;
    let workedDays = 0;
    let regularWage = 0;
    let otAmount = 0;
    let nightAmount = 0;
    let specialAmount = 0;
    let actualAmount = 0;
    let reportedAmount = 0;

    for (const row of visibleRows) {
      if (!row.included) continue;
      includedCount += 1;
      for (const d of dayNums) {
        const workVal = row.workDayCells[d];
        const nightVal = row.nightDayCells[d] || 0;
        const workNum = typeof workVal === 'number' ? workVal : 0;
        if (workNum > 0 || nightVal > 0) {
          perDay[d] = round2(perDay[d] + workNum + nightVal);
        }
      }
      if (!row.isNightGuardOnly) workedDays += row.reportedDays;
      regularWage += row.regularWage;
      otAmount += row.otAmount;
      nightAmount += row.nightAmount;
      specialAmount += row.specialAmount;
      actualAmount += row.actualAmount;
      reportedAmount += row.reportedAmount;
    }

    return {
      includedCount,
      perDay,
      workedDays: round2(workedDays),
      regularWage: round2(regularWage),
      otAmount: round2(otAmount),
      nightAmount: round2(nightAmount),
      specialAmount: round2(specialAmount),
      actualAmount: round2(actualAmount),
      reportedAmount: round2(reportedAmount),
    };
  }, [visibleRows, dayNums]);

  if (visibleRows.length === 0) return null;

  const workRows = visibleRows.filter((r) => !r.isNightGuardOnly);
  const nightRows = visibleRows.filter((r) => r.isNightGuardOnly);
  const leadingColSpan = isAdminEdit ? 3 : 2;
  const trailingColSpan = 6 + (isAdminEdit ? 2 : 0);
  const totalColSpan = leadingColSpan + dayNums.length + trailingColSpan;

  const renderRow = (row: PartnerBPayrollDailyRow, rowNum: number) => {
    const zebraBg = isPrint ? 'bg-white' : rowNum % 2 === 1 ? 'bg-white' : 'bg-slate-50';
    const stickyBg = rowNum % 2 === 1 ? 'bg-white' : 'bg-slate-50';
    const dimmed = isAdminEdit && !row.included ? 'opacity-45' : '';
    const isNightRow = row.isNightGuardOnly;

    return (
      <tr
        key={row.itemKey}
        className={`${
          isPrint
            ? 'bg-white text-black'
            : `border-b border-slate-200 hover:bg-sky-50/40 ${isNightRow ? 'bg-indigo-50/30' : zebraBg}`
        } ${dimmed}`}
      >
        {isAdminEdit ? (
          <td className="px-2 py-2.5 text-center">
            <input
              type="checkbox"
              className="size-4 accent-sky-700"
              checked={row.included}
              aria-label={`แสดงคนงาน ${row.name}`}
              onChange={(e) => onToggleIncluded?.(row, e.target.checked)}
            />
          </td>
        ) : null}

        <td
          className={
            isPrint
              ? 'border border-black bg-white px-1 py-1 font-bold leading-tight text-black break-words print:py-[3px]'
              : `md:sticky md:left-0 md:z-10 whitespace-nowrap px-3 py-2.5 text-base font-bold text-slate-950 ${
                  isNightRow ? 'bg-indigo-50/50' : stickyBg
                }`
          }
        >
          <div className={isPrint ? 'flex items-start gap-1' : 'flex items-center gap-1.5'}>
            {isNightRow ? (
              <Moon
                size={isPrint ? 10 : 14}
                className={isPrint ? 'mt-0.5 shrink-0 text-black' : 'shrink-0 text-indigo-700'}
                aria-hidden
              />
            ) : null}
            <span>
              {isPrint && translatePersonWithRoleToZh(row.name) ? (
                <span className="block text-xs font-medium leading-tight text-black print:text-[11px]">
                  {translatePersonWithRoleToZh(row.name)}
                </span>
              ) : null}
              <span className={isPrint ? 'block text-[8.5px] font-normal text-black' : undefined}>
                {row.name}
              </span>
            </span>
            {isAdminEdit && row.isModified ? (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">
                ปรับยอดแล้ว
              </span>
            ) : null}
          </div>
        </td>

        <td
          title={isNightRow ? 'เรทค่าคนนอนต่อคืน' : 'เรทค่าแรงต่อวัน'}
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right font-semibold tabular-nums text-black print:py-[3px]'
              : 'px-2 py-2.5 text-right text-sm font-semibold tabular-nums text-slate-700'
          }
        >
          {row.basePay > 0 ? formatMoney(row.basePay) : '—'}
        </td>

        {dayNums.map((d) => {
          if (isNightRow) {
            const nightVal = row.nightDayCells[d] || 0;
            const hasNight = nightVal > 0;
            return (
              <td
                key={d}
                title={
                  hasNight ? `วันที่ ${d}: ค่าคนนอนเฝ้าท่า ${formatMoney(nightVal)} บาท` : undefined
                }
                className={`${
                  isPrint
                    ? 'border border-black bg-white px-0 py-1 text-center tabular-nums leading-tight text-black print:py-[3px]'
                    : 'border-x border-slate-200 px-1.5 py-2.5 text-center text-sm tabular-nums leading-tight'
                } ${
                  isPrint
                    ? hasNight
                      ? 'font-bold text-black'
                      : 'text-black'
                    : hasNight
                      ? 'bg-indigo-100/80 font-bold text-indigo-950'
                      : 'text-slate-300'
                }`}
              >
                {hasNight ? formatMoney(nightVal) : ''}
              </td>
            );
          }

          const workVal = row.workDayCells[d];
          const isLeave = workVal === 'ลา';
          const hasWorkNum = typeof workVal === 'number' && workVal > 0;
          const cellBg = isPrint
            ? isLeave
              ? 'bg-white font-bold text-black'
              : hasWorkNum
                ? 'bg-white font-semibold text-black'
                : 'bg-white text-black'
            : isLeave
              ? 'bg-amber-100 font-bold text-amber-950'
              : hasWorkNum
                ? 'font-semibold text-slate-900'
                : 'text-slate-300';

          return (
            <td
              key={d}
              className={`${
                isPrint
                  ? 'border border-black px-0 py-1 text-center tabular-nums leading-tight print:py-[3px]'
                  : 'border-x border-slate-200 px-1.5 py-2.5 text-center text-sm tabular-nums leading-tight'
              } ${cellBg}`}
            >
              {isLeave ? 'ลา' : hasWorkNum ? formatMoney(workVal) : ''}
            </td>
          );
        })}

        <td
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right font-bold tabular-nums text-black print:py-[3px]'
              : 'bg-amber-50/80 px-2.5 py-2.5 text-right text-base font-bold tabular-nums text-slate-950 whitespace-nowrap'
          }
        >
          {isNightRow ? (
            <span className={isPrint ? 'font-bold text-black' : 'text-indigo-900'}>
              {formatMoney(row.reportedDays)} คืน
            </span>
          ) : row.reportedDays > 0 ? (
            formatMoney(row.reportedDays)
          ) : (
            '—'
          )}
        </td>

        <td
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right font-semibold tabular-nums text-black print:py-[3px]'
              : 'px-2.5 py-2.5 text-right text-base font-semibold tabular-nums text-slate-900'
          }
        >
          {row.regularWage > 0 ? formatMoney(row.regularWage) : '—'}
        </td>

        <td
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right font-semibold tabular-nums text-black print:py-[3px]'
              : 'px-2 py-2.5 text-right text-base font-semibold tabular-nums text-slate-900'
          }
        >
          {row.otAmount > 0 ? formatMoney(row.otAmount) : '—'}
        </td>

        <td
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right tabular-nums text-black print:py-[3px]'
              : 'bg-indigo-50/50 px-2.5 py-2.5 text-right text-base tabular-nums'
          }
        >
          {row.nightAmount > 0 ? (
            <span className={isPrint ? 'font-bold text-black' : 'font-bold text-indigo-950'}>
              {formatMoney(row.nightAmount)}
            </span>
          ) : (
            '—'
          )}
        </td>

        <td
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right font-semibold tabular-nums text-black print:py-[3px]'
              : 'px-2 py-2.5 text-right text-base font-semibold tabular-nums text-slate-900'
          }
        >
          {row.specialAmount > 0 ? formatMoney(row.specialAmount) : '—'}
        </td>

        {isAdminEdit ? (
          <td className="px-2.5 py-2.5 text-right text-sm tabular-nums text-slate-600">
            {formatMoney(row.actualAmount)}
          </td>
        ) : null}

        <td
          className={
            isPrint
              ? 'border border-black bg-white px-1 py-1 text-right font-extrabold tabular-nums text-black print:py-[3px]'
              : 'bg-sky-50/70 px-3 py-2.5 text-right text-lg font-extrabold tabular-nums text-slate-950'
          }
        >
          {formatMoney(row.reportedAmount)}
        </td>

        {isAdminEdit ? (
          <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
            <button
              type="button"
              aria-label={`แก้ไขยอดรายงาน ${row.name}`}
              onClick={() => onEditRow?.(row)}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-ink hover:border-accent hover:text-accent"
            >
              <Pencil size={13} aria-hidden />
              แก้ไขยอด
            </button>
          </td>
        ) : null}
      </tr>
    );
  };

  return (
    <div className={isPrint ? 'space-y-1.5' : 'border-b-2 border-slate-300 last:border-b-0'}>
      {isPrint ? (
        <div className="flex flex-wrap items-baseline justify-between gap-2 bg-white text-black">
          <h5 className="text-sm font-extrabold text-black print:text-xs">
            {periodTitle} / {translateThaiToChineseSync(periodTitle)} · {totals.includedCount} คน/人
          </h5>
          <p className="text-xs font-semibold tabular-nums text-black print:text-[10px]">
            ค่าแรงปกติ/基本工资 {formatMoney(totals.regularWage)} · ค่านอน/夜间值守{' '}
            {formatMoney(totals.nightAmount)}
            {totals.otAmount + totals.specialAmount > 0
              ? ` · OT+พิเศษ/加班补贴 ${formatMoney(round2(totals.otAmount + totals.specialAmount))}`
              : ''}{' '}
            · รวม/合计:{' '}
            <span data-report-total="true" className="font-bold text-red-600">
              {formatMoney(totals.reportedAmount)}
            </span>{' '}
            บาท/泰铢
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-300 bg-slate-50 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-lg font-bold text-slate-950">{periodTitle}</span>
            <span className="rounded-full border border-slate-300 bg-white px-3 py-0.5 text-sm font-bold tabular-nums text-slate-800">
              {totals.includedCount} คน
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 rounded-lg border border-slate-300 bg-sky-50/90 px-4 py-1.5 tabular-nums">
            <span className="text-sm font-semibold text-slate-700">รวมงวดนี้</span>
            <strong className="text-xl font-extrabold text-slate-950 sm:text-2xl">
              {formatMoney(totals.reportedAmount)}
            </strong>
            <span className="text-sm font-bold text-slate-700">บาท</span>
          </div>
        </div>
      )}

      <div className={isPrint ? 'w-full bg-white' : 'overflow-x-auto bg-white'}>
        <table
          aria-label={`ตารางคนงานรายวันและคนนอนเฝ้าท่า ${periodTitle}`}
          className={
            isPrint
              ? 'w-full table-fixed border-collapse border-2 border-black bg-white text-left text-[10.5px] leading-tight text-black print:text-[9px]'
              : 'min-w-full border-collapse text-left text-sm sm:text-base'
          }
        >
          {isPrint ? (
            <colgroup>
              <col style={{ width: '15%' }} />
              <col style={{ width: '3.3%' }} />
              {dayNums.map((d) => (
                <col key={d} style={{ width: `${55 / dayNums.length}%` }} />
              ))}
              <col style={{ width: '4%' }} />
              <col style={{ width: '5.3%' }} />
              <col style={{ width: '3.2%' }} />
              <col style={{ width: '4.3%' }} />
              <col style={{ width: '3.9%' }} />
              <col style={{ width: '6%' }} />
            </colgroup>
          ) : null}
          <thead>
            <tr
              className={
                isPrint
                  ? 'border-b-2 border-black bg-white font-bold text-black'
                  : 'border-b-2 border-slate-300 bg-slate-100 font-bold text-slate-900'
              }
            >
              {isAdminEdit ? (
                <th className="w-12 px-2 py-3 text-center font-bold">แสดง</th>
              ) : null}
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1.5 font-bold print:py-1'
                    : 'md:sticky md:left-0 md:z-10 bg-slate-100 px-3 py-3 text-base font-bold'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      姓名
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">รายชื่อ</span>
                  </>
                ) : (
                  'รายชื่อ'
                )}
              </th>
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-bold print:py-1'
                    : 'px-2 py-3 text-right font-bold'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      标准
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">เรท</span>
                  </>
                ) : (
                  'เรท'
                )}
              </th>
              {dayNums.map((d) => (
                <th
                  key={d}
                  className={
                    isPrint
                      ? 'border border-black bg-white px-0 py-1.5 text-center font-bold tabular-nums print:py-1'
                      : 'min-w-11 border-x border-slate-200 px-1.5 py-3 text-center font-bold tabular-nums'
                  }
                >
                  {d}
                </th>
              ))}
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-bold leading-tight print:py-1'
                    : 'bg-amber-100/90 px-2.5 py-3 text-right font-bold whitespace-nowrap'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      天/夜
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">วัน / คืน</span>
                  </>
                ) : (
                  'วัน / คืน'
                )}
              </th>
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-bold leading-tight print:py-1'
                    : 'px-2.5 py-3 text-right font-bold whitespace-nowrap'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      基本工资
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">ค่าแรงปกติ</span>
                  </>
                ) : (
                  'ค่าแรงปกติ'
                )}
              </th>
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-bold print:py-1'
                    : 'px-2 py-3 text-right font-bold'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      加班
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">OT</span>
                  </>
                ) : (
                  'OT'
                )}
              </th>
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-bold leading-tight print:py-1'
                    : 'bg-indigo-100/70 px-2.5 py-3 text-right font-bold text-indigo-950 whitespace-nowrap'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      值守
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">ค่านอน</span>
                  </>
                ) : (
                  'ค่านอน'
                )}
              </th>
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-bold print:py-1'
                    : 'px-2 py-3 text-right font-bold'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      补贴
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">พิเศษ</span>
                  </>
                ) : (
                  'พิเศษ'
                )}
              </th>
              {isAdminEdit ? (
                <th className="px-2.5 py-3 text-right font-bold text-slate-600 whitespace-nowrap">
                  ต้นทุนจริง
                </th>
              ) : null}
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1.5 text-right font-extrabold leading-tight print:py-1'
                    : 'bg-sky-100/80 px-3 py-3 text-right text-base font-extrabold text-slate-950 whitespace-nowrap'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      合计 (泰铢)
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">รวม (บาท)</span>
                  </>
                ) : (
                  'รวม (บาท)'
                )}
              </th>
              {isAdminEdit ? <th className="w-28 px-2.5 py-3 text-right" /> : null}
            </tr>
          </thead>

          <tbody>
            {workRows.map((row, idx) => renderRow(row, idx + 1))}
            {nightRows.length > 0 ? (
              <tr
                className={
                  isPrint
                    ? 'border-y-2 border-black bg-white text-black'
                    : 'border-y-2 border-indigo-200 bg-indigo-50 text-indigo-950'
                }
              >
                <td
                  colSpan={totalColSpan}
                  className={
                    isPrint
                      ? 'border border-black bg-white px-1.5 py-1 font-bold text-black print:py-[3px]'
                      : 'px-4 py-2.5 text-base font-bold'
                  }
                >
                  <span className="inline-flex items-center gap-1">
                    <Moon
                      size={isPrint ? 10 : 14}
                      className={isPrint ? 'text-black' : 'text-indigo-700'}
                      aria-hidden
                    />
                    {isPrint
                      ? `คนนอนเฝ้าท่า (${nightRows.length} คน) / 夜间值守 (${nightRows.length} 人)`
                      : `คนนอนเฝ้าท่า (${nightRows.length} คน) · แยกค่าคนนอนเฉพาะ`}
                  </span>
                </td>
              </tr>
            ) : null}
            {nightRows.map((row, idx) => renderRow(row, workRows.length + idx + 1))}
          </tbody>

          <tfoot>
            <tr
              className={
                isPrint
                  ? 'border-t-2 border-black bg-white font-extrabold text-black'
                  : 'border-t-2 border-slate-900 bg-amber-50/90 font-bold text-slate-950'
              }
            >
              <td
                colSpan={leadingColSpan}
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1.5 font-extrabold print:py-1'
                    : 'md:sticky md:left-0 md:z-10 bg-amber-50 px-3 py-3 text-base font-bold'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      {translateThaiToChineseSync(periodTitle)}合计 ({totals.includedCount} 人)
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">
                      รวม{periodTitle} ({totals.includedCount} คน)
                    </span>
                  </>
                ) : (
                  `รวม${periodTitle} (${totals.includedCount} คน)`
                )}
              </td>
              {dayNums.map((d) => (
                <td
                  key={d}
                  className={
                    isPrint
                      ? 'border border-black bg-white px-0 py-1.5 text-center text-[9.5px] font-bold tabular-nums print:py-1 print:text-[8px]'
                      : 'border-x border-slate-200 px-1 py-3 text-center text-xs font-bold tabular-nums'
                  }
                >
                  {totals.perDay[d] > 0 ? formatMoney(totals.perDay[d]) : ''}
                </td>
              ))}
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-extrabold tabular-nums print:py-1'
                    : 'bg-amber-100 px-2.5 py-3 text-right text-base font-bold tabular-nums'
                }
              >
                {formatMoney(totals.workedDays)}
              </td>
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-extrabold tabular-nums print:py-1'
                    : 'px-2.5 py-3 text-right text-base font-bold tabular-nums'
                }
              >
                {formatMoney(totals.regularWage)}
              </td>
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-extrabold tabular-nums print:py-1'
                    : 'px-2 py-3 text-right text-base font-bold tabular-nums'
                }
              >
                {formatMoney(totals.otAmount)}
              </td>
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-extrabold tabular-nums text-black print:py-1'
                    : 'bg-indigo-100/80 px-2.5 py-3 text-right text-base font-bold tabular-nums text-indigo-950'
                }
              >
                {formatMoney(totals.nightAmount)}
              </td>
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 text-right font-extrabold tabular-nums print:py-1'
                    : 'px-2 py-3 text-right text-base font-bold tabular-nums'
                }
              >
                {formatMoney(totals.specialAmount)}
              </td>
              {isAdminEdit ? (
                <td className="px-2.5 py-3 text-right text-sm tabular-nums text-slate-600">
                  {formatMoney(totals.actualAmount)}
                </td>
              ) : null}
              <td
                data-report-total={isPrint ? 'true' : undefined}
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1.5 text-right font-bold tabular-nums text-red-600 print:py-1'
                    : 'bg-sky-100 px-3 py-3 text-right text-xl font-extrabold tabular-nums text-slate-950'
                }
              >
                {formatMoney(totals.reportedAmount)}
              </td>
              {isAdminEdit ? <td /> : null}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
