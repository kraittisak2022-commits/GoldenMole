import type { CategoryKind, FaLedgerEntry } from '../types';
import { formatMoney, LEDGER_PAID_BY_LABEL } from '../types';
import { formatThaiShortDate } from './ledgerMonth';
import { sumPaidByTotals } from './ledgerPaidBy';
import { formatLedgerEntryDescription } from './ledgerPayer';

function sanitizeTsvCell(value: string): string {
  return value.replace(/[\t\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function formatLedgerEntriesForLine(input: {
  monthLabel: string;
  filterCategoryName?: string | null;
  filterCategoryKind?: CategoryKind | null;
  filterPayerName?: string | null;
  entries: FaLedgerEntry[];
  categoryNameById: Map<string, string>;
  payerNameByEntryId?: Map<string, string>;
  excludedAdvanceCount?: number;
  excludedAdvanceAmount?: number;
}): string {
  const {
    monthLabel,
    filterCategoryName,
    filterCategoryKind,
    filterPayerName,
    entries,
    categoryNameById,
    payerNameByEntryId,
    excludedAdvanceCount = 0,
    excludedAdvanceAmount = 0,
  } = input;
  const scopeParts: string[] = [filterCategoryName ? `หมวด: ${filterCategoryName}` : 'ทั้งหมด'];
  if (filterPayerName) scopeParts.push(`ผู้จ่าย: ${filterPayerName}`);
  const scopeLabel = scopeParts.join(' · ');
  const showCategoryPerRow = !filterCategoryName;

  const income = entries
    .filter((e) => e.entryType === 'income')
    .reduce((sum, e) => sum + e.amount, 0);
  const rawExpense = entries
    .filter((e) => e.entryType === 'expense')
    .reduce((sum, e) => sum + e.amount, 0);
  const expense =
    excludedAdvanceCount > 0
      ? Math.round((rawExpense - excludedAdvanceAmount) * 100) / 100
      : rawExpense;
  const net = Math.round((income - expense) * 100) / 100;

  const lines: string[] = [
    `รายรับ-รายจ่าย · ${monthLabel} (${scopeLabel})`,
    `จำนวน ${entries.length} รายการ`,
  ];

  if (entries.length > 0) {
    lines.push('');
    entries.forEach((entry, idx) => {
      const typeTag = entry.entryType === 'income' ? '[รับ]' : '[จ่าย]';
      const catName = categoryNameById.get(entry.categoryId) || entry.categoryId;
      const catPart = showCategoryPerRow ? ` (${catName})` : '';
      const qty = entry.quantity ?? 1;
      const qtyPart = qty !== 1 ? ` x${formatMoney(qty)}` : '';
      const payerName = payerNameByEntryId?.get(entry.id) || '';
      const displayDesc = formatLedgerEntryDescription(entry, undefined, payerName);
      const payerPart = payerName ? ` [ผู้จ่าย: ${payerName}]` : '';
      const paidByPart = entry.paidBy ? ` [ฝ่าย ${LEDGER_PAID_BY_LABEL[entry.paidBy]}]` : '';
      lines.push(
        `${idx + 1}. ${formatThaiShortDate(entry.date)} | ${typeTag} ${displayDesc}${catPart}${qtyPart} = ${formatMoney(entry.amount)} บาท${payerPart}${paidByPart}`,
      );
    });
  }

  lines.push('');
  if (filterCategoryKind === 'expense' && income === 0) {
    lines.push(`รวมรายจ่าย: ${formatMoney(expense)} บาท`);
  } else {
    lines.push(`รวมรายรับ: ${formatMoney(income)} บาท`);
    lines.push(`รวมรายจ่าย: ${formatMoney(expense)} บาท`);
    lines.push(
      `${excludedAdvanceCount > 0 ? 'สมดุลบัญชี' : 'คงเหลือ'}: ${formatMoney(net)} บาท`,
    );
    if (excludedAdvanceCount > 0) {
      lines.push(
        `ยังไม่รวมผู้สำรองจ่ายรอจ่ายคืน: ${excludedAdvanceCount} รายการ (${formatMoney(excludedAdvanceAmount)} บาท)`,
      );
    }
  }

  const paidBy = sumPaidByTotals(entries);
  if (paidBy.A > 0 || paidBy.B > 0 || paidBy.AB > 0) {
    lines.push(
      `รายจ่ายของฝ่าย (หลังแบ่งครึ่ง): A ${formatMoney(paidBy.shareA)} · B ${formatMoney(paidBy.shareB)} บาท`,
    );
  }

  return lines.join('\n');
}

export function formatLedgerEntriesForTsv(input: {
  entries: FaLedgerEntry[];
  categoryNameById: Map<string, string>;
  payerNameByEntryId?: Map<string, string>;
}): string {
  const { entries, categoryNameById, payerNameByEntryId } = input;
  const header = ['วันที่', 'รายการ', 'หมวดหมู่', 'ประเภท', 'จำนวน', 'จำนวนเงิน', 'ผู้จ่าย', 'ฝ่าย'].join(
    '\t',
  );
  const rows = entries.map((entry) => {
    const catName = categoryNameById.get(entry.categoryId) || entry.categoryId;
    const typeLabel = entry.entryType === 'income' ? 'รับ' : 'จ่าย';
    const qty = entry.quantity ?? 1;
    const payerName = payerNameByEntryId?.get(entry.id) || '';
    const displayDesc = formatLedgerEntryDescription(entry, undefined, payerName);
    const paidByLabel = entry.paidBy ? LEDGER_PAID_BY_LABEL[entry.paidBy] : '';
    return [
      sanitizeTsvCell(formatThaiShortDate(entry.date)),
      sanitizeTsvCell(displayDesc),
      sanitizeTsvCell(catName),
      typeLabel,
      String(qty),
      String(entry.amount),
      sanitizeTsvCell(payerName),
      paidByLabel,
    ].join('\t');
  });
  return [header, ...rows].join('\n');
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  if (typeof document === 'undefined') {
    throw new Error('ไม่สามารถเข้าถึงคลิปบอร์ดได้');
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) throw new Error('คัดลอกไปยังคลิปบอร์ดไม่สำเร็จ');
}
