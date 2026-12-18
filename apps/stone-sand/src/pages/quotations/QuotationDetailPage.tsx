import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Copy,
  ExternalLink,
  FileText,
  Link2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  ShoppingCart,
  Store,
  Trash2,
  Truck,
  Unlink,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { lineDiscount, totalCubic } from '../../calc/pricing';
import DocumentPickerModal from '../../components/DocumentPickerModal';
import DeliveryMap from '../../components/map/DeliveryMap';
import QuotationEditModal from '../../components/QuotationEditModal';
import SourceBadge from '../../components/SourceBadge';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Field from '../../components/ui/Field';
import { ErrorBox, Loading } from '../../components/ui/States';
import Textarea from '../../components/ui/Textarea';
import { useCatalog } from '../../context/CatalogProvider';
import { deleteQuotation, getQuotation, linkOrderQuotation, setQuotationStatus, updateQuotation } from '../../data/quotations';
import { useAsync } from '../../hooks/useAsync';
import {
  deliveryFeeFormula,
  formatDateShort,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatPhone,
  googleMapsUrl,
} from '../../lib/format';
import { isQuotationExpired, quotationBadge } from '../../lib/quotationLink';
import {
  PAYMENT_METHOD_LABEL,
  QUOTATION_STATUS_LABEL,
  type Quotation,
  type QuotationStatus,
  type StatusLogEntry,
} from '../../types';

export default function QuotationDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const by = user?.displayName || user?.username || '';
  const navigate = useNavigate();
  const { zoneById, driverById } = useCatalog();
  const { data: quotation, error, loading, setData } = useAsync(() => getQuotation(id), [id], 'quotation');

  const [editing, setEditing] = useState(false);
  const [pickingOrder, setPickingOrder] = useState(false);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!quotation) return;
    setNote(quotation.note);
  }, [quotation?.id, quotation?.note]);

  if (loading && !quotation) return <Loading />;
  if (error) return <ErrorBox message={error} />;
  if (!quotation) return <ErrorBox message="ไม่พบใบเสนอราคา" />;

  const q = quotation;
  const zone = zoneById(q.zoneId);
  const driver = driverById(q.driverId);
  const delivery = q.fulfillment === 'delivery';
  const badge = quotationBadge(q);
  const expired = isQuotationExpired(q);
  const linkedOrders = q.orders ?? [];
  const activeOrders = linkedOrders.filter((o) => !o.cancelled);

  const run = async (key: string, fn: () => Promise<Quotation>) => {
    setBusy(key);
    setActionError('');
    try {
      setData(await fn());
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ทำรายการไม่สำเร็จ');
    } finally {
      setBusy('');
    }
  };

  const reloadQuotation = async () => {
    const next = await getQuotation(q.id);
    if (!next) throw new Error('ไม่พบใบเสนอราคา');
    return next;
  };

  const handleLinkOrder = (orderId: string) =>
    run('link-order', async () => {
      await linkOrderQuotation(orderId, q.id, by);
      return reloadQuotation();
    });

  const handleUnlinkOrder = (orderId: string) =>
    run(`unlink-${orderId}`, async () => {
      await linkOrderQuotation(orderId, null, by);
      return reloadQuotation();
    });

  const toggleCancel = () => {
    const nextStatus: QuotationStatus =
      q.status === 'cancelled' ? (activeOrders.length > 0 ? 'ordered' : 'open') : 'cancelled';
    const msg =
      q.status === 'cancelled'
        ? 'กู้คืนใบเสนอราคานี้?'
        : 'ยกเลิกใบเสนอราคานี้? เอกสารจะแสดงว่ายกเลิก';
    if (!window.confirm(msg)) return;
    void run('cancel', () => setQuotationStatus(q.id, nextStatus, by));
  };

  const removeQuotation = async () => {
    if (!window.confirm(`ลบใบเสนอราคา ${q.quotationNo} ถาวร? กู้คืนไม่ได้`)) return;
    setBusy('delete');
    setActionError('');
    try {
      await deleteQuotation(q.id);
      navigate('/quotations', { replace: true });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ลบไม่สำเร็จ');
      setBusy('');
    }
  };

  const saveNote = () =>
    run('note', () =>
      updateQuotation(
        q,
        {
          quotationDate: q.quotationDate,
          validUntil: q.validUntil,
          items: q.items,
          deliveryAddress: q.deliveryAddress,
          truckSize: q.truckSize,
          trips: q.trips,
          feePerCubic: q.feePerCubic,
          feePerTrip: q.feePerTrip,
          remoteSurcharge: q.remoteSurcharge,
          deliveryDiscount: q.deliveryDiscount,
          discountType: q.discountType,
          discountValue: q.discountValue,
          paymentMethod: q.paymentMethod,
          note,
        },
        by,
      ),
    );

  return (
    <div className="mx-auto max-w-3xl" data-quotation-id={q.id} data-status={q.status}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            to="/quotations"
            aria-label="กลับไปหน้าใบเสนอราคา"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded text-muted hover:bg-subtle hover:text-ink"
          >
            <ArrowLeft size={20} aria-hidden />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tabular-nums">{q.quotationNo}</h1>
              <SourceBadge source={q.source} long />
            </div>
            <p className="text-sm text-muted">
              {formatDateShort(q.quotationDate)}
              {q.validUntil ? ` · ยืนราคาถึง ${formatDateShort(q.validUntil)}` : ''}
              {q.createdBy ? ` · โดย ${q.createdBy}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {q.status !== 'cancelled' ? (
            <Link
              to={`/new?quotation=${q.id}`}
              className="inline-flex min-h-11 items-center gap-2 rounded bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
            >
              <ShoppingCart size={16} aria-hidden />
              {activeOrders.length > 0 ? 'สร้างออเดอร์เพิ่ม' : 'สร้างออเดอร์จากใบเสนอราคานี้'}
            </Link>
          ) : null}
          <Link
            to={`/bill/quotation/${q.id}`}
            className="inline-flex min-h-11 items-center gap-2 rounded border border-border bg-surface px-4 text-sm font-medium text-ink hover:bg-subtle"
          >
            <FileText size={16} aria-hidden /> ดู / พิมพ์ใบเสนอราคา
          </Link>
          {q.status !== 'cancelled' ? (
            <Button variant="secondary" onClick={() => setEditing(true)} disabled={!!busy}>
              <Pencil size={16} aria-hidden /> แก้ไข
            </Button>
          ) : null}
          <Link
            to={`/quotations/new?copy=${q.id}`}
            className="inline-flex min-h-11 items-center gap-2 rounded border border-border bg-surface px-4 text-sm font-medium text-ink hover:bg-subtle"
          >
            <Copy size={16} aria-hidden /> คัดลอก
          </Link>
        </div>
      </div>

      {q.status === 'cancelled' ? (
        <div className="mb-4 flex items-center gap-2 rounded border border-red-200 bg-destructive-soft px-4 py-3 text-sm text-red-700">
          <Ban size={18} aria-hidden /> ใบเสนอราคานี้ถูกยกเลิกแล้ว
        </div>
      ) : null}
      {actionError ? (
        <div className="mb-4">
          <ErrorBox message={actionError} />
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        <Card className="p-4">
          <SectionTitle>สถานะและการเชื่อมโยงออเดอร์</SectionTitle>
          <div className="flex flex-col divide-y divide-border">
            <div className="flex flex-col gap-2 pb-3">
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium">สถานะใบเสนอราคา</p>
                <Badge tone={badge.tone}>{badge.label}</Badge>
              </div>
              <p className="text-sm text-muted">
                วิธีชำระเงิน: {q.paymentMethod ? PAYMENT_METHOD_LABEL[q.paymentMethod] : 'ตามตกลง'}
                {q.validUntil
                  ? ` · ยืนราคาถึง ${formatDateShort(q.validUntil)}${expired ? ' (เลยกำหนดยืนราคา)' : ''}`
                  : ''}
              </p>
              {q.status !== 'cancelled' && activeOrders.length === 0 ? (
                <div
                  className="grid grid-cols-2 gap-1 rounded border border-border p-1"
                  role="radiogroup"
                  aria-label="สถานะใบเสนอราคา"
                >
                  {(['open', 'approved'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      role="radio"
                      aria-checked={q.status === st}
                      disabled={!!busy}
                      onClick={() => q.status !== st && run(`status-${st}`, () => setQuotationStatus(q.id, st, by))}
                      className={[
                        'min-h-11 rounded px-2 text-sm font-medium transition-colors cursor-pointer',
                        q.status === st ? 'bg-primary text-primary-foreground' : 'text-muted hover:bg-subtle',
                      ].join(' ')}
                    >
                      {QUOTATION_STATUS_LABEL[st]}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 pt-3">
              <p className="font-medium">ออเดอร์ที่เชื่อมโยง</p>
              {linkedOrders.length ? (
                <ul className="flex flex-col gap-2">
                  {linkedOrders.map((o) => (
                    <li
                      key={o.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-subtle/40 px-3 py-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/orders/${o.id}`} className="font-semibold text-primary underline tabular-nums">
                          {o.orderNo}
                        </Link>
                        <span className="text-muted">{formatDateShort(o.orderDate)}</span>
                        <span className="font-medium tabular-nums">{formatMoney(o.total)} บาท</span>
                        {o.cancelled ? <Badge tone="danger">ยกเลิก</Badge> : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUnlinkOrder(o.id)}
                        disabled={!!busy}
                        className="inline-flex min-h-9 items-center gap-1 rounded px-2 text-xs font-medium text-muted hover:bg-subtle hover:text-ink cursor-pointer disabled:opacity-50"
                      >
                        <Unlink size={14} aria-hidden /> ยกเลิกการเชื่อม
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">ยังไม่มีออเดอร์ที่เชื่อมโยง</p>
              )}

              {q.status !== 'cancelled' ? (
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/new?quotation=${q.id}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded border border-border bg-surface px-3 text-sm font-medium text-ink hover:bg-subtle"
                  >
                    <Plus size={16} aria-hidden /> สร้างออเดอร์ใหม่จากใบเสนอราคานี้
                  </Link>
                  <Button variant="secondary" onClick={() => setPickingOrder(true)} disabled={!!busy}>
                    <Link2 size={16} aria-hidden /> เชื่อมกับออเดอร์ที่มีอยู่แล้ว
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <SectionTitle>ลูกค้า</SectionTitle>
          <p className="font-medium">{q.customer.name}</p>
          {q.customer.phone ? (
            <a href={`tel:${q.customer.phone}`} className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm text-primary">
              <Phone size={14} aria-hidden /> {formatPhone(q.customer.phone)}
            </a>
          ) : null}
          {q.customer.address ? <p className="text-sm text-muted">{q.customer.address}</p> : null}
          {q.customer.taxId ? <p className="text-sm text-muted">เลขผู้เสียภาษี: {q.customer.taxId}</p> : null}
          <Link to={`/customers?open=${q.customerId}`} className="mt-2 inline-block text-sm text-primary underline">
            ดูประวัติลูกค้า
          </Link>
        </Card>

        <Card className="overflow-hidden">
          <div className="px-4 pt-4">
            <SectionTitle>รายการสินค้า</SectionTitle>
          </div>
          <ul className="divide-y divide-border border-t border-border">
            {q.items.map((it) => (
              <li key={it.id ?? it.name} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{it.name}</p>
                  <p className="text-muted">
                    {formatNumber(it.quantity)} {it.unit} × {formatNumber(it.unitPrice)}
                  </p>
                  {it.discountPerUnit ? (
                    <p className="text-success">
                      ลด{it.unit}ละ {formatNumber(it.discountPerUnit)} บาท (-
                      {formatMoney(lineDiscount(it.unitPrice, it.quantity, it.discountPerUnit))})
                    </p>
                  ) : null}
                </div>
                <p className="tabular-nums">{formatMoney(it.amount)}</p>
              </li>
            ))}
          </ul>
          <dl className="flex flex-col gap-1 border-t border-border px-4 py-3 text-sm">
            <TotalRow label="ค่าสินค้า" value={formatMoney(q.subtotal)} />
            {delivery ? (
              <TotalRow
                label={`ค่าจัดส่ง (${deliveryFeeFormula({ ...q, cubic: totalCubic(q.items) })})`}
                value={formatMoney(q.deliveryTotal)}
              />
            ) : null}
            {q.deliveryDiscount ? <TotalRow label="ส่วนลดค่าส่ง" value={`-${formatMoney(q.deliveryDiscount)}`} /> : null}
            {q.discountAmount - q.deliveryDiscount > 0 ? (
              <TotalRow
                label={
                  q.items.some((it) => it.discountPerUnit)
                    ? 'ส่วนลด (ต่อคิว + ท้ายบิล)'
                    : `ส่วนลด${q.discountType === 'percent' ? ` ${formatNumber(q.discountValue)}%` : ''}`
                }
                value={`-${formatMoney(q.discountAmount - q.deliveryDiscount)}`}
              />
            ) : null}
            <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2">
              <dt className="font-semibold">ยอดสุทธิ</dt>
              <dd className="text-xl font-bold tabular-nums text-primary">{formatMoney(q.total)}</dd>
            </div>
          </dl>
        </Card>

        {delivery ? (
          <Card className="p-4">
            <SectionTitle>
              <Truck size={16} aria-hidden /> การจัดส่ง
            </SectionTitle>
            <div className="mb-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Info label="ตำบล" value={zone?.name ?? '—'} />
              <Info
                label="รถ"
                value={q.trips > 0 && q.truckSize ? `${q.truckSize} คิว × ${q.trips}` : q.trips === 0 ? 'เหมาตามคิว' : '—'}
              />
              <Info
                label="ระยะจากถนนใหญ่"
                value={q.roadDistanceKm != null ? `${formatNumber(q.roadDistanceKm)} กม.` : '—'}
              />
              {q.feePerCubic > 0 ? (
                <Info
                  label="ค่าส่ง"
                  value={`${formatNumber(q.feePerCubic)}/คิว${q.feePerTrip ? ` + ${formatNumber(q.feePerTrip)}/เที่ยว` : ''}${q.remoteSurcharge ? ` + เหมา ${formatNumber(q.remoteSurcharge)}` : ''}`}
                />
              ) : q.trips === 0 ? (
                <Info label="ค่าส่งเหมา" value={formatNumber(q.deliveryTotal)} />
              ) : (
                <Info label="ค่าส่ง/เที่ยว" value={formatNumber(q.feePerTrip)} />
              )}
            </div>
            {driver ? <p className="mb-2 text-sm text-muted">คนขับที่ระบุ: {driver.name}</p> : null}
            {q.deliveryAddress ? (
              <p className="mb-3 flex items-start gap-1.5 text-sm">
                <MapPin size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden /> {q.deliveryAddress}
              </p>
            ) : null}
            {q.pinLat != null && q.pinLng != null ? (
              <div className="flex flex-col gap-2">
                <DeliveryMap value={{ lat: q.pinLat, lng: q.pinLng }} height={220} readOnly />
                <a
                  href={googleMapsUrl(q.pinLat, q.pinLng)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-medium text-primary"
                >
                  <ExternalLink size={14} aria-hidden /> เปิดใน Google Maps
                </a>
              </div>
            ) : null}
          </Card>
        ) : (
          <Card className="flex items-center gap-3 p-4 text-sm text-muted">
            <Store size={18} className="text-primary" aria-hidden /> ลูกค้ามารับเองที่ท่าทราย
          </Card>
        )}

        <Card className="p-4">
          <Field id="q-note" label="หมายเหตุ">
            <Textarea
              id="q-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={q.status === 'cancelled'}
            />
          </Field>
          {note !== q.note && q.status !== 'cancelled' ? (
            <Button className="mt-2" onClick={saveNote} disabled={!!busy}>
              บันทึกหมายเหตุ
            </Button>
          ) : null}
        </Card>

        <Card className="p-4">
          <SectionTitle>ประวัติ</SectionTitle>
          <ol className="flex flex-col gap-2">
            {[...q.statusLog].reverse().map((entry, i) => (
              <li key={`${entry.at}-${i}`} className="flex gap-3 text-sm">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary/60" aria-hidden />
                <span className="flex-1">
                  {logLabel(entry)}
                  <span className="block text-xs text-muted">
                    {formatDateTime(entry.at)}
                    {entry.by ? ` · ${entry.by}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Card>

        <div className="flex flex-wrap justify-end gap-2">
          {activeOrders.length === 0 ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={removeQuotation}
              disabled={!!busy}
            >
              <Trash2 size={16} aria-hidden /> ลบใบเสนอราคา
            </Button>
          ) : null}
          {q.status === 'cancelled' || activeOrders.length === 0 ? (
            <Button variant={q.status === 'cancelled' ? 'secondary' : 'ghost'} onClick={toggleCancel} disabled={!!busy}>
              {q.status === 'cancelled' ? <RotateCcw size={16} aria-hidden /> : <Ban size={16} aria-hidden />}
              {q.status === 'cancelled' ? 'กู้คืนใบเสนอราคา' : 'ยกเลิกใบเสนอราคา'}
            </Button>
          ) : null}
        </div>
      </div>

      {editing ? (
        <QuotationEditModal
          quotation={q}
          by={by}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            setEditing(false);
            setData(next);
          }}
        />
      ) : null}

      <DocumentPickerModal
        open={pickingOrder}
        onClose={() => setPickingOrder(false)}
        mode="order-only"
        sourceFilter={q.source}
        title="เลือกออเดอร์ที่จะเชื่อมโยง"
        onPickOrder={(o) => {
          void handleLinkOrder(o.id);
        }}
      />
    </div>
  );
}

function logLabel(e: StatusLogEntry): string {
  const [kind, arg] = e.event.split(':');
  switch (kind) {
    case 'created':
      return arg ? `สร้างใบเสนอราคา (จากออเดอร์ ${arg})` : 'สร้างใบเสนอราคา';
    case 'edited':
      return 'แก้ไขใบเสนอราคา';
    case 'status':
      return `สถานะ: ${QUOTATION_STATUS_LABEL[arg as QuotationStatus] ?? arg}`;
    case 'ordered':
      return arg ? `เชื่อมกับออเดอร์ ${arg}` : 'เปิดออเดอร์แล้ว';
    case 'unlinked':
      return arg ? `ยกเลิกการเชื่อมออเดอร์ ${arg}` : 'ยกเลิกการเชื่อมออเดอร์';
    case 'cancelled':
      return 'ยกเลิกใบเสนอราคา';
    case 'restored':
      return 'กู้คืนใบเสนอราคา';
    default:
      return e.event;
  }
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">{children}</h2>;
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded bg-subtle px-3 py-2">
      <p className="text-xs text-muted">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
