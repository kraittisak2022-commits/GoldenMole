import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Download, Plus, Printer } from 'lucide-react';
import BillDocument from '../components/bill/BillDocument';
import BillSpread, { BillA5Page } from '../components/bill/BillSpread';
import ScaledSheet from '../components/bill/ScaledSheet';
import { billFromOrder, billFromQuotation, billFromStatement, type BillData } from '../components/bill/billData';
import Button from '../components/ui/Button';
import { ErrorBox, Loading } from '../components/ui/States';
import { useCatalog } from '../context/CatalogProvider';
import { getOrder, getOrdersByIds } from '../data/orders';
import { getQuotation } from '../data/quotations';
import { getStatement } from '../data/statements';
import { useAsync } from '../hooks/useAsync';
import { formatMoney } from '../lib/format';

type CopyMode = 'original' | 'both';
type Paper = 'a4' | 'a5';

/** A4 sides at 96dpi */
const A4_SHORT_PX = 794;
const A4_LONG_PX = 1123;

const PAPER_KEY = 'ss-bill-paper';

function readPaper(): Paper {
  try {
    return localStorage.getItem(PAPER_KEY) === 'a5' ? 'a5' : 'a4';
  } catch {
    return 'a4';
  }
}

export default function BillPage({ mode }: { mode: 'order' | 'statement' | 'quotation' }) {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const created = params.get('created') === '1';
  const { settings, zoneById, driverById } = useCatalog();
  const [docKind, setDocKind] = useState<'delivery' | 'receipt' | null>(null);
  const [copies, setCopies] = useState<CopyMode>('both');
  const [paper, setPaperState] = useState<Paper>(readPaper);
  const [saving, setSaving] = useState(false);

  const setPaper = (p: Paper) => {
    setPaperState(p);
    try {
      localStorage.setItem(PAPER_KEY, p);
    } catch {
      // private mode: the choice just isn't remembered
    }
  };
  const sheetRef = useRef<HTMLDivElement>(null);

  const { data, error, loading } = useAsync(async () => {
    if (mode === 'order') {
      const order = await getOrder(id);
      return order ? { order, statement: null, quotation: null, orders: [] } : null;
    }
    if (mode === 'quotation') {
      const quotation = await getQuotation(id);
      return quotation ? { order: null, statement: null, quotation, orders: [] } : null;
    }
    const statement = await getStatement(id);
    if (!statement) return null;
    return { order: null, statement, quotation: null, orders: await getOrdersByIds(statement.orderIds) };
  }, [mode, id]);

  const order = data?.order ?? null;
  const quotation = data?.quotation ?? null;
  const kind = docKind ?? (order?.paymentStatus === 'paid' && order.receiptNo ? 'receipt' : 'delivery');

  const bill: BillData | null = useMemo(() => {
    if (!data) return null;
    if (data.order) return billFromOrder(data.order, kind, zoneById(data.order.zoneId), driverById(data.order.driverId));
    if (data.quotation) return billFromQuotation(data.quotation, zoneById(data.quotation.zoneId), driverById(data.quotation.driverId));
    if (data.statement) return billFromStatement(data.statement, data.orders);
    return null;
  }, [data, kind, zoneById, driverById]);

  if (loading && !data) return <Loading page />;
  if (error) return <div className="p-4"><ErrorBox message={error} /></div>;
  if (!bill) return <div className="p-4"><ErrorBox message="ไม่พบเอกสาร" /></div>;

  const backTo = order ? `/orders/${order.id}` : quotation ? `/quotations/${quotation.id}` : '/statements';

  const savePng = async () => {
    if (!sheetRef.current) return;
    setSaving(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(sheetRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        onclone: (doc) => {
          doc.querySelectorAll<HTMLElement>('.bill-scale, .bill-fit').forEach((el) => {
            el.style.transform = 'none';
          });
          doc.querySelectorAll<HTMLElement>('.bill-half').forEach((el) => {
            el.style.overflow = 'visible';
          });
        },
      });
      const link = document.createElement('a');
      link.download = `${bill.docNo}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-white print:min-h-0">
      <header className="no-print sticky top-0 z-30 border-b border-border bg-surface/95 pt-safe-top backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2 px-3 py-2">
          <Link
            to={backTo}
            aria-label="กลับ"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded text-muted hover:bg-subtle hover:text-ink"
          >
            <ArrowLeft size={20} aria-hidden />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold tabular-nums">{bill.docNo}</p>
            <p className="truncate text-xs text-muted">
              {bill.customer.name} · {formatMoney(bill.total)} บาท
            </p>
          </div>
          <Button variant="secondary" onClick={savePng} disabled={saving} aria-label="บันทึกเป็นรูป">
            <Download size={18} aria-hidden /> <span className="hidden sm:inline">{saving ? 'กำลังบันทึก…' : 'บันทึกรูป'}</span>
          </Button>
          <Button onClick={() => window.print()}>
            <Printer size={18} aria-hidden /> พิมพ์
          </Button>
        </div>
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2 px-3 pb-2">
          {order ? (
            <Segmented
              label="ประเภทเอกสาร"
              value={kind}
              onChange={(v) => setDocKind(v as 'delivery' | 'receipt')}
              options={[
                { value: 'delivery', label: 'ใบส่งของ' },
                ...(order.receiptNo ? [{ value: 'receipt', label: 'ใบเสร็จรับเงิน' }] : []),
              ]}
            />
          ) : null}
          <Segmented
            label="ขนาดกระดาษ"
            value={paper}
            onChange={(v) => setPaper(v as Paper)}
            options={[
              { value: 'a4', label: 'กระดาษ A4' },
              { value: 'a5', label: 'กระดาษ A4 แนวตั้ง' },
            ]}
          />
          <Segmented
            label="จำนวนชุดที่พิมพ์"
            value={copies}
            onChange={(v) => setCopies(v as CopyMode)}
            options={[
              { value: 'both', label: 'ต้นฉบับ + สำเนา' },
              { value: 'original', label: 'ต้นฉบับอย่างเดียว' },
            ]}
          />
        </div>
      </header>

      {created ? (
        <div className="no-print mx-auto mt-3 max-w-4xl px-3">
          <div className="flex flex-wrap items-center gap-3 rounded border border-emerald-200 bg-success-soft px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 size={18} aria-hidden />
            {quotation ? (
              <>
                <span className="flex-1">บันทึกใบเสนอราคาเรียบร้อย พิมพ์หรือบันทึกรูปส่งให้ลูกค้าได้เลย</span>
                <Button onClick={() => navigate(`/new?quotation=${quotation.id}`, { replace: true })}>
                  สร้างออเดอร์จากใบเสนอราคานี้
                </Button>
                <Button variant="secondary" onClick={() => navigate('/quotations/new', { replace: true })}>
                  <Plus size={16} aria-hidden /> ใบเสนอราคาถัดไป
                </Button>
              </>
            ) : (
              <>
                <span className="flex-1">บันทึกออเดอร์เรียบร้อย พิมพ์บิลหรือบันทึกรูปส่งให้ลูกค้าได้เลย</span>
                <Button variant="secondary" onClick={() => navigate('/new', { replace: true })}>
                  <Plus size={16} aria-hidden /> ออเดอร์ถัดไป
                </Button>
              </>
            )}
          </div>
        </div>
      ) : null}

      <style>{`@page { size: ${paper === 'a4' && copies === 'both' ? 'A4 landscape' : 'A4 portrait'}; }`}</style>
      <main className="bill-print-root mx-auto max-w-6xl p-3 sm:p-6">
        {paper === 'a5' ? (
          <>
            <p className="no-print mb-2 text-center text-xs text-muted">
              {copies === 'both'
                ? 'กระดาษ A4 แนวตั้ง · ข้อมูลอยู่ครึ่งบนของแผ่น · 2 แผ่น ต้นฉบับแล้วตามด้วยสำเนา'
                : 'กระดาษ A4 แนวตั้ง · ข้อมูลอยู่ครึ่งบนของแผ่น · ต้นฉบับ 1 แผ่น'}
            </p>
            <div className="bill-a5-stack mx-auto flex flex-col gap-4 print:gap-0" style={{ maxWidth: A4_SHORT_PX }}>
              {(copies === 'both' ? (['original', 'copy'] as const) : (['original'] as const)).map((c) => (
                <ScaledSheet key={c} widthPx={A4_SHORT_PX}>
                  <BillA5Page>
                    <BillDocument
                      ref={c === 'original' ? sheetRef : undefined}
                      bill={bill}
                      copy={c}
                      company={settings.company}
                      payment={settings.payment}
                    />
                  </BillA5Page>
                </ScaledSheet>
              ))}
            </div>
          </>
        ) : copies === 'both' ? (
          <>
            <p className="no-print mb-2 text-center text-xs text-muted">กระดาษ A4 แนวนอน · ต้นฉบับซ้าย สำเนาขวา (ขนาด A5) ตัดตามเส้นประ</p>
            <ScaledSheet widthPx={A4_LONG_PX}>
              <BillSpread
                left={<BillDocument ref={sheetRef} bill={bill} copy="original" company={settings.company} payment={settings.payment} />}
                right={<BillDocument bill={bill} copy="copy" company={settings.company} payment={settings.payment} />}
              />
            </ScaledSheet>
          </>
        ) : (
          <>
            <p className="no-print mb-2 text-center text-xs text-muted">กระดาษ A4 แนวตั้ง · ต้นฉบับเต็มแผ่น</p>
            <div className="mx-auto max-w-4xl">
              <ScaledSheet widthPx={A4_SHORT_PX}>
                <BillDocument ref={sheetRef} bill={bill} copy="original" company={settings.company} payment={settings.payment} size="a4" />
              </ScaledSheet>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Segmented({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex rounded border border-border bg-surface p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={[
            'min-h-10 rounded px-3 text-sm font-medium transition-colors cursor-pointer',
            value === o.value ? 'bg-primary text-primary-foreground' : 'text-muted hover:text-ink',
          ].join(' ')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
