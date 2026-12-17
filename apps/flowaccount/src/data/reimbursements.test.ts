import { describe, expect, it, vi, beforeEach } from 'vitest';

const maybeSingle = vi.fn();
const listQueryResult = vi.fn();
const updateEq = vi.fn(() => ({ select: () => ({ single: maybeSingle }), error: null }));
const update = vi.fn(() => ({ eq: updateEq }));
const ledgerUpsertSelect = vi.fn(() => ({ single: maybeSingle }));
const upsert = vi.fn(() => ({ select: ledgerUpsertSelect }));
const reimbUpsertSelect = vi.fn(() => ({ single: maybeSingle }));
const reimbUpsert = vi.fn(() => ({ select: reimbUpsertSelect }));
const deleteEq = vi.fn();
const del = vi.fn(() => ({ eq: deleteEq }));
const eqChain: {
  single: typeof maybeSingle;
  maybeSingle: typeof maybeSingle;
  eq: ReturnType<typeof vi.fn>;
  then: (resolve: (value: unknown) => unknown, reject?: (err: unknown) => unknown) => Promise<unknown>;
} = {
  single: maybeSingle,
  maybeSingle,
  eq: vi.fn(function eq() {
    return eqChain;
  }),
  then: (resolve, reject) => Promise.resolve(listQueryResult()).then(resolve, reject),
};
const from = vi.fn((table: string) => {
  if (table === 'fa_ledger_entries') return { upsert, update };
  if (table === 'fa_reimbursements') {
    return {
      update,
      upsert: reimbUpsert,
      delete: del,
      select: () => eqChain,
    };
  }
  return {};
});

vi.mock('../lib/supabase', () => ({
  supabase: { from: (t: string) => from(t) },
}));

describe('approveReimbursement', () => {
  beforeEach(() => {
    maybeSingle.mockReset();
    from.mockClear();
    upsert.mockClear();
    update.mockClear();
  });

  it('marks reimbursement approved without posting ledger yet', async () => {
    maybeSingle.mockResolvedValueOnce({
      data: {
        id: 'reimb-1',
        date: '2026-08-08',
        payer_name: 'สมชาย',
        description: 'ซ่อมยาง',
        quantity: 1,
        amount: 1500,
        status: 'approved',
        approved_category_id: 'cat-repair',
        ledger_entry_id: null,
        approved_by: 'boss',
        approved_at: '2026-08-15T00:00:00.000Z',
      },
      error: null,
    });

    const { approveReimbursement } = await import('./reimbursements');
    const result = await approveReimbursement({
      reimbursement: {
        id: 'reimb-1',
        date: '2026-08-08',
        payerName: 'สมชาย',
        description: 'ซ่อมยาง',
        quantity: 1,
        amount: 1500,
        status: 'pending',
      },
      categoryId: 'cat-repair',
      approvedBy: 'boss',
    });

    expect(result.status).toBe('approved');
    expect(result.ledgerEntryId).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalled();
  });

  it('posts to fa_ledger_entries immediately upon approval when payer is ก้อปปี้ or พี่กั้ง while keeping repaid_at null', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'led-reimb-reimb-copy-1',
          date: '2026-11-03',
          description: 'เหล็กแผ่นลาย 2 มม.',
          category_id: 'cat-oct-general',
          entry_type: 'expense',
          quantity: 1,
          amount: 2257,
          source: 'reimbursement',
          source_id: 'reimb-copy-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-copy-1',
          date: '2026-11-03',
          payer_name: 'ก้อปปี้',
          description: 'เหล็กแผ่นลาย 2 มม.',
          quantity: 1,
          amount: 2257,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-reimb-reimb-copy-1',
          approved_by: 'boss',
          approved_at: '2026-12-02T05:00:00.000Z',
          repaid_at: null,
          repayment_proof_url: null,
        },
        error: null,
      });

    const { approveReimbursement } = await import('./reimbursements');
    const result = await approveReimbursement({
      reimbursement: {
        id: 'reimb-copy-1',
        date: '2026-11-03',
        payerName: 'ก้อปปี้',
        description: 'เหล็กแผ่นลาย 2 มม.',
        quantity: 1,
        amount: 2257,
        status: 'pending',
      },
      categoryId: 'cat-oct-general',
      approvedBy: 'boss',
    });

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'led-reimb-reimb-copy-1',
        category_id: 'cat-oct-general',
        amount: 2257,
        source: 'reimbursement',
        source_id: 'reimb-copy-1',
      }),
    );
    expect(result.ledgerEntryId).toBe('led-reimb-reimb-copy-1');
    expect(result.repaidAt).toBeNull();
  });

  it('syncAccruedPayerReimbursements backfills unlinked pending/approved rows for ก้อปปี้ and พี่กั้ง only', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'led-reimb-reimb-tw-1',
          date: '2026-11-03',
          description: 'แป๊บโปร่ง',
          category_id: 'cat-reimburse',
          entry_type: 'expense',
          quantity: 1,
          amount: 2985,
          source: 'reimbursement',
          source_id: 'reimb-tw-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-tw-1',
          date: '2026-11-03',
          payer_name: 'ก้อปปี้',
          description: 'แป๊บโปร่ง',
          quantity: 1,
          amount: 2985,
          status: 'pending',
          approved_category_id: null,
          ledger_entry_id: 'led-reimb-reimb-tw-1',
        },
        error: null,
      });

    const { syncAccruedPayerReimbursements } = await import('./reimbursements');
    const res = await syncAccruedPayerReimbursements({
      categories: [
        { id: 'cat-reimburse', name: 'สำรองจ่าย', kind: 'expense', archived: false, sortOrder: 10 },
      ],
      reimbursements: [
        {
          id: 'reimb-tw-1',
          date: '2026-11-03',
          payerName: 'ก้อปปี้',
          description: 'แป๊บโปร่ง',
          quantity: 1,
          amount: 2985,
          status: 'pending',
          approvedCategoryId: null,
          ledgerEntryId: null,
        },
        {
          id: 'reimb-other-1',
          date: '2026-12-02',
          payerName: 'ตาเปลี่ยน',
          description: 'น้ำดื่ม',
          quantity: 1,
          amount: 150,
          status: 'approved',
          approvedCategoryId: 'cat-oct-general',
          ledgerEntryId: null,
        },
      ],
    });

    expect(res.syncedCount).toBe(1);
    expect(res.createdLedgerEntries).toHaveLength(1);
    expect(res.createdLedgerEntries[0].id).toBe('led-reimb-reimb-tw-1');
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('rejects already-approved items', async () => {
    const { approveReimbursement } = await import('./reimbursements');
    await expect(
      approveReimbursement({
        reimbursement: {
          id: 'reimb-1',
          date: '2026-08-08',
          payerName: 'สมชาย',
          description: 'ซ่อมยาง',
          quantity: 1,
          amount: 1500,
          status: 'approved',
        },
        categoryId: 'cat-repair',
        approvedBy: 'boss',
      }),
    ).rejects.toThrow(/อนุมัติแล้ว/);
  });
});

describe('attachRepaymentProof', () => {
  beforeEach(() => {
    maybeSingle.mockReset();
    from.mockClear();
    upsert.mockClear();
    update.mockClear();
  });

  it('posts ledger with claim date then marks repaid', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-1',
          date: '2026-07-24',
          payer_name: 'สมชาย',
          description: 'ของใช้ทั่วไป',
          quantity: 1,
          amount: 200,
          status: 'approved',
          approved_category_id: 'cat-general',
          ledger_entry_id: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'led-new',
          date: '2026-07-24',
          description: 'เบิกสำรองจ่าย: ของใช้ทั่วไป (สมชาย)',
          category_id: 'cat-general',
          entry_type: 'expense',
          quantity: 1,
          amount: 200,
          source: 'reimbursement',
          source_id: 'reimb-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-1',
          date: '2026-07-24',
          payer_name: 'สมชาย',
          description: 'ของใช้ทั่วไป',
          quantity: 1,
          amount: 200,
          status: 'approved',
          approved_category_id: 'cat-general',
          ledger_entry_id: 'led-new',
          repayment_proof_url: 'https://example.com/slip.jpg',
          repaid_at: '2026-08-15T00:00:00.000Z',
        },
        error: null,
      });

    const { attachRepaymentProof } = await import('./reimbursements');
    const result = await attachRepaymentProof({
      id: 'reimb-1',
      proofUrl: 'https://example.com/slip.jpg',
      repaidDate: '2026-08-15',
    });

    expect(upsert).toHaveBeenCalled();
    const ledgerPayload = upsert.mock.calls[0][0];
    expect(ledgerPayload.date).toBe('2026-08-15');
    expect(ledgerPayload.description).toBe('ของใช้ทั่วไป');
    expect(ledgerPayload.source).toBe('reimbursement');
    expect(result.ledgerEntryId).toBe('led-new');
    expect(result.repaymentProofUrl).toBe('https://example.com/slip.jpg');
  });

  it('marks cash repayment and posts ledger on local today date by default without a slip file', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-2',
          date: '2026-08-10',
          payer_name: 'วิชัย ขยัน',
          description: 'ค่าอาหาร',
          quantity: 1,
          amount: 780,
          status: 'approved',
          approved_category_id: 'cat-food',
          ledger_entry_id: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'led-cash',
          date: '2026-08-15',
          description: 'ค่าอาหาร',
          category_id: 'cat-food',
          entry_type: 'expense',
          quantity: 1,
          amount: 780,
          source: 'reimbursement',
          source_id: 'reimb-2',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-2',
          date: '2026-08-10',
          payer_name: 'วิชัย ขยัน',
          description: 'ค่าอาหาร',
          quantity: 1,
          amount: 780,
          status: 'approved',
          approved_category_id: 'cat-food',
          ledger_entry_id: 'led-cash',
          repayment_proof_url: 'cash',
          repaid_at: '2026-08-15T00:00:00.000Z',
        },
        error: null,
      });

    const { localTodayIso } = await import('../lib/ledgerMonth');
    const { markReimbursementRepaid, CASH_REPAYMENT_MARKER } = await import('./reimbursements');
    const result = await markReimbursementRepaid({ id: 'reimb-2', method: 'cash' });

    expect(result.repaymentProofUrl).toBe(CASH_REPAYMENT_MARKER);
    expect(result.ledgerEntryId).toBe('led-cash');
    expect(upsert).toHaveBeenCalled();
    expect(upsert.mock.calls[0][0].date).toBe(localTodayIso());
  });

  it('does NOT create a duplicate ledger entry when ledgerEntryId is already linked, and updates linked ledger date to repaidDate for non-accrued payers', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-oct26-0001',
          date: '2026-10-01',
          payer_id: 'payer-2',
          payer_name: 'พี่เก๋',
          description: 'ลวดอลูมิเนียม',
          quantity: 1,
          amount: 200,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-oct26-0001',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-oct26-0001',
          date: '2026-10-01',
          payer_id: 'payer-2',
          payer_name: 'พี่เก๋',
          description: 'ลวดอลูมิเนียม',
          quantity: 1,
          amount: 200,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-oct26-0001',
          repayment_proof_url: 'cash',
          repaid_at: '2026-11-28T12:00:00+07:00',
        },
        error: null,
      });

    const { markReimbursementRepaid } = await import('./reimbursements');
    const result = await markReimbursementRepaid({
      id: 'reimb-led-led-oct26-0001',
      method: 'cash',
      repaidDate: '2026-11-28',
    });

    expect(result.ledgerEntryId).toBe('led-oct26-0001');
    // Must NOT insert/upsert into fa_ledger_entries when already linked!
    expect(upsert).not.toHaveBeenCalled();
    // Non-accrued payer: update existing ledger entry date to match repayment date
    expect(update).toHaveBeenCalledWith({ date: '2026-11-28' });
    expect(updateEq).toHaveBeenCalledWith('id', 'led-oct26-0001');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        repayment_proof_url: 'cash',
        repaid_at: '2026-11-28T12:00:00+07:00',
        ledger_entry_id: 'led-oct26-0001',
      }),
    );
  });

  it('preserves actual recorded date (claim.date) on fa_ledger_entries when marking พี่กั้ง or ก้อปปี้ claims repaid', async () => {
    // 1. Already linked ledger entry for พี่กั้ง -> MUST NOT overwrite ledger date with repaidDate!
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-gm-fuel-1',
          date: '2026-11-12',
          payer_id: 'payer-pkang',
          payer_name: 'พี่กั้ง',
          description: 'รับเข้าถังหลัก (เว็บหลัก) (ดีเซล)',
          quantity: 8000,
          amount: 316000,
          status: 'approved',
          approved_category_id: 'cat-fuel',
          ledger_entry_id: 'led-gm-fuel-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-gm-fuel-1',
          date: '2026-11-12',
          payer_id: 'payer-pkang',
          payer_name: 'พี่กั้ง',
          description: 'รับเข้าถังหลัก (เว็บหลัก) (ดีเซล)',
          quantity: 8000,
          amount: 316000,
          status: 'approved',
          approved_category_id: 'cat-fuel',
          ledger_entry_id: 'led-gm-fuel-1',
          repayment_proof_url: 'transfer',
          repaid_at: '2026-12-03T12:00:00+07:00',
        },
        error: null,
      });

    const { markReimbursementRepaid } = await import('./reimbursements');
    const pkangRes = await markReimbursementRepaid({
      id: 'reimb-led-led-gm-fuel-1',
      method: 'transfer',
      repaidDate: '2026-12-03',
    });

    expect(pkangRes.ledgerEntryId).toBe('led-gm-fuel-1');
    expect(upsert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalledWith({ date: '2026-12-03' });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        repayment_proof_url: 'transfer',
        repaid_at: expect.stringMatching(/^2026-12-03T/),
        ledger_entry_id: 'led-gm-fuel-1',
      }),
    );

    // 2. Unlinked approved claim for ก้อปปี้ -> creates ledger entry on claim.date (NOT repaidDate!)
    maybeSingle.mockReset();
    upsert.mockClear();
    update.mockClear();
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-goppy-1',
          date: '2026-11-05',
          payer_id: 'payer-goppy',
          payer_name: 'ก้อปปี้',
          description: 'น็อตสแตนเลส',
          quantity: 2,
          amount: 450,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: null,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'led-reimb-goppy-new',
          date: '2026-11-05',
          description: 'น็อตสแตนเลส',
          category_id: 'cat-oct-general',
          entry_type: 'expense',
          quantity: 2,
          amount: 450,
          source: 'reimbursement',
          source_id: 'reimb-goppy-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-goppy-1',
          date: '2026-11-05',
          payer_id: 'payer-goppy',
          payer_name: 'ก้อปปี้',
          description: 'น็อตสแตนเลส',
          quantity: 2,
          amount: 450,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-reimb-goppy-new',
          repayment_proof_url: 'cash',
          repaid_at: '2026-12-03T12:00:00+07:00',
        },
        error: null,
      });

    const goppyRes = await markReimbursementRepaid({
      id: 'reimb-goppy-1',
      method: 'cash',
      repaidDate: '2026-12-03',
    });

    expect(goppyRes.ledgerEntryId).toBe('led-reimb-goppy-new');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-11-05',
        description: 'น็อตสแตนเลส',
        source: 'reimbursement',
        source_id: 'reimb-goppy-1',
      }),
    );
  });
});

describe('syncLedgerEntryToReimbursement & batch repay', () => {
  beforeEach(() => {
    maybeSingle.mockReset();
    listQueryResult.mockReset();
    from.mockClear();
    upsert.mockClear();
    reimbUpsert.mockClear();
    update.mockClear();
    updateEq.mockClear();
    del.mockClear();
    deleteEq.mockReset();
  });

  it('upserts an approved unpaid reimbursement linked to ledger_entry_id when a manual entry has a payer', async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-1',
          date: '2026-10-05',
          payer_id: 'payer-1',
          payer_name: 'ก้อปปี้',
          description: 'ซื้อสายไฟ',
          quantity: 2,
          amount: 450,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-1',
        },
        error: null,
      });

    const { syncLedgerEntryToReimbursement, linkedReimbursementIdForLedger } = await import(
      './reimbursements'
    );
    expect(linkedReimbursementIdForLedger('led-1')).toBe('reimb-led-led-1');

    const synced = await syncLedgerEntryToReimbursement({
      ledgerEntryId: 'led-1',
      date: '2026-10-05',
      description: 'ซื้อสายไฟ',
      categoryId: 'cat-oct-general',
      quantity: 2,
      amount: 450,
      entryType: 'expense',
      payer: { payerId: 'payer-1', payerName: 'ก้อปปี้' },
      approvedBy: 'boss',
    });

    expect(synced?.id).toBe('reimb-led-led-1');
    expect(synced?.status).toBe('approved');
    expect(synced?.ledgerEntryId).toBe('led-1');
    expect(reimbUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'reimb-led-led-1',
        ledger_entry_id: 'led-1',
        payer_id: 'payer-1',
        payer_name: 'ก้อปปี้',
        status: 'approved',
        approved_category_id: 'cat-oct-general',
      }),
    );
    expect(upsert).not.toHaveBeenCalled();
  });

  it('updates an existing linked reimbursement without clearing repaid_at or repayment_proof_url', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-1',
          date: '2026-10-05',
          payer_id: 'payer-1',
          payer_name: 'ก้อปปี้',
          description: 'ซื้อสายไฟ',
          quantity: 1,
          amount: 400,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-1',
          repaid_at: '2026-10-20T00:00:00.000Z',
          repayment_proof_url: 'cash',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-1',
          date: '2026-10-06',
          payer_id: 'payer-1',
          payer_name: 'ก้อปปี้',
          description: 'ซื้อสายไฟ (แก้ยอด)',
          quantity: 2,
          amount: 450,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-1',
          repaid_at: '2026-10-20T00:00:00.000Z',
          repayment_proof_url: 'cash',
        },
        error: null,
      });

    const { syncLedgerEntryToReimbursement } = await import('./reimbursements');
    const updated = await syncLedgerEntryToReimbursement({
      ledgerEntryId: 'led-1',
      date: '2026-10-06',
      description: 'ซื้อสายไฟ (แก้ยอด)',
      categoryId: 'cat-oct-general',
      quantity: 2,
      amount: 450,
      entryType: 'expense',
      payer: { payerId: 'payer-1', payerName: 'ก้อปปี้' },
    });

    expect(updated?.repaidAt).toBe('2026-10-20T00:00:00.000Z');
    expect(updated?.repaymentProofUrl).toBe('cash');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-10-06',
        description: 'ซื้อสายไฟ (แก้ยอด)',
        quantity: 2,
        amount: 450,
      }),
    );
    const updatePayload = update.mock.calls[0][0] as Record<string, unknown>;
    expect('repaid_at' in updatePayload).toBe(false);
    expect('repayment_proof_url' in updatePayload).toBe(false);
    expect(reimbUpsert).not.toHaveBeenCalled();
  });

  it('deletes unpaid linked reimbursement when payer is cleared or entry becomes income', async () => {
    maybeSingle.mockResolvedValueOnce({
      data: {
        id: 'reimb-led-led-1',
        repaid_at: null,
        repayment_proof_url: null,
      },
      error: null,
    });
    deleteEq.mockResolvedValueOnce({ error: null });

    const { syncLedgerEntryToReimbursement } = await import('./reimbursements');
    const result = await syncLedgerEntryToReimbursement({
      ledgerEntryId: 'led-1',
      date: '2026-10-05',
      description: 'ซื้อสายไฟ',
      categoryId: 'cat-oct-general',
      quantity: 1,
      amount: 450,
      entryType: 'expense',
      payer: null,
    });

    expect(result).toBeNull();
    expect(del).toHaveBeenCalledTimes(1);
    expect(deleteEq).toHaveBeenCalledWith('id', 'reimb-led-led-1');

    // Does not create reimbursement for income entries even when payer is provided
    maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    const incomeRes = await syncLedgerEntryToReimbursement({
      ledgerEntryId: 'led-inc',
      date: '2026-10-05',
      description: 'รับโอน',
      categoryId: 'cat-income',
      quantity: 1,
      amount: 5000,
      entryType: 'income',
      payer: { payerId: 'payer-1', payerName: 'ก้อปปี้' },
    });
    expect(incomeRes).toBeNull();
    expect(reimbUpsert).not.toHaveBeenCalled();
  });

  it('detachOrDeleteLinkedReimbursement deletes unpaid ledger-synced row and detaches repaid/claim rows', async () => {
    listQueryResult.mockReturnValueOnce({
      data: [
        {
          id: 'reimb-led-led-9',
          ledger_entry_id: 'led-9',
          repaid_at: null,
          repayment_proof_url: null,
        },
        {
          id: 'reimb-orig-1',
          ledger_entry_id: 'led-9',
          repaid_at: '2026-10-20T00:00:00.000Z',
          repayment_proof_url: 'cash',
        },
      ],
      error: null,
    });
    deleteEq.mockResolvedValueOnce({ error: null });

    const { detachOrDeleteLinkedReimbursement } = await import('./reimbursements');
    await detachOrDeleteLinkedReimbursement('led-9');

    expect(del).toHaveBeenCalledTimes(1);
    expect(deleteEq).toHaveBeenCalledWith('id', 'reimb-led-led-9');
    expect(update).toHaveBeenCalledWith({ ledger_entry_id: null });
    expect(updateEq).toHaveBeenCalledWith('id', 'reimb-orig-1');
  });

  it('markReimbursementsRepaidBatch marks multiple linked claims repaid without duplicating ledger entries', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-1',
          date: '2026-10-01',
          payer_id: 'payer-1',
          payer_name: 'ก้อปปี้',
          description: 'รายการ 1',
          quantity: 1,
          amount: 200,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-1',
          date: '2026-10-01',
          payer_id: 'payer-1',
          payer_name: 'ก้อปปี้',
          description: 'รายการ 1',
          quantity: 1,
          amount: 200,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-1',
          repayment_proof_url: 'https://example.com/batch-slip.jpg',
          repaid_at: '2026-11-28T00:00:00.000Z',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-2',
          date: '2026-10-02',
          payer_id: 'payer-1',
          payer_name: 'ก้อปปี้',
          description: 'รายการ 2',
          quantity: 1,
          amount: 350,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-2',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-led-led-2',
          date: '2026-10-02',
          payer_id: 'payer-1',
          payer_name: 'ก้อปปี้',
          description: 'รายการ 2',
          quantity: 1,
          amount: 350,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-2',
          repayment_proof_url: 'https://example.com/batch-slip.jpg',
          repaid_at: '2026-11-28T00:00:00.000Z',
        },
        error: null,
      });

    const { markReimbursementsRepaidBatch } = await import('./reimbursements');
    const results = await markReimbursementsRepaidBatch({
      ids: ['reimb-led-led-1', 'reimb-led-led-2'],
      method: 'slip',
      proofUrl: 'https://example.com/batch-slip.jpg',
    });

    expect(results).toHaveLength(2);
    expect(results.every((r) => r.repaymentProofUrl === 'https://example.com/batch-slip.jpg')).toBe(
      true,
    );
    expect(upsert).not.toHaveBeenCalled();

    await expect(
      markReimbursementsRepaidBatch({ ids: [], method: 'cash' }),
    ).rejects.toThrow(/ไม่พบรายการ/);
  });
});

describe('approveReimbursementsBatch and updateReimbursementCategory', () => {
  beforeEach(() => {
    maybeSingle.mockReset();
    from.mockClear();
    upsert.mockClear();
    update.mockClear();
    updateEq.mockClear();
  });

  it('approves multiple pending claims with per-item categories and rejects missing categories', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-p1',
          date: '2026-12-01',
          payer_name: 'น้าปุ้ม',
          description: 'ข้อต่อ PE',
          quantity: 3,
          amount: 26,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: null,
          approved_by: 'boss',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-p2',
          date: '2026-12-01',
          payer_name: 'น้าปุ้ม',
          description: 'ยอยแทรค+ยอยยาง',
          quantity: 6,
          amount: 1449,
          status: 'approved',
          approved_category_id: 'cat-excavator-parts',
          ledger_entry_id: null,
          approved_by: 'boss',
        },
        error: null,
      });

    const { approveReimbursementsBatch } = await import('./reimbursements');
    const results = await approveReimbursementsBatch({
      items: [
        {
          reimbursement: {
            id: 'reimb-p1',
            date: '2026-12-01',
            payerName: 'น้าปุ้ม',
            description: 'ข้อต่อ PE',
            quantity: 3,
            amount: 26,
            status: 'pending',
          },
          categoryId: 'cat-oct-general',
        },
        {
          reimbursement: {
            id: 'reimb-p2',
            date: '2026-12-01',
            payerName: 'น้าปุ้ม',
            description: 'ยอยแทรค+ยอยยาง',
            quantity: 6,
            amount: 1449,
            status: 'pending',
          },
          categoryId: 'cat-excavator-parts',
        },
      ],
      approvedBy: 'boss',
    });

    expect(results).toHaveLength(2);
    expect(results[0].approvedCategoryId).toBe('cat-oct-general');
    expect(results[1].approvedCategoryId).toBe('cat-excavator-parts');

    await expect(
      approveReimbursementsBatch({
        items: [
          {
            reimbursement: {
              id: 'reimb-p3',
              date: '2026-12-01',
              payerName: 'น้าปุ้ม',
              description: 'น็อต+โซ่',
              quantity: 2,
              amount: 100,
              status: 'pending',
            },
            categoryId: '',
          },
        ],
        approvedBy: 'boss',
      }),
    ).rejects.toThrow(/กรุณาเลือกหมวดหมู่/);
  });

  it('updates reimbursement category and syncs linked ledger entry category when present', async () => {
    maybeSingle.mockResolvedValueOnce({
      data: {
        id: 'reimb-led-led-1',
        date: '2026-10-15',
        payer_name: 'ก้อปปี้',
        description: 'ค่าน็อตและสกรู',
        quantity: 2,
        amount: 650,
        status: 'approved',
        approved_category_id: 'cat-food',
        ledger_entry_id: 'led-1',
      },
      error: null,
    });

    const { updateReimbursementCategory } = await import('./reimbursements');
    const updated = await updateReimbursementCategory({
      id: 'reimb-led-led-1',
      categoryId: 'cat-food',
      ledgerEntryId: 'led-1',
    });

    expect(updated.approvedCategoryId).toBe('cat-food');
    expect(from).toHaveBeenCalledWith('fa_reimbursements');
    expect(from).toHaveBeenCalledWith('fa_ledger_entries');
    expect(update).toHaveBeenCalledWith({ approved_category_id: 'cat-food' });
    expect(update).toHaveBeenCalledWith({ category_id: 'cat-food' });
  });

  it('marks bank transfer repayment without requiring a slip file', async () => {
    maybeSingle
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-tr-1',
          date: '2026-12-01',
          payer_name: 'พี่เก๋',
          description: 'ซื้อของ',
          quantity: 1,
          amount: 1200,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-tr-1',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'reimb-tr-1',
          date: '2026-12-01',
          payer_name: 'พี่เก๋',
          description: 'ซื้อของ',
          quantity: 1,
          amount: 1200,
          status: 'approved',
          approved_category_id: 'cat-oct-general',
          ledger_entry_id: 'led-tr-1',
          repayment_proof_url: 'transfer',
          repaid_at: '2026-12-02T03:00:00.000Z',
        },
        error: null,
      });

    const {
      markReimbursementRepaid,
      TRANSFER_REPAYMENT_MARKER,
      isTransferWithoutSlipRepayment,
      isCashRepayment,
    } = await import('./reimbursements');
    const result = await markReimbursementRepaid({ id: 'reimb-tr-1', method: 'transfer' });

    expect(result.repaymentProofUrl).toBe(TRANSFER_REPAYMENT_MARKER);
    expect(isTransferWithoutSlipRepayment(result)).toBe(true);
    expect(isCashRepayment(result)).toBe(false);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('updates reimbursement description and syncs linked ledger entry description', async () => {
    maybeSingle.mockResolvedValueOnce({
      data: {
        id: 'reimb-gsheet-1',
        date: '2026-11-03',
        payer_name: 'ก้อปปี้',
        description: 'ใบตัดเหล็ก 14 นิ้ว',
        quantity: 4,
        amount: 340,
        status: 'pending',
        approved_category_id: null,
        ledger_entry_id: 'led-reimb-reimb-gsheet-1',
      },
      error: null,
    });

    const { updateReimbursementDescription } = await import('./reimbursements');
    const updated = await updateReimbursementDescription({
      id: 'reimb-gsheet-1',
      description: '  ใบตัดเหล็ก 14 นิ้ว  ',
      ledgerEntryId: 'led-reimb-reimb-gsheet-1',
    });

    expect(updated.description).toBe('ใบตัดเหล็ก 14 นิ้ว');
    expect(from).toHaveBeenCalledWith('fa_reimbursements');
    expect(from).toHaveBeenCalledWith('fa_ledger_entries');
    expect(update).toHaveBeenCalledWith({ description: 'ใบตัดเหล็ก 14 นิ้ว' });

    await expect(
      updateReimbursementDescription({ id: 'reimb-gsheet-1', description: '   ' }),
    ).rejects.toThrow(/ชื่อรายการ/);
  });
});
