import { useMemo, useState } from 'react';
import type { PartnerBFleetExcavatorRow, PartnerBFleetTruckRow } from '../../lib/partnerBReport';
import { translateThaiToChineseSync } from '../../lib/partnerBTranslate';
import { daysForHalf, daysInMonth } from '../../lib/workSchedule';
import { formatMoney } from '../../types';

const THAI_WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getDayOfWeek(monthKey: string, day: number): number {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return -1;
  return new Date(y, m - 1, day).getDay();
}

interface ScheduleVehicleRow {
  itemKey: string;
  name: string;
  subLabel?: string;
  workDayCells: Record<number, number>;
  reportedUnitRate: number;
  reportedAmount: number;
}

interface Props {
  monthKey: string;
  excavators: PartnerBFleetExcavatorRow[];
  trucks: PartnerBFleetTruckRow[];
  mode: 'workspace' | 'print';
}

export default function PartnerBFleetWorkScheduleTable({
  monthKey,
  excavators,
  trucks,
  mode,
}: Props) {
  const isPrint = mode === 'print';
  const [periodFilter, setPeriodFilter] = useState<'all' | '1-15' | '16-end'>('all');
  const effectiveFilter = isPrint ? 'all' : periodFilter;
  const daysCount = daysInMonth(monthKey) || 30;

  const dayNums = useMemo(() => {
    if (effectiveFilter === '1-15') return daysForHalf(monthKey, '1-15');
    if (effectiveFilter === '16-end') return daysForHalf(monthKey, '16-end');
    return Array.from({ length: daysCount }, (_, i) => i + 1);
  }, [daysCount, effectiveFilter, monthKey]);

  const excavatorRows = useMemo<ScheduleVehicleRow[]>(
    () =>
      excavators
        .filter((m) => m.included && !m.custom && Object.keys(m.workDayCells).length > 0)
        .map((m) => ({
          itemKey: m.itemKey,
          name: m.machineName,
          workDayCells: m.workDayCells,
          reportedUnitRate: m.reportedUnitRate,
          reportedAmount: m.reportedAmount,
        })),
    [excavators],
  );

  const truckRows = useMemo<ScheduleVehicleRow[]>(
    () =>
      trucks
        .filter((t) => t.included && Object.keys(t.workDayCells).length > 0)
        .map((t) => ({
          itemKey: t.itemKey,
          name: t.truckName,
          subLabel: t.truckType,
          workDayCells: t.workDayCells,
          reportedUnitRate: t.reportedUnitRate,
          reportedAmount: t.reportedAmount,
        })),
    [trucks],
  );

  const allRows = useMemo(
    () => [...excavatorRows, ...truckRows],
    [excavatorRows, truckRows],
  );

  const totals = useMemo(() => {
    const perDayCount: Record<number, number> = {};
    for (const d of dayNums) perDayCount[d] = 0;

    let totalDays = 0;
    let totalAmount = 0;

    for (const row of allRows) {
      let rowDays = 0;
      for (const d of dayNums) {
        const val = row.workDayCells[d] || 0;
        if (val > 0) {
          perDayCount[d] += 1;
          rowDays = round2(rowDays + val);
        }
      }
      totalDays = round2(totalDays + rowDays);
      totalAmount = round2(
        totalAmount +
          (effectiveFilter === 'all'
            ? row.reportedAmount
            : round2(rowDays * row.reportedUnitRate)),
      );
    }

    return {
      vehicleCount: allRows.length,
      perDayCount,
      totalDays,
      totalAmount,
    };
  }, [allRows, dayNums, effectiveFilter]);

  if (allRows.length === 0) return null;

  const totalColSpan = 1 + dayNums.length + 3;

  const renderVehicleRow = (row: ScheduleVehicleRow, rowNum: number) => {
    const zebraBg = isPrint ? 'bg-white' : rowNum % 2 === 1 ? 'bg-white' : 'bg-slate-50/70';
    const stickyBg = rowNum % 2 === 1 ? 'bg-white' : 'bg-slate-50';
    let rowDays = 0;
    for (const d of dayNums) {
      const v = row.workDayCells[d] || 0;
      if (v > 0) rowDays = round2(rowDays + v);
    }
    const rowAmount =
      effectiveFilter === 'all'
        ? row.reportedAmount
        : round2(rowDays * row.reportedUnitRate);

    return (
      <tr
        key={row.itemKey}
        className={
          isPrint
            ? 'bg-white text-black'
            : `border-b border-border/70 hover:bg-sky-50/40 ${zebraBg}`
        }
      >
        <td
          className={
            isPrint
              ? 'border border-black bg-white px-1 py-1 font-bold leading-tight text-black break-words print:py-[3px]'
              : `md:sticky md:left-0 md:z-10 whitespace-nowrap px-2.5 py-1.5 font-medium text-ink ${stickyBg}`
          }
        >
          {isPrint && translateThaiToChineseSync(row.name) ? (
            <span className="block text-xs font-bold leading-tight text-black print:text-[11px]">
              {translateThaiToChineseSync(row.name)}
              {row.subLabel && translateThaiToChineseSync(row.subLabel)
                ? ` · ${translateThaiToChineseSync(row.subLabel)}`
                : ''}
            </span>
          ) : null}
          <span className={isPrint ? 'text-[8px] font-normal text-black' : undefined}>
            {row.name}
          </span>
          {row.subLabel ? (
            <span
              className={
                isPrint
                  ? 'ml-1 text-[7.5px] font-normal text-black'
                  : 'ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-normal text-muted'
              }
            >
              {row.subLabel}
            </span>
          ) : null}
        </td>
        {dayNums.map((d) => {
          const val = row.workDayCells[d] || 0;
          const isFullDay = val === 1;
          const isPartial = val > 0 && val !== 1;
          const cellClass = isPrint
            ? isFullDay
              ? 'bg-white font-extrabold text-black'
              : isPartial
                ? 'bg-white font-extrabold text-black'
                : 'bg-white text-black'
            : isFullDay
              ? 'bg-emerald-50/90 font-semibold text-emerald-700'
              : isPartial
                ? 'bg-amber-50 font-semibold text-amber-800'
                : 'text-slate-300';
          return (
            <td
              key={d}
              title={
                val > 0
                  ? `${row.name} · วันที่ ${d}: ทำงาน ${formatMoney(val)} วัน`
                  : `${row.name} · วันที่ ${d}: หยุด / ไม่มีงาน`
              }
              className={`${
                isPrint
                  ? 'border border-black px-0 py-1 text-center tabular-nums leading-tight print:py-[3px]'
                  : 'border-x border-slate-100 px-1 py-1.5 text-center tabular-nums leading-tight'
              } ${cellClass}`}
            >
              {isFullDay ? '✓' : isPartial ? formatMoney(val) : isPrint ? '' : '·'}
            </td>
          );
        })}
        <td
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right font-bold tabular-nums text-black print:py-[3px]'
              : 'whitespace-nowrap bg-amber-50/70 px-2 py-1.5 text-right font-semibold tabular-nums text-ink'
          }
        >
          {formatMoney(rowDays)} วัน
        </td>
        <td
          className={
            isPrint
              ? 'border border-black bg-white px-0.5 py-1 text-right tabular-nums text-black print:py-[3px]'
              : 'whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-muted'
          }
        >
          {formatMoney(row.reportedUnitRate)}
        </td>
        <td
          className={
            isPrint
              ? 'border border-black bg-white px-1 py-1 text-right font-extrabold tabular-nums text-black print:py-[3px]'
              : 'whitespace-nowrap bg-sky-50/50 px-2.5 py-1.5 text-right font-semibold tabular-nums text-ink'
          }
        >
          {formatMoney(rowAmount)}
        </td>
      </tr>
    );
  };

  return (
    <div className={isPrint ? 'space-y-2 bg-white text-black' : ''}>
      {isPrint ? (
        <div className="flex flex-wrap items-baseline justify-between gap-2 bg-white text-black">
          <h4 className="text-sm font-bold text-black print:text-xs">
            รายละเอียดการทำงานรายวัน / 每日出勤明细 (1–{daysCount} · {totals.vehicleCount} คัน/台)
          </h4>
          <p className="text-xs font-semibold text-black print:text-[10px]">
            ✓ = ทำงาน 1 วัน (出勤1天) · ช่องว่าง = หยุด (休息) · รวม/合计{' '}
            {formatMoney(totals.totalDays)} วันรถ/台班
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50 px-4 py-3">
          <div>
            <h4 className="text-sm font-semibold text-ink">
              ตารางบันทึกการทำงานของรถ
            </h4>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span>
                วันที่ {dayNums[0]}–{dayNums[dayNums.length - 1]} · {totals.vehicleCount} คัน · รวม{' '}
                <strong className="text-ink">{formatMoney(totals.totalDays)}</strong> วันรถ
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-emerald-50 text-[11px] font-semibold text-emerald-700">
                  ✓
                </span>
                ทำงาน 1 วัน
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="text-slate-400">·</span> หยุด / ไม่มีงาน
              </span>
            </p>
          </div>
          <div
            role="group"
            aria-label="เลือกช่วงวันตารางการทำงานของรถ"
            className="inline-flex rounded-DEFAULT border border-border bg-white p-0.5 text-xs"
          >
            {(
              [
                { key: 'all', label: `ทั้งเดือน (1–${daysCount})` },
                { key: '1-15', label: 'งวด 1 (1–15)' },
                { key: '16-end', label: `งวด 2 (16–${daysCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={periodFilter === opt.key}
                onClick={() => setPeriodFilter(opt.key)}
                className={`cursor-pointer rounded-sm px-2.5 py-1 font-medium transition-colors ${
                  periodFilter === opt.key
                    ? 'bg-accent text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={isPrint ? 'w-full bg-white' : 'overflow-x-auto bg-white'}>
        <table
          aria-label="ตารางบันทึกการทำงานของรถ"
          className={
            isPrint
              ? 'w-full table-fixed border-collapse border-2 border-black bg-white text-left text-[10px] leading-tight text-black print:text-[8.5px]'
              : 'min-w-full border-collapse text-left text-xs'
          }
        >
          {isPrint ? (
            <colgroup>
              <col style={{ width: '14.5%' }} />
              {dayNums.map((d) => (
                <col key={d} style={{ width: `${70.5 / dayNums.length}%` }} />
              ))}
              <col style={{ width: '4.5%' }} />
              <col style={{ width: '4.5%' }} />
              <col style={{ width: '6%' }} />
            </colgroup>
          ) : null}
          <thead>
            <tr
              className={
                isPrint
                  ? 'border-b-2 border-black bg-white font-bold text-black'
                  : 'border-b border-border bg-slate-100/90 font-medium text-ink'
              }
            >
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1 font-bold'
                    : 'md:sticky md:left-0 md:z-10 bg-slate-100 px-2.5 py-2 font-medium'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      车辆机械
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">ชื่อรถ</span>
                  </>
                ) : (
                  'ชื่อรถ'
                )}
              </th>
              {dayNums.map((d) => {
                const dow = getDayOfWeek(monthKey, d);
                const isSunday = dow === 0;
                return (
                  <th
                    key={d}
                    className={`${
                      isPrint
                        ? 'border border-black bg-white px-0 py-1 text-center font-bold tabular-nums text-black'
                        : 'min-w-[28px] px-1 py-1.5 text-center font-medium tabular-nums'
                    } ${
                      !isPrint && isSunday ? 'bg-rose-50/70 text-rose-700' : ''
                    }`}
                  >
                    <div>{d}</div>
                    {dow >= 0 ? (
                      <div
                        className={
                          isPrint
                            ? 'text-[8px] font-normal text-black print:text-[7px]'
                            : `text-[10px] font-normal ${isSunday ? 'text-rose-600' : 'text-muted'}`
                        }
                      >
                        {THAI_WEEKDAYS[dow]}
                      </div>
                    ) : null}
                  </th>
                );
              })}
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1 text-right font-bold leading-tight'
                    : 'whitespace-nowrap bg-amber-100/80 px-2 py-2 text-right font-medium'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      天数
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">รวมวัน</span>
                  </>
                ) : (
                  'รวมวัน'
                )}
              </th>
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1 text-right font-bold leading-tight'
                    : 'whitespace-nowrap px-2 py-2 text-right font-medium'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      日租
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">เรท/วัน</span>
                  </>
                ) : (
                  'เรท/วัน'
                )}
              </th>
              <th
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1 text-right font-bold leading-tight'
                    : 'whitespace-nowrap bg-sky-50 px-2.5 py-2 text-right font-medium'
                }
              >
                {isPrint ? (
                  <>
                    <span className="block text-xs font-extrabold text-black print:text-[11px]">
                      合计
                    </span>
                    <span className="block text-[7.5px] font-normal text-black">ยอดรวม</span>
                  </>
                ) : (
                  'ยอดรวม'
                )}
              </th>
            </tr>
          </thead>

          <tbody>
            {excavatorRows.length > 0 ? (
              <>
                <tr
                  className={
                    isPrint
                      ? 'border-y-2 border-black bg-white text-black'
                      : 'border-y border-sky-200/80 bg-sky-50/60 text-sky-950'
                  }
                >
                  <td
                    colSpan={totalColSpan}
                    className={
                      isPrint
                        ? 'border border-black bg-white px-1.5 py-1 font-bold text-black print:py-[3px]'
                        : 'px-3 py-1.5 text-xs font-semibold'
                    }
                  >
                    {isPrint
                      ? `รถแมคโคร (${excavatorRows.length} คัน) / 挖掘机 (${excavatorRows.length} 台)`
                      : `รถแมคโคร (${excavatorRows.length} คัน)`}
                  </td>
                </tr>
                {excavatorRows.map((row, idx) => renderVehicleRow(row, idx + 1))}
              </>
            ) : null}

            {truckRows.length > 0 ? (
              <>
                <tr
                  className={
                    isPrint
                      ? 'border-y-2 border-black bg-white text-black'
                      : 'border-y border-indigo-200/80 bg-indigo-50/60 text-indigo-950'
                  }
                >
                  <td
                    colSpan={totalColSpan}
                    className={
                      isPrint
                        ? 'border border-black bg-white px-1.5 py-1 font-bold text-black print:py-[3px]'
                        : 'px-3 py-1.5 text-xs font-semibold'
                    }
                  >
                    {isPrint
                      ? `รถบรรทุก (${truckRows.length} คัน) / 卡车 (${truckRows.length} 台)`
                      : `รถบรรทุก (${truckRows.length} คัน)`}
                  </td>
                </tr>
                {truckRows.map((row, idx) =>
                  renderVehicleRow(row, excavatorRows.length + idx + 1),
                )}
              </>
            ) : null}
          </tbody>

          <tfoot>
            <tr
              className={
                isPrint
                  ? 'border-t-2 border-black bg-white text-black'
                  : 'border-t-2 border-border bg-orange-50/90 font-semibold text-ink'
              }
            >
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1.5 print:py-1'
                    : 'md:sticky md:left-0 md:z-10 bg-orange-50 px-2.5 py-2'
                }
              />
              {dayNums.map((d) => (
                <td
                  key={d}
                  className={
                    isPrint
                      ? 'border border-black bg-white px-0 py-1.5 print:py-1'
                      : 'px-1 py-2'
                  }
                />
              ))}
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 print:py-1'
                    : 'bg-amber-100/80 px-2 py-2'
                }
              />
              <td
                className={
                  isPrint
                    ? 'border border-black bg-white px-0.5 py-1.5 print:py-1'
                    : 'px-2 py-2'
                }
              />
              <td
                data-report-total={isPrint ? 'true' : undefined}
                className={
                  isPrint
                    ? 'border border-black bg-white px-1 py-1.5 text-right font-bold tabular-nums text-red-600 print:py-1'
                    : 'whitespace-nowrap bg-sky-100/70 px-2.5 py-2 text-right tabular-nums'
                }
              >
                {formatMoney(totals.totalAmount)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
