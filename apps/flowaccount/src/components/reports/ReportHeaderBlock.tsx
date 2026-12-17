import type { ReactNode } from 'react';

interface HeaderProps {
  docCode: string;
  title: string;
  subtitle: string;
  periodLabel: string;
  printedAtLabel: string;
  printedBy?: string;
  monochrome?: boolean;
}

export function ReportHeaderBlock({
  docCode,
  title,
  subtitle,
  periodLabel,
  printedAtLabel,
  printedBy,
  monochrome = false,
}: HeaderProps) {
  if (monochrome) {
    return (
      <header className="border-b-[3px] border-black bg-white pb-3 text-black print:pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-black">
            <span>GoldenMole · FlowAccount</span>
            <span className="border border-black px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums">
              {docCode}
            </span>
          </div>
          <div
            data-testid="report-header-period"
            className="inline-flex items-center gap-1.5 border border-black px-2.5 py-0.5 text-xs font-bold leading-snug text-black tabular-nums sm:text-sm"
          >
            <span>งวดประจำเดือน</span>
            <span aria-hidden className="h-3 w-px bg-black" />
            <span>{periodLabel}</span>
          </div>
        </div>

        <h2 className="mt-1.5 text-2xl font-extrabold leading-tight tracking-tight text-black sm:text-[26px]">
          {title}
        </h2>

        <div className="mt-1 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 print:flex-row print:items-baseline print:justify-between print:gap-3">
          <p className="min-w-0 flex-1 text-sm leading-snug text-black">{subtitle}</p>
          <div
            data-testid="report-header-meta"
            className="flex shrink-0 flex-wrap items-center gap-x-2 text-xs leading-snug text-black tabular-nums print:whitespace-nowrap"
          >
            <span>พิมพ์เมื่อ {printedAtLabel}</span>
            {printedBy ? (
              <>
                <span aria-hidden>·</span>
                <span>ผู้จัดพิมพ์ {printedBy}</span>
              </>
            ) : null}
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="border-b-2 border-slate-900 pb-3 print:pb-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-muted print:text-[10px]">
          <span aria-hidden className="inline-block h-3 w-1 rounded-full bg-gold" />
          <span className="uppercase">GoldenMole · FlowAccount</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none tracking-wider text-slate-600 ring-1 ring-inset ring-slate-200/90 tabular-nums">
            {docCode}
          </span>
        </div>
        <div
          data-testid="report-header-period"
          className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/90 bg-sky-50/75 px-2.5 py-0.5 text-xs leading-snug tabular-nums print:border-slate-300 print:bg-slate-50 print:px-2 print:text-[10.5px]"
        >
          <span className="font-medium text-sky-800/80 print:text-slate-600">งวดประจำเดือน</span>
          <span aria-hidden className="h-3 w-px bg-sky-200 print:bg-slate-300" />
          <span className="font-semibold text-ink">{periodLabel}</span>
        </div>
      </div>

      <h2 className="mt-1.5 text-xl font-bold leading-tight tracking-tight text-ink sm:text-[22px] print:mt-1 print:text-lg">
        {title}
      </h2>

      <div className="mt-1 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 print:mt-0.5 print:flex-row print:items-baseline print:justify-between print:gap-3">
        <p className="min-w-0 flex-1 text-xs leading-snug text-muted print:text-[10px]">
          {subtitle}
        </p>
        <div
          data-testid="report-header-meta"
          className="flex shrink-0 flex-wrap items-center gap-x-2 text-[11px] leading-snug text-muted tabular-nums sm:whitespace-nowrap print:whitespace-nowrap print:text-[10px]"
        >
          <span>
            พิมพ์เมื่อ <span className="font-medium text-slate-700">{printedAtLabel}</span>
          </span>
          {printedBy ? (
            <>
              <span aria-hidden className="text-slate-300">
                ·
              </span>
              <span>
                ผู้จัดพิมพ์ <span className="font-medium text-slate-700">{printedBy}</span>
              </span>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}

interface SignatureProps {
  leftRole: ReactNode;
  middleRole: ReactNode;
  rightRole: ReactNode;
  dateLabel?: ReactNode;
  monochrome?: boolean;
}

export function ReportSignatureBlock({
  leftRole,
  middleRole,
  rightRole,
  dateLabel,
  monochrome = false,
}: SignatureProps) {
  if (monochrome) {
    const renderedDate = dateLabel ?? (
      <p className="mt-1.5 text-sm text-black">วันที่ ...... / ...... / ............</p>
    );
    return (
      <footer className="print-avoid-break mt-12 grid grid-cols-1 gap-8 border-t-2 border-black bg-white pt-8 text-center text-base text-black sm:grid-cols-3 print:grid-cols-3">
        <div>
          <div className="mx-auto mb-3 h-12 w-full max-w-[12rem] border-b-2 border-black" />
          <div className="text-black">{leftRole}</div>
          {renderedDate}
        </div>
        <div>
          <div className="mx-auto mb-3 h-12 w-full max-w-[12rem] border-b-2 border-black" />
          <div className="text-black">{middleRole}</div>
          {renderedDate}
        </div>
        <div>
          <div className="mx-auto mb-3 h-12 w-full max-w-[12rem] border-b-2 border-black" />
          <div className="text-black">{rightRole}</div>
          {renderedDate}
        </div>
      </footer>
    );
  }

  return (
    <footer className="print-avoid-break mt-10 grid grid-cols-1 gap-6 border-t border-border pt-8 text-center text-xs text-muted sm:grid-cols-3 print:grid-cols-3">
      <div>
        <div className="mx-auto mb-2 h-10 w-full max-w-[10rem] border-b border-slate-400" />
        <p className="font-medium text-ink">{leftRole}</p>
        <p className="mt-1">วันที่ ...... / ...... / ............</p>
      </div>
      <div>
        <div className="mx-auto mb-2 h-10 w-full max-w-[10rem] border-b border-slate-400" />
        <p className="font-medium text-ink">{middleRole}</p>
        <p className="mt-1">วันที่ ...... / ...... / ............</p>
      </div>
      <div>
        <div className="mx-auto mb-2 h-10 w-full max-w-[10rem] border-b border-slate-400" />
        <p className="font-medium text-ink">{rightRole}</p>
        <p className="mt-1">วันที่ ...... / ...... / ............</p>
      </div>
    </footer>
  );
}
