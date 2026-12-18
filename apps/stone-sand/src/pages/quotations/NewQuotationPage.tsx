import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, FileInput, X } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useVisibleSources } from '../../auth/useVisibleSources';
import { loadQuantity } from '../../calc/trips';
import DocumentPickerModal from '../../components/DocumentPickerModal';
import Button from '../../components/ui/Button';
import { ErrorBox, Loading } from '../../components/ui/States';
import { useCatalog } from '../../context/CatalogProvider';
import { getCustomer } from '../../data/customers';
import { draftTotals, getOrder } from '../../data/orders';
import { createQuotation, getQuotation } from '../../data/quotations';
import { driverTripRate } from '../../lib/driverPay';
import { formatDateShort, formatMoney } from '../../lib/format';
import { ORDER_SOURCE_LABEL, type Customer, type Fulfillment, type Order, type OrderSource, type Quotation } from '../../types';
import StepCustomer from '../new-order/StepCustomer';
import StepDelivery from '../new-order/StepDelivery';
import StepFulfillmentChoice from '../new-order/StepFulfillmentChoice';
import StepProducts from '../new-order/StepProducts';
import { editedDriverFee, quantitiesOf, totalQuantity, type WizardState } from '../new-order/wizardState';
import StepQuotationConfirm from './StepQuotationConfirm';
import StepQuotationSource from './StepQuotationSource';
import StepQuotationSummary from './StepQuotationSummary';
import {
  applyPulledOrderToQuotation,
  applyPulledQuotationToQuotation,
  buildQuotationItems,
  initialQuotationWizardState,
  QUOTE_DRAFT_KEY,
  quotationStepIndex,
  quotationSteps,
  toQuotationDraft,
  validateQuotationStep,
  withQuotationDeliveryPlan,
  type QuotationWizardState,
} from './quotationWizardState';

interface StoredDraft {
  step: number;
  state: QuotationWizardState;
}

function readDraft(): StoredDraft | null {
  try {
    const raw = sessionStorage.getItem(QUOTE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    const state = withQuotationDeliveryPlan({ ...initialQuotationWizardState, ...parsed.state });
    return {
      step: Math.min(Math.max(0, parsed.step || 0), quotationSteps(state.fulfillment).length - 1),
      state,
    };
  } catch {
    return null;
  }
}

function clearDraft() {
  try {
    sessionStorage.removeItem(QUOTE_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export default function NewQuotationPage() {
  const { user, lockedSource } = useAuth();
  const sources = useVisibleSources();
  const { products, zones, drivers, settings, loading, error, zoneById, driverById } = useCatalog();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [initial] = useState(() =>
    params.get('customer') || params.get('fromOrder') || params.get('linkOrder') || params.get('copy')
      ? null
      : readDraft(),
  );
  const [step, setStep] = useState(initial?.step ?? 0);
  const [state, setState] = useState<QuotationWizardState>(() => {
    const s = initial?.state ?? initialQuotationWizardState;
    return lockedSource ? { ...s, source: lockedSource } : s;
  });
  const [stepError, setStepError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const patch = useCallback(
    (p: Partial<QuotationWizardState>) =>
      setState((prev) => withQuotationDeliveryPlan({ ...prev, ...p })),
    [],
  );

  const patchDelivery = useCallback((p: Partial<WizardState>) => patch(p), [patch]);

  const selectCustomer = useCallback((c: Customer | null) => {
    setState((prev) => ({
      ...prev,
      customer: c,
      ...(c?.isCredit && !prev.paymentMethod ? { paymentMethod: 'credit' as const, paidNow: false } : {}),
    }));
    if (c) setStep((s) => (s === quotationStepIndex('customer', null) ? s + 1 : s));
  }, []);

  const selectSource = useCallback(
    (source: OrderSource) => {
      const nextState = { ...state, source };
      setState((prev) => ({ ...prev, source }));
      const err = validateQuotationStep(0, nextState);
      if (err) setStepError(err);
      else setStep((s) => (s === quotationStepIndex('source', null) ? s + 1 : s));
    },
    [state],
  );

  const selectFulfillment = useCallback((fulfillment: Fulfillment) => {
    setState((prev) =>
      withQuotationDeliveryPlan({
        ...prev,
        fulfillment,
        ...(prev.fulfillment !== fulfillment ? { priceOverrides: {} } : {}),
      }),
    );
    setStep((s) => (s === quotationStepIndex('fulfillment', null) ? s + 1 : s));
  }, []);

  const applyOrderDoc = useCallback(
    (order: Order, linkOrder = false) => {
      const next = applyPulledOrderToQuotation(order, {
        products,
        lockedSource,
        linkOrder,
      });
      setState(next);
      const target = next.fulfillment === 'delivery' ? 'delivery' : 'summary';
      setStep(quotationStepIndex(target, next.fulfillment));
      void getCustomer(order.customerId)
        .then((c) => {
          if (c) {
            setState((prev) => (prev.customer?.id === c.id ? { ...prev, customer: c } : prev));
          }
        })
        .catch(() => undefined);
    },
    [products, lockedSource],
  );

  const applyQuotationDoc = useCallback(
    (quotation: Quotation) => {
      const next = applyPulledQuotationToQuotation(quotation, {
        products,
        lockedSource,
      });
      setState(next);
      const target = next.fulfillment === 'delivery' ? 'delivery' : 'summary';
      setStep(quotationStepIndex(target, next.fulfillment));
      void getCustomer(quotation.customerId)
        .then((c) => {
          if (c) {
            setState((prev) => (prev.customer?.id === c.id ? { ...prev, customer: c } : prev));
          }
        })
        .catch(() => undefined);
    },
    [products, lockedSource],
  );

  useEffect(() => {
    try {
      sessionStorage.setItem(QUOTE_DRAFT_KEY, JSON.stringify({ step, state }));
    } catch {
      // ignore quota / private mode
    }
  }, [step, state]);

  const hydratedParamRef = useRef(false);
  useEffect(() => {
    if (loading || hydratedParamRef.current) return;
    const copyId = params.get('copy');
    const fromOrderId = params.get('fromOrder') || params.get('linkOrder');
    const shouldLinkOrder = Boolean(params.get('linkOrder'));
    const customerId = params.get('customer');
    if (!copyId && !fromOrderId && !customerId) return;

    hydratedParamRef.current = true;
    let active = true;

    if (copyId) {
      getQuotation(copyId)
        .then((q) => {
          if (active && q) applyQuotationDoc(q);
        })
        .catch(() => undefined);
    } else if (fromOrderId) {
      getOrder(fromOrderId)
        .then((o) => {
          if (active && o) applyOrderDoc(o, shouldLinkOrder);
        })
        .catch(() => undefined);
    } else if (customerId) {
      getCustomer(customerId)
        .then((c) => {
          if (active && c) selectCustomer(c);
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [loading, params, applyOrderDoc, applyQuotationDoc, selectCustomer]);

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
    () =>
      buildQuotationItems(
        products,
        quantities,
        state.unitDiscounts,
        state.fulfillment,
        state.priceOverrides,
        state.extraItems,
      ),
    [products, quantities, state.unitDiscounts, state.fulfillment, state.priceOverrides, state.extraItems],
  );
  const totals = draftTotals({ ...state, fulfillment: state.fulfillment ?? 'pickup', items });
  const zone = zoneById(state.zoneId);
  const driver = driverById(state.driverId);
  const steps = quotationSteps(state.fulfillment);
  const stepKey = steps[Math.min(step, steps.length - 1)].key;

  const next = () => {
    const err = validateQuotationStep(step, state);
    if (err) return setStepError(err);
    setStep((s) => Math.min(steps.length - 1, s + 1));
  };

  const back = () => {
    if (step === 0) return close();
    setStep((s) => s - 1);
  };

  const close = () => {
    const dirty = state.customer || totalQuantity(quantities) > 0 || state.extraItems.length > 0;
    if (dirty && !window.confirm('ยกเลิกใบเสนอราคานี้? ข้อมูลที่กรอกไว้จะหายไป')) return;
    clearDraft();
    navigate('/quotations');
  };

  const goTo = (target: number) => {
    for (let i = 0; i < target; i += 1) {
      const err = validateQuotationStep(i, state);
      if (err) {
        setStep(i);
        setStepError(err);
        return;
      }
    }
    setStep(target);
  };

  const submit = async () => {
    for (let i = 0; i < steps.length - 1; i += 1) {
      const err = validateQuotationStep(i, state);
      if (err) {
        setStep(i);
        setStepError(err);
        return;
      }
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const driverFee =
        editedDriverFee(state) ??
        driverTripRate(zone, state.truckSize, state.roadDistanceKm, settings.delivery).perTrip;
      const created = await createQuotation(
        toQuotationDraft(state, products, driverFee),
        user?.displayName || user?.username || '',
      );
      clearDraft();
      navigate(`/bill/quotation/${created.id}?created=1`, { replace: true });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'บันทึกใบเสนอราคาไม่สำเร็จ');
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
            <h1 className="text-lg font-semibold leading-tight">สร้างใบเสนอราคา</h1>
            {state.source ? (
              <p className="truncate text-xs font-medium text-primary">
                ใบเสนอราคา{ORDER_SOURCE_LABEL[state.source]}
                {state.orderDate ? ` · ${formatDateShort(state.orderDate)}` : ''}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setPickerOpen(true)}
            className="min-h-10 px-3 text-sm"
          >
            <FileInput size={16} aria-hidden /> ดึงข้อมูล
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
        {error ? (
          <div className="mb-4">
            <ErrorBox message={error} />
          </div>
        ) : null}

        {stepKey === 'source' ? (
          <StepQuotationSource
            sources={sources}
            source={state.source}
            onSelect={selectSource}
            orderDate={state.orderDate}
            onDateChange={(orderDate) => patch({ orderDate })}
            validUntil={state.validUntil}
            onValidUntilChange={(validUntil) => patch({ validUntil })}
            onOpenPicker={() => setPickerOpen(true)}
          />
        ) : null}
        {stepKey === 'fulfillment' ? (
          <StepFulfillmentChoice fulfillment={state.fulfillment} onSelect={selectFulfillment} />
        ) : null}
        {stepKey === 'products' ? (
          <StepProducts
            products={products}
            loads={state.loads}
            fulfillment={state.fulfillment}
            onChange={(l) => patch({ loads: l })}
          />
        ) : null}
        {stepKey === 'customer' ? <StepCustomer customer={state.customer} onSelect={selectCustomer} /> : null}
        {stepKey === 'delivery' ? (
          <StepDelivery
            state={state}
            patch={patchDelivery}
            customer={state.customer}
            zones={zones}
            drivers={drivers}
            settings={settings}
            loadLines={loadLines}
            onEditProducts={() => setStep(quotationStepIndex('products', state.fulfillment))}
          />
        ) : null}
        {stepKey === 'summary' ? (
          <StepQuotationSummary state={state} patch={patch} items={items} />
        ) : null}
        {stepKey === 'confirm' ? (
          <StepQuotationConfirm
            state={state}
            items={items}
            zone={zone}
            driver={driver}
            onEdit={setStep}
            onToggleLinkOrder={(linkOrderOnSave) => patch({ linkOrderOnSave })}
          />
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
            <Button
              variant="ghost"
              size="lg"
              onClick={back}
              aria-label={step === 0 ? 'ยกเลิก' : 'ย้อนกลับ'}
              className="px-3"
            >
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
                <Check size={18} aria-hidden /> {submitting ? 'กำลังบันทึก…' : 'บันทึกใบเสนอราคา'}
              </Button>
            )}
          </div>
        </div>
      </footer>

      <DocumentPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        mode="both"
        sourceFilter={lockedSource}
        onPickQuotation={(q) => applyQuotationDoc(q)}
        onPickOrder={(o) => applyOrderDoc(o, false)}
      />
    </div>
  );
}
