import { describe, expect, it, vi } from 'vitest';
import type { FaLedgerEntry } from '../types';
import {
  copyTextToClipboard,
  formatLedgerEntriesForLine,
  formatLedgerEntriesForTsv,
} from './ledgerCopy';

describe('ledgerCopy', () => {
  const catNames = new Map<string, string>([
    ['cat-fuel', 'น้ำมัน'],
    ['cat-salary', 'เงินเดือน'],
    ['cat-income', 'รายรับจากการขาย'],
  ]);

  const entries: FaLedgerEntry[] = [
    {
      id: 'led-1',
      date: '2026-10-31',
      description: 'ขายทรายหน้าท่า',
      categoryId: 'cat-income',
      entryType: 'income',
      quantity: 1,
      amount: 25000,
      paidBy: null,
      source: 'manual',
    },
    {
      id: 'led-2',
      date: '2026-10-28',
      description: 'เติมน้ำมันรถสิบล้อ',
      categoryId: 'cat-fuel',
      entryType: 'expense',
      quantity: 2,
      amount: 3200,
      paidBy: 'AB',
      source: 'manual',
    },
  ];

  it('formats filtered entries into a readable LINE summary with totals, payer, and paidBy breakdown', () => {
    const text = formatLedgerEntriesForLine({
      monthLabel: 'ตุลาคม 2569',
      entries,
      categoryNameById: catNames,
      payerNameByEntryId: new Map([['led-2', 'ก้อปปี้']]),
    });

    expect(text).toContain('รายรับ-รายจ่าย · ตุลาคม 2569 (ทั้งหมด)');
    expect(text).toContain('1. 31/10/2569 | [รับ] ขายทรายหน้าท่า (รายรับจากการขาย) = 25,000 บาท');
    expect(text).toContain(
      '2. 28/10/2569 | [จ่าย] เติมน้ำมันรถสิบล้อ (น้ำมัน) x2 = 3,200 บาท [ผู้จ่าย: ก้อปปี้] [ฝ่าย A และ B]',
    );
    expect(text).toContain('รวมรายรับ: 25,000 บาท');
    expect(text).toContain('รวมรายจ่าย: 3,200 บาท');
    expect(text).toContain('คงเหลือ: 21,800 บาท');
    expect(text).toContain('รายจ่ายของฝ่าย (หลังแบ่งครึ่ง): A 1,600 · B 1,600 บาท');
  });

  it('omits redundant per-row category name when filtered to a single category', () => {
    const text = formatLedgerEntriesForLine({
      monthLabel: 'ตุลาคม 2569',
      filterCategoryName: 'น้ำมัน',
      entries: [entries[1]],
      categoryNameById: catNames,
    });

    expect(text).toContain('รายรับ-รายจ่าย · ตุลาคม 2569 (หมวด: น้ำมัน)');
    expect(text).toContain('1. 28/10/2569 | [จ่าย] เติมน้ำมันรถสิบล้อ x2 = 3,200 บาท [ฝ่าย A และ B]');
    expect(text).not.toContain('(น้ำมัน)');
  });

  it('omits income and negative net lines when copying an expense-only category', () => {
    const text = formatLedgerEntriesForLine({
      monthLabel: 'ตุลาคม 2569',
      filterCategoryName: 'น้ำมัน',
      filterCategoryKind: 'expense',
      entries: [entries[1]],
      categoryNameById: catNames,
    });

    expect(text).toContain('รวมรายจ่าย: 3,200 บาท');
    expect(text).not.toContain('รวมรายรับ:');
    expect(text).not.toContain('คงเหลือ:');
  });

  it('formats entries as tab-separated values (TSV) for Excel / Google Sheets and sanitizes tabs/newlines', () => {
    const dirtyEntry: FaLedgerEntry = {
      ...entries[1],
      description: 'เติมน้ำมัน\tรถสิบล้อ\nรอบเช้า',
    };
    const tsv = formatLedgerEntriesForTsv({
      entries: [entries[0], dirtyEntry],
      categoryNameById: catNames,
      payerNameByEntryId: new Map([['led-2', 'ก้อปปี้']]),
    });

    const lines = tsv.split('\n');
    expect(lines[0]).toBe('วันที่\tรายการ\tหมวดหมู่\tประเภท\tจำนวน\tจำนวนเงิน\tผู้จ่าย\tฝ่าย');
    expect(lines[1]).toBe('31/10/2569\tขายทรายหน้าท่า\tรายรับจากการขาย\tรับ\t1\t25000\t\t');
    expect(lines[2]).toBe('28/10/2569\tเติมน้ำมัน รถสิบล้อ รอบเช้า\tน้ำมัน\tจ่าย\t2\t3200\tก้อปปี้\tA และ B');
  });

  it('writes text via navigator.clipboard when available', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    await copyTextToClipboard('hello');
    expect(writeText).toHaveBeenCalledWith('hello');
  });
});
