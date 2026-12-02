import { describe, expect, it } from 'vitest';
import type { FaReimbPayer, FaReimbursement } from '../types';
import {
  buildPayerClaimHistory,
  getItemMoneyStatus,
} from './claimHistory';

describe('claimHistory per-round grouping and money status', () => {
  const payerKae: FaReimbPayer = {
    id: 'payer-kae',
    name: 'พี่เก๋',
    shareToken: 'tok-kae',
    inactive: false,
  };

  it('filters strictly to the current payer and never leaks another payer items', () => {
    const rows: FaReimbursement[] = [
      {
        id: 'r-kae-1',
        date: '2026-12-01',
        payerId: 'payer-kae',
        payerName: 'พี่เก๋',
        description: 'ค่าน้ำมัน',
        quantity: 1,
        amount: 500,
        status: 'pending',
        createdAt: '2026-12-01T03:00:00.000Z',
      },
      {
        id: 'r-other-1',
        date: '2026-12-01',
        payerId: 'payer-copy',
        payerName: 'ก้อปปี้',
        description: 'ค่าอะไหล่คนอื่น',
        quantity: 1,
        amount: 9999,
        status: 'pending',
        createdAt: '2026-12-01T03:00:01.000Z',
      },
      {
        id: 'r-other-legacy',
        date: '2026-12-01',
        payerId: null,
        payerName: 'น้าปุ้ม',
        description: 'รายการเก่าคนอื่น',
        quantity: 1,
        amount: 800,
        status: 'approved',
        createdAt: '2026-12-01T03:00:02.000Z',
      },
    ];

    const history = buildPayerClaimHistory(rows, payerKae);
    expect(history.rounds).toHaveLength(1);
    expect(history.rounds[0].items.map((i) => i.row.description)).toEqual(['ค่าน้ำมัน']);
    expect(history.waitingAmount).toBe(500);
  });

  it('groups items submitted together into one round and separates later submissions on the same day into distinct rounds', () => {
    const rows: FaReimbursement[] = [
      // Round 1 (morning submission: 2 items saved 2 seconds apart)
      {
        id: 'r-1',
        date: '2026-12-01',
        payerId: 'payer-kae',
        payerName: 'พี่เก๋',
        description: 'ค่าน้ำมันเช้า',
        quantity: 1,
        amount: 600,
        status: 'approved',
        approvedCategoryId: 'cat-fuel',
        repaymentProofUrl: 'https://example.com/slip-1.jpg',
        repaidAt: '2026-12-01T10:00:00.000Z',
        createdAt: '2026-12-01T01:30:00.000Z',
      },
      {
        id: 'r-2',
        date: '2026-12-01',
        payerId: 'payer-kae',
        payerName: 'พี่เก๋',
        description: 'ค่าทางด่วนเช้า',
        quantity: 2,
        amount: 100,
        status: 'approved',
        approvedCategoryId: 'cat-fuel',
        repaymentProofUrl: 'https://example.com/slip-1.jpg',
        repaidAt: '2026-12-01T10:00:00.000Z',
        createdAt: '2026-12-01T01:30:02.000Z',
      },
      // Round 2 (afternoon submission on the same bill date: 1 item)
      {
        id: 'r-3',
        date: '2026-12-01',
        payerId: 'payer-kae',
        payerName: 'พี่เก๋',
        description: 'ค่าอุปกรณ์บ่าย',
        quantity: 1,
        amount: 450,
        status: 'approved',
        approvedCategoryId: 'cat-supplies',
        createdAt: '2026-12-01T08:15:00.000Z',
      },
    ];

    const history = buildPayerClaimHistory(rows, payerKae);
    expect(history.rounds).toHaveLength(2);

    // Sorted newest round first, numbered chronologically (รอบที่ 2 on top, รอบที่ 1 below)
    expect(history.rounds[0].roundNumber).toBe(2);
    expect(history.rounds[0].totalAmount).toBe(450);
    expect(history.rounds[0].roundStatus).toBe('approved_unpaid');
    expect(history.rounds[0].statusLabel).toBe('อนุมัติแล้ว · รอโอนคืน');
    expect(history.rounds[0].items).toHaveLength(1);

    expect(history.rounds[1].roundNumber).toBe(1);
    expect(history.rounds[1].totalAmount).toBe(700);
    expect(history.rounds[1].roundStatus).toBe('repaid');
    expect(history.rounds[1].statusLabel).toBe('ได้รับเงินคืนแล้ว');
    expect(history.rounds[1].items).toHaveLength(2);

    expect(history.waitingAmount).toBe(450);
    expect(history.repaidAmount).toBe(700);
  });

  it('classifies item money status across pending, approved unpaid, cash, transfer, slip, and rejected', () => {
    const base = {
      id: 'x',
      date: '2026-12-02',
      payerId: 'payer-kae',
      payerName: 'พี่เก๋',
      description: 'รายการทดสอบ',
      quantity: 1,
      amount: 300,
    };

    expect(getItemMoneyStatus({ ...base, status: 'pending' })).toMatchObject({
      code: 'pending',
      label: 'รอตรวจสอบ',
      slipUrl: null,
    });

    expect(getItemMoneyStatus({ ...base, status: 'approved' })).toMatchObject({
      code: 'approved_unpaid',
      label: 'อนุมัติแล้ว · รอโอนคืน',
      slipUrl: null,
    });

    expect(
      getItemMoneyStatus({
        ...base,
        status: 'approved',
        repaymentProofUrl: 'cash',
        repaidAt: '2026-12-02T03:00:00.000Z',
      }),
    ).toMatchObject({
      code: 'repaid',
      label: 'รับเงินสดแล้ว',
      slipUrl: null,
    });

    expect(
      getItemMoneyStatus({
        ...base,
        status: 'approved',
        repaymentProofUrl: 'transfer',
        repaidAt: '2026-12-02T03:00:00.000Z',
      }),
    ).toMatchObject({
      code: 'repaid',
      label: 'โอนเงินคืนแล้ว',
      slipUrl: null,
    });

    expect(
      getItemMoneyStatus({
        ...base,
        status: 'approved',
        repaymentProofUrl: 'https://drive.google.com/slip-99.jpg',
        repaidAt: '2026-12-02T03:00:00.000Z',
      }),
    ).toMatchObject({
      code: 'repaid',
      label: 'โอนเงินคืนแล้ว',
      slipUrl: 'https://drive.google.com/slip-99.jpg',
    });

    expect(getItemMoneyStatus({ ...base, status: 'rejected' })).toMatchObject({
      code: 'rejected',
      label: 'ไม่อนุมัติ',
      slipUrl: null,
    });
  });

  it('handles partial repayment within a round and excludes rejected items from waiting/total money', () => {
    const rows: FaReimbursement[] = [
      {
        id: 'r-a',
        date: '2026-12-02',
        payerId: 'payer-kae',
        payerName: 'พี่เก๋',
        description: 'รายการได้คืนแล้ว',
        quantity: 1,
        amount: 1000,
        status: 'approved',
        repaymentProofUrl: 'transfer',
        repaidAt: '2026-12-02T04:00:00.000Z',
        createdAt: '2026-12-02T01:00:00.000Z',
      },
      {
        id: 'r-b',
        date: '2026-12-02',
        payerId: 'payer-kae',
        payerName: 'พี่เก๋',
        description: 'รายการรอโอน',
        quantity: 1,
        amount: 500,
        status: 'pending',
        createdAt: '2026-12-02T01:00:03.000Z',
      },
      {
        id: 'r-c',
        date: '2026-12-02',
        payerId: 'payer-kae',
        payerName: 'พี่เก๋',
        description: 'รายการซ้ำที่ไม่อนุมัติ',
        quantity: 1,
        amount: 200,
        status: 'rejected',
        createdAt: '2026-12-02T01:00:04.000Z',
      },
    ];

    const history = buildPayerClaimHistory(rows, payerKae);
    expect(history.rounds).toHaveLength(1);
    expect(history.rounds[0].roundStatus).toBe('partial_repaid');
    expect(history.rounds[0].statusLabel).toBe('ได้รับเงินคืนบางส่วน');
    expect(history.rounds[0].totalAmount).toBe(1500);
    expect(history.rounds[0].repaidAmount).toBe(1000);
    expect(history.rounds[0].waitingAmount).toBe(500);
    expect(history.waitingAmount).toBe(500);
    expect(history.repaidAmount).toBe(1000);
  });
});
