/** Convert a numeric amount (THB) into Thai BahtText words (matches Excel BAHTTEXT). */

const TH_DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'] as const;
const TH_POS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'] as const;

function readUnderMillion(n: number): string {
  if (n === 0) return '';
  const str = String(n);
  const len = str.length;
  let out = '';
  for (let i = 0; i < len; i++) {
    const d = Number(str[i]);
    const pos = len - 1 - i;
    if (d === 0) continue;
    if (pos === 1 && d === 1) {
      out += 'สิบ';
    } else if (pos === 1 && d === 2) {
      out += 'ยี่สิบ';
    } else if (pos === 0 && d === 1 && len > 1) {
      out += 'เอ็ด';
    } else {
      out += TH_DIGITS[d] + TH_POS[pos];
    }
  }
  return out;
}

function readInteger(n: number): string {
  if (n === 0) return 'ศูนย์';
  const millions = Math.floor(n / 1_000_000);
  const rest = n % 1_000_000;
  let out = '';
  if (millions > 0) {
    out += readInteger(millions) + 'ล้าน';
  }
  if (rest > 0) {
    out += readUnderMillion(rest);
  }
  return out;
}

export function bahtText(amount: number): string {
  if (!Number.isFinite(amount)) return 'ศูนย์บาทถ้วน';
  const negative = amount < 0;
  const totalSatang = Math.round(Math.abs(amount) * 100);
  const baht = Math.floor(totalSatang / 100);
  const satang = totalSatang % 100;

  const prefix = negative ? 'ลบ' : '';
  if (baht === 0 && satang === 0) return 'ศูนย์บาทถ้วน';

  let result = prefix;
  if (baht > 0) {
    result += `${readInteger(baht)}บาท`;
  }
  if (satang === 0) {
    result += 'ถ้วน';
  } else {
    result += `${readUnderMillion(satang)}สตางค์`;
  }
  return result;
}
