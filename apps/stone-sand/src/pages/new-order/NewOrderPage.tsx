import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, FileText, X } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useVisibleSources } from '../../auth/useVisibleSources';
import { unitPriceFor } from '../../calc/pricing';
import { loadQuantity } from '../../calc/trips';
import DocumentPickerModal from '../../components/DocumentPickerModal';
import Button from '../../components/ui/Button';
import { ErrorBox, Loading } from '../../components/ui/States';
import { useCatalog } from '../../context/CatalogProvider';
import { getCustomer } from '../../data/customers';
import { createOrder, draftTotals, getOrder } from '../../data/orders';
import { getQuotation } from '../../data/quotations';
import { driverTripRate } from '../../lib/driverPay';
import { formatDateShort, formatMoney } from '../../lib/format';
import { pullFieldsFromOrder, pullFieldsFromQuotation } from '../../lib/quotationLink';
import {
  ORDER_SOURCE_LABEL,
  type Customer,
  type Fulfillment,
  type Order,
  type OrderItem,
  type OrderSource,
  type Product,
  type Quotation,
} from '../../types';
import OrderCreatedModal from './OrderCreatedModal';
import StepConfirm from './StepConfirm';
import StepCustomer from './StepCustomer';
import StepDelivery from './StepDelivery';
import StepFulfillmentChoice from './StepFulfillmentChoice';
import StepProducts from './StepProducts';
import StepSource from './StepSource';
import StepSummary from './StepSummary';
import {
  DRAFT_KEY,
  editedDriverFee,
  buildItems,
  initialWizardState,
  quantitiesOf,
  stepIndex,
  toDraft,
  totalQuantity,
  validateStep,
  withDeliveryPlan,
  wizardSteps,
  type WizardState,
} from './wizardState';

interface StoredDraft {
  step: number;
  state: WizardState;
}

function readDraft(params: URLSearchParams): StoredDraft | null {
  if (params.get('customer') || params.get('quotation') || params.get('fromOrder') || params.get('pickQuotation')) {
    return null;
  }
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    const state = withDeliveryPlan({ ...initialWizardState, ...parsed.state });
    return { step: Math.min(Math.max(0, parsed.step || 0), wizardSteps(state.fulfillment).length - 1), state };
  } catch {
    return null;
  }
}

function extractItemOverrides(
  docItems: OrderItem[],
  products: Product[],
  fulfillment: Fulfillment | null,
): { priceOverrides: Record<string, number>; extraItems: OrderItem[] } {
  const byId = new Map(products.map((p) => [p.id, p]));
  const priceOverrides: Record<string, number> = {};
  const extraItems: OrderItem[] = [];
  for (const it of docItems) {
    if (!(it.quantity > 0)) continue;
    const catalogProduct = it.productId ? byId.get(it.productId) : undefined;
    if (!it.productId || !catalogProduct) {
      extraItems.push(it);
      continue;
    }
    if (it.unitPrice !== unitPriceFor(catalogProduct, fulfillment)) {
      priceOverrides[catalogProduct.id] = it.unitPrice;
    }
  }
  return { priceOverrides, extraItems };
}

function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

export default function NewOrderPage() {
  const { user, lockedSource } = useAuth();
  const sources = useVisibleSources();
  const { products, zones, drivers, settings, loading, error, zoneById, driverById } = useCatalog();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [initial] = useState(() => readDraft(params));
  const [step, setStep] = useState(initial?.step ?? 0);
  const [state, setState] = useState<WizardState>(() => {
    const s = initial?.state ?? initialWizardState;
    return lockedSource ? { ...s, source: lockedSource } : s;
  });
  const [stepError, setStepError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [created, setCreated] = useState<Order | null>(null);
  const [pickerMode, setPickerMode] = useState<'both' | 'quotation-only' | null>(null);
  const urlHandledRef = useRef(false);

  const patch = useCallback((p: Partial<WizardState>) => setState((prev) => withDeliveryPlan({ ...prev, ...p })), []);

  const selectCustomer = useCallback((c: Customer | null) => {
    setState((prev) => ({
      ...prev,
      customer: c,
      ...(c?.isCredit && !prev.paymentMethod ? { paymentMethod: 'credit' as const, paidNow: false } : {}),
    }));
    // Steps up to the customer sit at the same index with or without the delivery step.
    if (c) setStep((s) => (s === stepIndex('customer', null) ? s + 1 : s));
  }, []);

  const selectSource = useCallback((source: OrderSource) => {
    setState((prev) => ({ ...prev, source }));
    setStep((s) => (s === stepIndex('source', null) ? s + 1 : s));
  }, []);

  const selectFulfillment = useCallback((fulfillment: Fulfillment) => {
    setState((prev) => withDeliveryPlan({ ...prev, fulfillment, priceOverrides: {} }));
    setStep((s) => (s === stepIndex('fulfillment', null) ? s + 1 : s));
  }, []);

  const applyPickedDocument = useCallback(
    (
      pulled: Partial<WizardState>,
      docItems: OrderItem[],
      fulfillment: Fulfillment | null,
      link: { quotationId: string | null; quotationNo: string | null },
      liveCustomer?: Customer | null,
    ) => {
      const { priceOverrides, extraItems } = extractItemOverrides(docItems, products, fulfillment);
      setState((prev) =>
        withDeliveryPlan({
          ...initialWizardState,
          ...pulled,
          source: lockedSource ?? pulled.source ?? prev.source,
          customer: liveCustomer ?? pulled.customer ?? null,
          priceOverrides,
          extraItems,
          quotationId: link.quotationId,
          quotationNo: link.quotationNo,
        }),
      );
      setStep(fulfillment === 'delivery' ? stepIndex('delivery', 'delivery') : stepIndex('summary', 'pickup'));
    },
    [lockedSource, products],
  );

  const applyPickedQuotation = useCallback(
    (q: Quotation, liveCustomer?: Customer | null) => {
      const pulled = pullFieldsFromQuotation(q);
      applyPickedDocument(pulled, q.items, q.fulfillment, { quotationId: q.id, quotationNo: q.quotationNo }, liveCustomer);
    },
    [applyPickedDocument],
  );

  const applyPickedOrder = useCallback(
    (o: Order, liveCustomer?: Customer | null) => {
      const pulled = pullFieldsFromOrder(o);
      applyPickedDocument(pulled, o.items, o.fulfillment, { quotationId: null, quotationNo: null }, liveCustomer);
    },
    [applyPickedDocument],
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ step, state }));
    } catch {
      // ignore quota / private mode
    }
  }, [step, state]);

  useEffect(() => {
    if (loading || urlHandledRef.current) return;
    urlHandledRef.current = true;

    const quotationId = params.get('quotation');
    const fromOrderId = params.get('fromOrder');
    const customerId = params.get('customer');
    const pickQuotation = params.get('pickQuotation');

    if (pickQuotation) {
      setPickerMode('quotation-only');
    }
    if (quotationId) {
      void getQuotation(quotationId)
        .then(async (q) => {
          if (!q) return;
          const liveCustomer = await getCustomer(q.customerId).catch(() => null);
          applyPickedQuotation(q, liveCustomer);
        })
        .catch(() => undefined);
      return;
    }
    if (fromOrderId) {
      void getOrder(fromOrderId)
        .then(async (o) => {
          if (!o) return;
          const liveCustomer = await getCustomer(o.customerId).catch(() => null);
          applyPickedOrder(o, liveCustomer);
        })
        .catch(() => undefined);
      return;
    }
    if (customerId) {
      getCustomer(customerId)
        .then((c) => {
          if (c) selectCustomer(c);
        })
        .catch(() => undefined);
    }
  }, [loading, params, applyPickedQuotation, applyPickedOrder, selectCustomer]);

  useEffect(() => {
    setStepError('');
    window.scrollTo({ top: 0 });
  }, [step]);

  const quantities = useMemo(() => quantitiesOf(state.loads), [state.loads]);
  const loadLines = useMemo(
    () =>
      products
        .filter((p) => loadQuantity(state.loads[p.id]) > 0)
        .map((p) => ({ id: p.id, name: p.name, ...state.loads[p.id] })),
    [products, state.loads],
  );
  const items = useMemo(
    () => buildItems(products, quantities, state.unitDiscounts, state.fulfillment, state.priceOverrides, state.extraItems),
    [products, quantities, state.unitDiscounts, state.fulfillment, state.priceOverrides, state.extraItems],
  );
  const totals = draftTotals({ ...state, fulfillment: state.fulfillment ?? 'pickup', items });
  const zone = zoneById(state.zoneId);
  const driver = driverById(state.driverId);
  const steps = wizardSteps(state.fulfillment);
  const stepKey = steps[Math.min(step, steps.length - 1)].key;

  const next = () => {
    const err = validateStep(step, state);
    if (err) return setStepError(err);
    setStep((s) => Math.min(steps.length - 1, s + 1));
  };

  const back = () => {
    if (step === 0) return close();
    setStep((s) => s - 1);
  };

  const close = () => {
    const dirty = state.customer || totalQuantity(quantities) > 0 || state.extraItems.length > 0;
    if (dirty && !window.confirm('ยกเลิกออเดอร์นี้? ข้อมูลที่กรอกไว้จะหายไป')) return;
    clearDraft();
    navigate('/');
  };

  const goTo = (target: number) => {
    for (let i = 0; i < target; i += 1) {
      const err = validateStep(i, state);
      if (err) {
        setStep(i);
        setStepError(err);
        return;
      }
    }
    setStep(target);
  };

  const openBill = (order: Order) => navigate(`/bill/order/${order.id}?created=1`, { replace: true });

  const submit = async () => {
    for (let i = 0; i < steps.length - 1; i += 1) {
      const err = validateStep(i, state);
      if (err) {
        setStep(i);
        setStepError(err);
        return;
      }
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const driverFee = editedDriverFee(state) ?? driverTripRate(zone, state.truckSize, state.roadDistanceKm, settings.delivery).perTrip;
      const order = await createOrder(toDraft(state, products, driverFee), user?.displayName || user?.username || '');
      clearDraft();
      if (order.fulfillment === 'delivery' && order.driverId) setCreated(order);
      else openBill(order);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'บันทึกออเดอร์ไม่สำเร็จ');
      setSubmitting(false);
    }
  };

  if (loading) return <Loading page />;

  return (
    <div className="min-h-[100dvh] bg-page">
      <header className="sticky top-0 z-[500] bg-surface/95 pt-safe-top backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-2 pt-2">
          <button
            type="button"
            onClick={close}
            aria-label="ปิด"
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-full text-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X size={22} aria-hidden />
          </button>
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="text-lg font-semibold leading-tight">สร้างออเดอร์</h1>
            {state.source ? (
              <p className="truncate text-xs font-medium text-primary">
                ออเดอร์{ORDER_SOURCE_LABEL[state.source]}
                {state.orderDate ? ` · ${formatDateShort(state.orderDate)}` : ''}
              </p>
            ) : null}
          </div>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setPickerMode('both')}
            className="min-h-9 shrink-0 px-2.5 py-1.5 text-xs sm:text-sm"
          >
            <FileText size={15} aria-hidden /> ดึงใบเสนอราคา / ออเดอร์
          </Button>
          <span className="pr-3 text-sm tabular-nums text-muted">
            {step + 1} / {steps.length}
          </span>
        </div>
        <ol className="mx-auto flex max-w-2xl gap-1.5 px-4 pb-3 pt-1 short:pb-1" aria-label="ขั้นตอน">
          {steps.map((s, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li key={s.key} className="flex-1">
                <button
                  type="button"
                  onClick={() => (i < step ? setStep(i) : goTo(i))}
                  aria-current={current ? 'step' : undefined}
                  className="flex w-full flex-col items-stretch gap-2 py-1 text-left cursor-pointer"
                >
                  <span
                    className={[
                      'h-1 rounded-full transition-colors',
                      done || current ? 'bg-primary' : 'bg-border',
                    ].join(' ')}
                  />
                  <span
                    className={[
                      'truncate text-xs sm:text-sm short:hidden',
                      current ? 'font-semibold text-ink' : 'text-muted',
                    ].join(' ')}
                  >
                    {s.key === 'source' && sources.length === 1 ? 'วันที่' : s.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-44 pt-4" data-wizard-step={stepKey}>
        {state.quotationId ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded border border-primary/30 bg-primary-soft/60 px-4 py-2.5 text-sm">
            <span className="font-medium text-primary">เชื่อมกับใบเสนอราคา {state.quotationNo}</span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="md"
                onClick={() => setPickerMode('quotation-only')}
                className="min-h-9 px-3 py-1 text-xs"
              >
                เปลี่ยน
              </Button>
              <Button
                variant="ghost"
                size="md"
                onClick={() => setState((prev) => ({ ...prev, quotationId: null, quotationNo: null }))}
                className="min-h-9 px-3 py-1 text-xs text-muted hover:text-ink"
              >
                ยกเลิกการเชื่อม
              </Button>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="mb-4">
            <ErrorBox message={error} />
          </div>
        ) : null}

        {stepKey === 'source' ? (
          <div className="flex flex-col gap-5">
            <button
              type="button"
              onClick={() => setPickerMode('both')}
              className="flex w-full items-center gap-3 rounded border-2 border-dashed border-primary/40 bg-primary-soft/40 p-4 text-left transition-colors hover:border-primary hover:bg-primary-soft/70 cursor-pointer"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <FileText size={20} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">ดึงข้อมูลจากใบเสนอราคา / ออเดอร์เดิม</span>
                <span className="block text-sm text-muted">เติมสินค้า ลูกค้า และพิกัดจัดส่งให้อัตโนมัติ</span>
              </span>
              <ArrowRight size={18} className="shrink-0 text-primary" aria-hidden />
            </button>
            <StepSource
              sources={sources}
              source={state.source}
              onSelect={selectSource}
              orderDate={state.orderDate}
              onDateChange={(orderDate) => patch({ orderDate })}
            />
          </div>
        ) : null}
        {stepKey === 'fulfillment' ? <StepFulfillmentChoice fulfillment={state.fulfillment} onSelect={selectFulfillment} /> : null}
        {stepKey === 'products' ? (
          <StepProducts products={products} loads={state.loads} fulfillment={state.fulfillment} onChange={(l) => patch({ loads: l })} />
        ) : null}
        {stepKey === 'customer' ? <StepCustomer customer={state.customer} onSelect={selectCustomer} /> : null}
        {stepKey === 'delivery' ? (
          <StepDelivery
            state={state}
            patch={patch}
            customer={state.customer}
            zones={zones}
            drivers={drivers}
            settings={settings}
            loadLines={loadLines}
            onEditProducts={() => setStep(stepIndex('products', state.fulfillment))}
          />
        ) : null}
        {stepKey === 'summary' ? <StepSummary state={state} patch={patch} items={items} /> : null}
        {stepKey === 'confirm' ? (
          <StepConfirm state={state} items={items} zone={zone} driver={driver} onEdit={setStep} />
        ) : null}

        {submitError ? (
          <div className="mt-4">
            <ErrorBox message={submitError} />
          </div>
        ) : null}
      </main>

      <footer className="pad-x-safe fixed inset-x-0 bottom-0 z-[500] border-t border-border bg-surface/95 pb-safe-bottom backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 py-3 short:py-2">
          {stepError ? (
            <p role="alert" className="mb-2 text-sm text-destructive">
              {stepError}
            </p>
          ) : null}
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="lg" onClick={back} aria-label={step === 0 ? 'ยกเลิก' : 'ย้อนกลับ'} className="px-3">
              <ArrowLeft size={22} aria-hidden />
            </Button>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">ยอดสุทธิ</p>
              <p className="truncate text-xl font-semibold tabular-nums text-ink">{formatMoney(totals.total)}</p>
            </div>
            {step < steps.length - 1 ? (
              <Button size="lg" onClick={next}>
                ถัดไป <ArrowRight size={18} aria-hidden />
              </Button>
            ) : (
              <Button size="lg" variant="success" onClick={submit} disabled={submitting}>
                <Check size={18} aria-hidden /> {submitting ? 'กำลังบันทึก…' : 'ยืนยันและออกบิล'}
              </Button>
            )}
          </div>
        </div>
      </footer>

      {created ? <OrderCreatedModal order={created} onBill={() => openBill(created)} /> : null}

      <DocumentPickerModal
        open={pickerMode !== null}
        onClose={() => setPickerMode(null)}
        mode={pickerMode ?? 'both'}
        sourceFilter={lockedSource}
        onPickQuotation={(q) => applyPickedQuotation(q)}
        onPickOrder={(o) => applyPickedOrder(o)}
      />
    </div>
  );
}
