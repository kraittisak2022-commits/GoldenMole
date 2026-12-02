interface HeaderProps {
  docCode: string;
  title: string;
  subtitle: string;
  periodLabel: string;
  printedAtLabel: string;
  printedBy?: string;
}

export function ReportHeaderBlock({
  docCode,
  title,
  subtitle,
  periodLabel,
  printedAtLabel,
  printedBy,
}: HeaderProps) {
  return (
    <header className="border-b-2 border-slate-900 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">
            GoldenMole · FlowAccount · เอกสารรายงานประจำเดือน ({docCode})
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h2>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
        </div>
        <div className="rounded-md border border-border bg-slate-50 px-3 py-2 text-right text-xs text-muted">
          <p className="font-semibold text-ink">งวดประจำเดือน: {periodLabel}</p>
          <p className="mt-0.5">พิมพ์เมื่อ: {printedAtLabel}</p>
          {printedBy ? <p className="mt-0.5">ผู้จัดพิมพ์: {printedBy}</p> : null}
        </div>
      </div>
    </header>
  );
}

interface SignatureProps {
  leftRole: string;
  middleRole: string;
  rightRole: string;
}

export function ReportSignatureBlock({ leftRole, middleRole, rightRole }: SignatureProps) {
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
