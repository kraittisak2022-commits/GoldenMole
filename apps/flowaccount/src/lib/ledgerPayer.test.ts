import { describe, expect, it } from 'vitest';
import type { FaLedgerEntry, FaReimbPayer, FaReimbursement } from '../types';
import { encodeFuelMeta, parseFuelMeta } from './fuelMeta';
import {
  applyPayerToSourceId,
  formatLedgerEntryDescription,
  getPayerFilterKey,
  isAccruedPayerName,
  isExcludedUnpaidAdvance,
  isUnpaidPayerAdvance,
  parseManualPayerFromSourceId,
  resolveLedgerEntryPayer,
  summarizeLedgerBalance,
} from './ledgerPayer';

describe('ledgerPayer', () => {
  it('encodes and decodes payer metadata in manual sourceId', () => {
    const encoded = applyPayerToSourceId(null, {
      payerId: 'payer-1',
      payerName: 'ก้อปปี้',
    });
    expect(encoded).toBeTruthy();
    expect(parseManualPayerFromSourceId(encoded)).toEqual({
      payerId: 'payer-1',
      payerName: 'ก้อปปี้',
    });

    // Clearing payer resets manual sourceId to null
    expect(applyPayerToSourceId(encoded, null)).toBeNull();
  });

  it('preserves fuel metadata when adding or clearing payer on a fuel ledger entry', () => {
    const fuelSourceId = encodeFuelMeta({
      vendor: 'คลังน้ำมันลำปาง',
      fuelType: 'ดีเซล',
      liters: 12000,
    });

    const withPayer = applyPayerToSourceId(fuelSourceId, {
      payerId: 'payer-1',
      payerName: 'ก้อปปี้',
    });
    expect(withPayer?.startsWith('fuel:')).toBe(true);
    expect(parseManualPayerFromSourceId(withPayer)).toEqual({
      payerId: 'payer-1',
      payerName: 'ก้อปปี้',
    });
    expect(
      parseFuelMeta({ description: 'คลังน้ำมันลำปาง', quantity: 12000, sourceId: withPayer }),
    ).toEqual({
      vendor: 'คลังน้ำมันลำปาง',
      fuelType: 'ดีเซล',
      liters: 12000,
    });

    const cleared = applyPayerToSourceId(withPayer, null);
    expect(cleared?.startsWith('fuel:')).toBe(true);
    expect(parseManualPayerFromSourceId(cleared)).toBeNull();
    expect(
      parseFuelMeta({ description: 'คลังน้ำมันลำปาง', quantity: 12000, sourceId: cleared }),
    ).toEqual({
      vendor: 'คลังน้ำมันลำปาง',
      fuelType: 'ดีเซล',
      liters: 12000,
    });
  });

  it('resolves payer automatically for reimbursement entries from fa_reimbursements and falls back to description', () => {
    const payersById = new Map<string, FaReimbPayer>([
      [
        'payer-1',
        { id: 'payer-1', name: 'ก้อปปี้ (ใหม่)', shareToken: 'tok', inactive: false },
      ],
    ]);
    const claim: FaReimbursement = {
      id: 'reimb-1',
      date: '2026-10-10',
      payerId: 'payer-1',
      payerName: 'ก้อปปี้',
      description: 'ซื้อน็อต',
      quantity: 1,
      amount: 200,
      status: 'approved',
      ledgerEntryId: 'led-reimb-1',
    };
    const reimbEntry: FaLedgerEntry = {
      id: 'led-reimb-1',
      date: '2026-10-10',
      description: 'เบิกสำรองจ่าย: ซื้อน็อต (ก้อปปี้)',
      categoryId: 'cat-oct-general',
      entryType: 'expense',
      quantity: 1,
      amount: 200,
      source: 'reimbursement',
      sourceId: 'reimb-1',
    };

    const resolved = resolveLedgerEntryPayer(reimbEntry, {
      reimbursementsById: new Map([[claim.id, claim]]),
      reimbursementsByLedgerId: new Map([['led-reimb-1', claim]]),
      payersById,
    });
    expect(resolved).toEqual({
      payerId: 'payer-1',
      payerName: 'ก้อปปี้ (ใหม่)',
      fromReimbursement: true,
    });

    // Fallback when reimbursement row is not present in lookup map
    const fallback = resolveLedgerEntryPayer(reimbEntry);
    expect(fallback).toEqual({
      payerId: null,
      payerName: 'ก้อปปี้',
      fromReimbursement: true,
    });
  });

  it('resolves manual entry payer using latest payer name when payerId matches fa_reimb_payers', () => {
    const payersById = new Map<string, FaReimbPayer>([
      ['payer-1', { id: 'payer-1', name: 'ก้อปปี้', shareToken: 'tok', inactive: false }],
    ]);
    const manualEntry: FaLedgerEntry = {
      id: 'led-m1',
      date: '2026-10-15',
      description: 'ค่าอาหาร',
      categoryId: 'cat-food',
      entryType: 'expense',
      quantity: 1,
      amount: 500,
      source: 'manual',
      sourceId: applyPayerToSourceId(null, { payerId: 'payer-1', payerName: 'ชื่อเก่า' }),
    };

    const resolved = resolveLedgerEntryPayer(manualEntry, { payersById });
    expect(resolved).toEqual({
      payerId: 'payer-1',
      payerName: 'ก้อปปี้',
      fromReimbursement: false,
    });
    expect(getPayerFilterKey(resolved!)).toBe('id:payer-1');
  });

  it('returns null for payroll and fleet entries', () => {
    const payrollEntry: FaLedgerEntry = {
      id: 'payroll-live-2026-10-monthly',
      date: '2026-10-31',
      description: 'เงินเดือนพนักงานประจำรายเดือน · 6 คน',
      categoryId: 'cat-salary',
      entryType: 'expense',
      quantity: 6,
      amount: 180000,
      source: 'payroll',
      sourceId: 'payroll-live:2026-10:monthly',
    };
    expect(resolveLedgerEntryPayer(payrollEntry)).toBeNull();
  });

  it('identifies unpaid payer advances vs repaid reimbursements and includes ก้อปปี้ & พี่กั้ง in account expense even before repayment', () => {
    expect(isAccruedPayerName('ก้อปปี้')).toBe(true);
    expect(isAccruedPayerName('กอปปี้')).toBe(true);
    expect(isAccruedPayerName('พี่กั้ง')).toBe(true);
    expect(isAccruedPayerName('พี่เก๋')).toBe(false);
    expect(isAccruedPayerName('ตาเปลี่ยน')).toBe(false);

    const payersById = new Map<string, FaReimbPayer>([
      ['payer-1', { id: 'payer-1', name: 'ก้อปปี้', shareToken: 't1', inactive: false }],
      ['payer-2', { id: 'payer-2', name: 'พี่เก๋', shareToken: 't2', inactive: false }],
      ['payer-3', { id: 'payer-3', name: 'พี่กั้ง', shareToken: 't3', inactive: false }],
    ]);

    const repaidClaim: FaReimbursement = {
      id: 'reimb-1',
      date: '2026-10-02',
      payerId: 'payer-1',
      payerName: 'ก้อปปี้',
      description: 'ซื้อสายไฟ',
      quantity: 1,
      amount: 450,
      status: 'approved',
      ledgerEntryId: 'led-reimb-1',
      repaidAt: '2026-10-05T10:00:00Z',
    };

    const unpaidLinkedClaim: FaReimbursement = {
      id: 'reimb-led-led-unpaid',
      date: '2026-10-06',
      payerId: 'payer-2',
      payerName: 'พี่เก๋',
      description: 'ซื้อข้าวเที่ยง',
      quantity: 1,
      amount: 800,
      status: 'approved',
      ledgerEntryId: 'led-unpaid',
      repaidAt: null,
      repaymentProofUrl: null,
    };

    const repaidManualClaim: FaReimbursement = {
      id: 'reimb-led-led-manual-repaid',
      date: '2026-10-07',
      payerId: 'payer-2',
      payerName: 'พี่เก๋',
      description: 'ซื้อปูน',
      quantity: 1,
      amount: 600,
      status: 'approved',
      ledgerEntryId: 'led-manual-repaid',
      repaymentProofUrl: 'cash',
    };

    const ctx = {
      reimbursementsById: new Map([
        [repaidClaim.id, repaidClaim],
        [unpaidLinkedClaim.id, unpaidLinkedClaim],
        [repaidManualClaim.id, repaidManualClaim],
      ]),
      reimbursementsByLedgerId: new Map([
        ['led-reimb-1', repaidClaim],
        ['led-unpaid', unpaidLinkedClaim],
        ['led-manual-repaid', repaidManualClaim],
      ]),
      payersById,
    };

    const entries: FaLedgerEntry[] = [
      {
        id: 'led-inc',
        date: '2026-10-01',
        description: 'รายรับเข้าบัญชี',
        categoryId: 'cat-income',
        entryType: 'income',
        quantity: 1,
        amount: 10000,
        source: 'manual',
      },
      {
        id: 'led-company',
        date: '2026-10-02',
        description: 'เติมน้ำมัน',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 1200,
        source: 'manual',
      },
      {
        id: 'led-reimb-1',
        date: '2026-10-02',
        description: 'เบิกสำรองจ่าย: ซื้อสายไฟ (ก้อปปี้)',
        categoryId: 'cat-supplies',
        entryType: 'expense',
        quantity: 1,
        amount: 450,
        source: 'reimbursement',
        sourceId: 'reimb-1',
      },
      {
        id: 'led-unpaid',
        date: '2026-10-06',
        description: 'ซื้อข้าวเที่ยง',
        categoryId: 'cat-food',
        entryType: 'expense',
        quantity: 1,
        amount: 800,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-2', payerName: 'พี่เก๋' }),
      },
      {
        id: 'led-manual-repaid',
        date: '2026-10-07',
        description: 'ซื้อปูน',
        categoryId: 'cat-supplies',
        entryType: 'expense',
        quantity: 1,
        amount: 600,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-2', payerName: 'พี่เก๋' }),
      },
      {
        id: 'led-legacy-unpaid',
        date: '2026-10-08',
        description: 'ค่าอะไหล่ (ก้อปปี้ รอจ่ายคืน)',
        categoryId: 'cat-parts',
        entryType: 'expense',
        quantity: 1,
        amount: 300,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-1', payerName: 'ก้อปปี้' }),
      },
      {
        id: 'led-pkang-unpaid',
        date: '2026-10-09',
        description: 'ค่าน้ำมันคลังลำปาง (พี่กั้ง รอจ่ายคืน)',
        categoryId: 'cat-fuel',
        entryType: 'expense',
        quantity: 1,
        amount: 2000,
        source: 'manual',
        sourceId: applyPayerToSourceId(null, { payerId: 'payer-3', payerName: 'พี่กั้ง' }),
      },
    ];

    expect(isUnpaidPayerAdvance(entries[0], ctx)).toBe(false); // income
    expect(isUnpaidPayerAdvance(entries[1], ctx)).toBe(false); // company paid
    expect(isUnpaidPayerAdvance(entries[2], ctx)).toBe(false); // reimbursement repaid
    expect(isUnpaidPayerAdvance(entries[3], ctx)).toBe(true); // manual payer พี่เก๋ unpaid
    expect(isUnpaidPayerAdvance(entries[4], ctx)).toBe(false); // manual payer repaid via cash
    expect(isUnpaidPayerAdvance(entries[5], ctx)).toBe(true); // ก้อปปี้ still unpaid
    expect(isUnpaidPayerAdvance(entries[6], ctx)).toBe(true); // พี่กั้ง still unpaid

    // Only พี่เก๋ is excluded; ก้อปปี้ & พี่กั้ง are counted in expenses immediately before repayment
    expect(isExcludedUnpaidAdvance(entries[3], ctx)).toBe(true);
    expect(isExcludedUnpaidAdvance(entries[5], ctx)).toBe(false);
    expect(isExcludedUnpaidAdvance(entries[6], ctx)).toBe(false);

    const balance = summarizeLedgerBalance({
      entries,
      excludeUnpaidAdvances: true,
      payerContext: ctx,
    });
    expect(balance).toEqual({
      count: 7,
      income: 10000,
      expense: 4550, // 1200 + 450 + 600 + 300 (ก้อปปี้) + 2000 (พี่กั้ง)
      excludedAdvanceCount: 1,
      excludedAdvanceAmount: 800, // only พี่เก๋
    });

    // Filtered category/payer mode includes all expenses
    const full = summarizeLedgerBalance({
      entries,
      excludeUnpaidAdvances: false,
      payerContext: ctx,
    });
    expect(full).toEqual({
      count: 7,
      income: 10000,
      expense: 5350,
      excludedAdvanceCount: 0,
      excludedAdvanceAmount: 0,
    });
  });

  it('strips เบิกสำรองจ่าย prefix and trailing payer name from reimbursement descriptions while preserving item parentheticals and manual entries', () => {
    const claimPiyem: FaReimbursement = {
      id: 'reimb-yem-1',
      date: '2026-12-02',
      payerId: 'payer-yem',
      payerName: 'พี่เยม',
      description: 'ค่าจ้างพ่อรดน้ำ (จ่ายเงินสด)',
      quantity: 1,
      amount: 300,
      status: 'approved',
      ledgerEntryId: 'led-yem-1',
    };
    const ctx = {
      reimbursementsById: new Map([[claimPiyem.id, claimPiyem]]),
      reimbursementsByLedgerId: new Map([['led-yem-1', claimPiyem]]),
    };

    expect(
      formatLedgerEntryDescription(
        {
          id: 'led-yem-1',
          source: 'reimbursement',
          sourceId: 'reimb-yem-1',
          description: 'เบิกสำรองจ่าย: ค่าจ้างพ่อรดน้ำ (จ่ายเงินสด) (พี่เยม)',
        },
        ctx,
      ),
    ).toBe('ค่าจ้างพ่อรดน้ำ (จ่ายเงินสด)');

    // Legacy prefix without trailing payer still strips only the prefix and preserves item parentheticals
    expect(
      formatLedgerEntryDescription(
        {
          id: 'led-yem-1',
          source: 'reimbursement',
          sourceId: 'reimb-yem-1',
          description: 'เบิกสำรองจ่าย: ค่าจ้างพ่อรดน้ำ (จ่ายเงินสด)',
        },
        ctx,
      ),
    ).toBe('ค่าจ้างพ่อรดน้ำ (จ่ายเงินสด)');

    // Clean new reimbursement entry stays intact even without lookup context
    expect(
      formatLedgerEntryDescription({
        id: 'led-yem-new',
        source: 'reimbursement',
        sourceId: 'reimb-new',
        description: 'ค่าน้ำมันรถยนต์พี่เย็ม (จ่ายเงิดสด 1,000.-)',
      }),
    ).toBe('ค่าน้ำมันรถยนต์พี่เย็ม (จ่ายเงิดสด 1,000.-)');

    // Legacy reimbursement entry without lookup context removes both prefix and trailing payer suffix
    expect(
      formatLedgerEntryDescription({
        id: 'led-legacy-reimb',
        source: 'reimbursement',
        sourceId: 'reimb-missing',
        description: 'เบิกสำรองจ่าย: น้ำปะปา (แม่หลอด)',
      }),
    ).toBe('น้ำปะปา');

    // Non-reimbursement entries keep parenthetical text untouched
    expect(
      formatLedgerEntryDescription({
        id: 'led-fleet-1',
        source: 'fleet',
        sourceId: 'excavator-1',
        description: 'ต้นทุนรถขุด SK200-8 (น้องโกลเด้น)',
      }),
    ).toBe('ต้นทุนรถขุด SK200-8 (น้องโกลเด้น)');
  });
});
